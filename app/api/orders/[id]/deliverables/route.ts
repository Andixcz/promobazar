import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";

import { getServerSession } from "@/lib/auth-session";
import { db } from "@/lib/db";
import { marketplaceOrder } from "@/lib/db/schema";
import { putObjectBuffer } from "@/lib/storage/b2-client";
import { isB2Configured } from "@/lib/storage/b2-env";
import { storagePublicUrl } from "@/lib/storage/storage-url";
import { sanitizeFileName } from "@/lib/storage/upload-policy";

export const dynamic = "force-dynamic";

const MAX_DELIVERABLE_BYTES = 100 * 1024 * 1024;
const ALLOWED_DELIVERABLE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
]);

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!isB2Configured()) {
    return NextResponse.json(
      { error: "Úložiště souborů není dostupné." },
      { status: 503 },
    );
  }

  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Nepřihlášený uživatel." }, { status: 401 });
  }

  const { id: orderId } = await context.params;
  const userId = session.user.id;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Neplatná data formuláře." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Chybí soubor." }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_DELIVERABLE_BYTES) {
    return NextResponse.json(
      { error: "Soubor může mít nejvýš 100 MB." },
      { status: 400 },
    );
  }

  const contentType = file.type || "application/octet-stream";
  if (!ALLOWED_DELIVERABLE_TYPES.has(contentType)) {
    return NextResponse.json(
      { error: "Podporované formáty: JPG, PNG, WebP, GIF, MP4, WebM, MOV, PDF, ZIP." },
      { status: 400 },
    );
  }

  const [order] = await db
    .select({ id: marketplaceOrder.id, status: marketplaceOrder.status })
    .from(marketplaceOrder)
    .where(
      and(
        eq(marketplaceOrder.id, orderId),
        eq(marketplaceOrder.creatorUserId, userId),
      ),
    )
    .limit(1);

  if (!order) {
    return NextResponse.json({ error: "Zakázka nenalezena." }, { status: 404 });
  }

  if (order.status !== "in_progress" && order.status !== "revision_requested") {
    return NextResponse.json(
      { error: "K této zakázce teď nejde nahrávat výstup." },
      { status: 400 },
    );
  }

  const safeName = sanitizeFileName(file.name);
  const ext = safeName.includes(".") ? safeName.slice(safeName.lastIndexOf(".")) : "";
  const objectKey = `uploads/${userId}/order-delivery/${orderId}/${crypto.randomUUID()}${ext}`;

  try {
    const body = new Uint8Array(await file.arrayBuffer());
    await putObjectBuffer({ objectKey, contentType, body });
    return NextResponse.json({
      attachment: {
        url: storagePublicUrl(objectKey),
        name: file.name.slice(0, 140) || safeName,
        size: file.size,
        contentType,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Nahrání souboru selhalo." },
      { status: 500 },
    );
  }
}
