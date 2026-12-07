export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const MAX_IMAGE_URL_LENGTH = 8192;
export const MAX_STORED_IMAGE_LENGTH = 12_000_000;

export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

const allowedMimeTypes = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);
const dataUrlPattern = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i;

export type ImageValidationResult =
  | { ok: true; kind: "remote" }
  | { ok: true; kind: "data"; mime: string; bytes: number }
  | { ok: false; status: 400 | 413; error: string };

const base64ByteLength = (base64: string) => {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;

  return Math.floor((base64.length * 3) / 4) - padding;
};

export function validateImageValue(value: string): ImageValidationResult {
  if (value.startsWith("/photos/") || value.startsWith("/sprites/") || value.startsWith("https://")) {
    if (value.length > MAX_IMAGE_URL_LENGTH) {
      return { ok: false, status: 400, error: "图片地址过长" };
    }

    return { ok: true, kind: "remote" };
  }

  if (!value.startsWith("data:image/")) {
    return { ok: false, status: 400, error: "不支持的图片地址" };
  }

  const match = dataUrlPattern.exec(value);
  if (!match) {
    return { ok: false, status: 400, error: "图片数据格式不正确" };
  }

  const mime = match[1].toLowerCase();
  if (!allowedMimeTypes.has(mime)) {
    return { ok: false, status: 400, error: "仅支持 JPEG、PNG、WebP、GIF 图片" };
  }

  const base64 = match[2].replace(/\s+/g, "");
  if (base64.length === 0) {
    return { ok: false, status: 400, error: "图片数据为空" };
  }

  const bytes = base64ByteLength(base64);
  if (bytes > MAX_IMAGE_BYTES) {
    return { ok: false, status: 413, error: "单张图片不能超过 3MB" };
  }

  return { ok: true, kind: "data", mime, bytes };
}

export const isAllowedImage = (value: string) => validateImageValue(value).ok;

/**
 * Lenient check for values already in a store. Local desktop data URLs may
 * predate the 3MB upload limit, so reading must not drop them; only new
 * uploads go through validateImageValue.
 */
export function isStoredImageValue(value: string): boolean {
  return (
    value.length <= MAX_STORED_IMAGE_LENGTH &&
    (value.startsWith("/photos/") ||
      value.startsWith("/sprites/") ||
      value.startsWith("https://") ||
      value.startsWith("data:image/"))
  );
}

export function decodeDataImage(value: string): { mime: string; bytes: Buffer } | null {
  const result = validateImageValue(value);
  if (!result.ok || result.kind !== "data") return null;

  const match = dataUrlPattern.exec(value);
  if (!match) return null;

  const bytes = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (bytes.length > MAX_IMAGE_BYTES) return null;

  return { mime: result.mime, bytes };
}
