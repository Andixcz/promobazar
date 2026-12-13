import { NextResponse } from "next/server";

import { getServerSession } from "@/lib/auth-session";
import { getObjectStream } from "@/lib/storage/b2-client";
import { isB2Configured } from "@/lib/storage/b2-env";
import {
  canReadOrderBriefObject,
  canReadOrderParticipantObject,
  getOrderDeliveryAccess,
} from "@/lib/storage/order-brief-access";
import { isPublicStorageObjectKey } from "@/lib/storage/upload-policy";
import {
  applyDeliveryWatermark,
  isWatermarkableImage,
} from "@/lib/storage/watermark";

type RouteContext = { params: Promise<{ key: string[] }> };

async function resolveReadAccess(
  objectKey: string,
  userId: string | undefined,
): Promise<{ allowed: boolean; watermark: boolean; isDelivery: boolean }> {
  if (isPublicStorageObjectKey(objectKey)) {
    return { allowed: true, watermark: false, isDelivery: false };
  }

  const delivery = await getOrderDeliveryAccess(objectKey, userId);
  if (delivery.matched) {
    return {
      allowed: delivery.allowed,
      watermark: delivery.watermark,
      isDelivery: true,
    };
  }

  if (!userId) return { allowed: false, watermark: false, isDelivery: false };
  if (objectKey.startsWith(`uploads/${userId}/`)) {
    return { allowed: true, watermark: false, isDelivery: false };
  }
  if (await canReadOrderParticipantObject(objectKey, userId)) {
    return { allowed: true, watermark: false, isDelivery: false };
  }
  const briefAllowed = await canReadOrderBriefObject(objectKey, userId);
  return { allowed: briefAllowed, watermark: false, isDelivery: false };
}

export async function GET(_request: Request, context: RouteContext) {
  if (!isB2Configured()) {
    return NextResponse.json({ error: "Úložiště není dostupné." }, { status: 503 });
  }

  const { key: segments } = await context.params;
  if (!segments?.length || segments.some((s) => s === ".." || !s)) {
    return NextResponse.json({ error: "Neplatná cesta." }, { status: 400 });
  }

  const objectKey = segments.map((s) => decodeURIComponent(s)).join("/");
  const session = await getServerSession();
  const access = await resolveReadAccess(objectKey, session?.user?.id);
  if (!access.allowed) {
    return NextResponse.json({ error: "Přístup odepřen." }, { status: 403 });
  }

  try {
    const object = await getObjectStream(objectKey);
    if (!object.Body) {
      return NextResponse.json({ error: "Soubor nenalezen." }, { status: 404 });
    }

    const bytes = await object.Body.transformToByteArray();
    const rawContentType = object.ContentType ?? "application/octet-stream";

    if (access.watermark && isWatermarkableImage(rawContentType)) {
      const watermarked = await applyDeliveryWatermark(bytes);
      return new NextResponse(new Uint8Array(watermarked.buffer), {
        status: 200,
        headers: {
          "Content-Type": watermarked.contentType,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": rawContentType,
        "Cache-Control": isPublicStorageObjectKey(objectKey)
          ? "public, max-age=86400, stale-while-revalidate=604800"
          : objectKey.includes("/order-chat/")
            ? "private, max-age=31536000, immutable"
            : access.isDelivery
              ? "private, no-store"
              : "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Soubor nenalezen." }, { status: 404 });
  }
}
