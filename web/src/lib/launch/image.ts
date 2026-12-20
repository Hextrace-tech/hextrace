// Token pictures live on chain, inside the token's own metadata (UERC20 stores the "image" text and returns it from
// tokenURI). There is no server and no outside storage: the creator's browser crops the file to a square, shrinks it
// and turns it into a data: URI small enough to store cheaply. Gas grows with its length, hence the cap.

/** Longest picture we store or show, in characters of the data: URI (≈ 9 KB of image). */
export const IMAGE_MAX_CHARS = 12_000;
const DATA_IMAGE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Only small raster data: URIs count as a token picture; anything else (links, SVG, scripts) is ignored. */
export const isTokenImage = (s: string | undefined): s is string => !!s && s.length <= IMAGE_MAX_CHARS && DATA_IMAGE.test(s);

const TYPES = /^image\/(png|jpeg|webp|gif)$/;

/** File → square data: URI under the cap. Tries smaller sizes and stronger compression until it fits. */
export async function shrinkImage(file: File): Promise<string> {
  if (!TYPES.test(file.type)) throw new Error("Use a PNG, JPG, WebP or GIF picture.");
  if (file.size > 15_000_000) throw new Error("That file is larger than 15 MB.");
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("This file could not be read as a picture.");
  }
  try {
    for (const [size, q] of [
      [128, 0.86],
      [128, 0.72],
      [112, 0.66],
      [96, 0.6],
      [80, 0.55],
    ] as const) {
      const uri = draw(bmp, size, q);
      if (uri.length <= IMAGE_MAX_CHARS) return uri;
    }
  } finally {
    bmp.close();
  }
  throw new Error("This picture stays too large even when shrunk. Try a simpler one.");
}

/** Centre-crops to a square and encodes as WebP, or JPEG where the browser cannot write WebP (older Safari). */
function draw(bmp: ImageBitmap, size: number, quality: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot prepare the picture.");
  const side = Math.min(bmp.width, bmp.height);
  const sx = (bmp.width - side) / 2;
  const sy = (bmp.height - side) / 2;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, sx, sy, side, side, 0, 0, size, size);
  const webp = canvas.toDataURL("image/webp", quality);
  if (webp.startsWith("data:image/webp")) return webp;
  // JPEG has no transparency: put the picture on the site's charcoal so transparent logos keep their shape.
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#141414";
  ctx.fillRect(0, 0, size, size);
  return canvas.toDataURL("image/jpeg", quality);
}

/** Decodes a token's tokenURI ("data:application/json;base64,…") and returns its picture if it is a valid one. */
export function imageFromTokenUri(uri: string): string | undefined {
  const m = /^data:application\/json;base64,([A-Za-z0-9+/]+={0,2})$/.exec(uri);
  if (!m) return undefined;
  try {
    const bytes = Uint8Array.from(atob(m[1]), (ch) => ch.charCodeAt(0));
    const json = JSON.parse(new TextDecoder().decode(bytes)) as { image?: unknown };
    return typeof json.image === "string" && isTokenImage(json.image) ? json.image : undefined;
  } catch {
    return undefined;
  }
}
