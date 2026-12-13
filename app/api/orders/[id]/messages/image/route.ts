import { NextResponse, type NextRequest } from "next/server";
import { and, eq, or } from "drizzle-orm";
import sharp from "sharp";

import { getServerSession } from "@/lib/auth-session";
import { db } from "@/lib/db";
import { marketplaceOrder } from "@/lib/db/schema";
import { putObjectBuffer } from "@/lib/storage/b2-client";
import { isB2Configured } from "@/lib/storage/b2-env";
import { storagePublicUrl } from "@/lib/storage/storage-url";

export const dynamic = "force-dynamic";

const MAX_CHAT_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_CHAT_IMAGE_DIMENSION = 1600;
const ALLOWED_CHAT_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/heic",
  "image/heif",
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
    return NextResponse.json({ error: "Chybí obrázek." }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_CHAT_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Obrázek může mít nejvýš 8 MB." },
      { status: 400 },
    );
  }

  if (file.type && !ALLOWED_CHAT_IMAGE_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "Podporujeme jen obrázky (JPG, PNG, WebP, GIF, AVIF, HEIC)." },
      { status: 400 },
    );
  }

  const [participant] = await db
    .select({ id: marketplaceOrder.id })
    .from(marketplaceOrder)
    .where(
      and(
        eq(marketplaceOrder.id, orderId),
        or(
          eq(marketplaceOrder.creatorUserId, userId),
          eq(marketplaceOrder.clientUserId, userId),
        ),
      ),
    )
    .limit(1);

  if (!participant) {
    return NextResponse.json({ error: "Zakázka nenalezena." }, { status: 404 });
  }

  let compressed: Buffer;
  try {
    const raw = Buffer.from(await file.arrayBuffer());
    compressed = await sharp(raw, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({
        width: MAX_CHAT_IMAGE_DIMENSION,
        height: MAX_CHAT_IMAGE_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 78, effort: 4 })
      .toBuffer();
  } catch {
    return NextResponse.json(
      { error: "Soubor se nepodařilo zpracovat jako obrázek." },
      { status: 400 },
    );
  }

  const objectKey = `uploads/${userId}/order-chat/${orderId}/${crypto.randomUUID()}.webp`;

  try {
    await putObjectBuffer({
      objectKey,
      contentType: "image/webp",
      body: new Uint8Array(compressed),
    });
    return NextResponse.json({ imageUrl: storagePublicUrl(objectKey) });
  } catch {
    return NextResponse.json(
      { error: "Nahrání obrázku selhalo." },
      { status: 500 },
    );
  }
}
