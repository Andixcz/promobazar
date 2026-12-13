import "server-only";

import sharp from "sharp";

const WATERMARKABLE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function isWatermarkableImage(contentType: string): boolean {
  return WATERMARKABLE_TYPES.has(contentType.toLowerCase());
}

function buildWatermarkSvg(width: number, height: number): Buffer {
  const fontSize = Math.max(
    18,
    Math.min(34, Math.round(Math.min(width, height) * 0.048)),
  );
  const tileWidth = Math.round(fontSize * 10.5);
  const tileHeight = Math.round(fontSize * 6);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <pattern id="wm" width="${tileWidth}" height="${tileHeight}" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
        <line x1="0" y1="0" x2="${tileWidth}" y2="${tileHeight}" stroke="rgba(255,255,255,0.12)" stroke-width="1" />
        <line x1="${tileWidth}" y1="0" x2="0" y2="${tileHeight}" stroke="rgba(255,255,255,0.12)" stroke-width="1" />
        <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle"
          font-family="Arial, Helvetica, sans-serif"
          font-size="${fontSize}" font-weight="700" letter-spacing="1.5"
          fill="rgba(0,0,0,0.35)" transform="translate(1.5,1.5)">promobazar</text>
        <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle"
          font-family="Arial, Helvetica, sans-serif"
          font-size="${fontSize}" font-weight="700" letter-spacing="1.5"
          fill="rgba(255,255,255,0.40)">promobazar</text>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#wm)" />
  </svg>`;

  return Buffer.from(svg);
}

/**
 * Vypálí diagonální vodoznak "promobazar" přímo do bajtů obrázku před schválením.
 * Zmenší náhled na max 1600px, aby před schválením neodcházel plný tiskový originál.
 */
export async function applyDeliveryWatermark(
  input: Uint8Array,
): Promise<{ buffer: Buffer; contentType: string }> {
  const resized = await sharp(input, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({
      width: 1600,
      height: 1600,
      fit: "inside",
      withoutEnlargement: true,
    })
    .toBuffer({ resolveWithObject: true });

  const width = Math.max(resized.info.width, 1);
  const height = Math.max(resized.info.height, 1);
  const overlay = buildWatermarkSvg(width, height);

  const output = await sharp(resized.data)
    .composite([{ input: overlay, blend: "over" }])
    .webp({ quality: 82 })
    .toBuffer();

  return { buffer: output, contentType: "image/webp" };
}
