/**
 * Rules for the prescription and report files a patient can attach to an enquiry.
 * Pure, so the browser form and the server use the same limits.
 */
export const MT_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const MT_UPLOAD_MAX_FILES = 3;
/** a visa letter request carries passport copies as well as reports */
export const MT_UPLOAD_MAX_FILES_VISA = 8;
export const MT_UPLOAD_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp";

export type UploadKind = { mime: "application/pdf" | "image/jpeg" | "image/png" | "image/webp"; ext: "pdf" | "jpg" | "png" | "webp" };

/** What the file really is, from its first bytes; the name and browser-reported type are not trusted. */
export function sniffUpload(bytes: Uint8Array): UploadKind | null {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (starts(0x25, 0x50, 0x44, 0x46)) return { mime: "application/pdf", ext: "pdf" };
  if (starts(0xff, 0xd8, 0xff)) return { mime: "image/jpeg", ext: "jpg" };
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: "image/png", ext: "png" };
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return { mime: "image/webp", ext: "webp" };
  return null;
}

/** A display name without folders, control characters or markup, at most 80 characters, with the true extension. */
export function safeUploadName(original: string, ext: string): string {
  const base = original
    .replace(/^.*[\/]/, "")
    .replace(/\.[^.]*$/, "")
    .replace(/[^\p{L}\p{N} _-]+/gu, "")
    .trim()
    .slice(0, 60);
  return `${base || "prescription"}.${ext}`;
}
