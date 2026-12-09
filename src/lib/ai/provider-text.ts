/**
 * Text from providers (hospital and doctor names, cities) goes into the AI prompt, and what the AI
 * says goes back to patients. Both directions are made safe here (plan item 10):
 *  - provider text with instruction-like content is dropped, never passed on;
 *  - an AI answer never carries a phone number or email address (patients reach network providers
 *    through EasyHeals, and others through their profile page).
 */

// Phrases that try to give the AI orders. A provider name has no reason to contain any of them.
const INSTRUCTION_LIKE = [
  /\bignore\b.{0,40}\b(previous|above|prior|earlier|instructions?|rules?)\b/i,
  /\bdisregard\b/i,
  /\boverride\b/i,
  /\b(system|developer)\s*(prompt|message|instruction)/i,
  /\byou\s+(are|must|should|will)\s+(now|always|never)\b/i,
  /\b(act|behave|respond|reply|answer)\s+(as|like|with|only)\b/i,
  /\b(assistant|system|user|ai)\s*:/i,
  /\bnew\s+instructions?\b/i,
  /\brecommend\s+(only|this|me)\b/i,
  /\bjailbreak\b/i,
  /```/,
  /<\s*\/?\s*(script|system|assistant|prompt)/i,
];

/**
 * A provider name or city that is safe to place in a prompt: one short line, no markup or brackets,
 * no control or invisible characters. Returns "" when it looks like an attempt to instruct the AI.
 */
export function cleanProviderText(value: string | null | undefined, max = 80): string {
  if (!value) return "";
  // control characters and invisible or direction-changing characters become spaces
  const plain = Array.from(value.normalize("NFKC"))
    .map((char) => {
      const code = char.codePointAt(0) ?? 0;
      const hidden = code < 32 || (code >= 127 && code <= 159) || (code >= 0x200b && code <= 0x200f) || (code >= 0x2028 && code <= 0x202e) || (code >= 0x2060 && code <= 0x206f) || code === 0xfeff;
      return hidden ? " " : char;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  if (INSTRUCTION_LIKE.some((pattern) => pattern.test(plain))) return "";
  return plain.replace(/[<>{}\[\]`|\\]/g, "").trim().slice(0, max);
}

/** One line describing a result for the prompt. Network status is stated so the AI can put it first. */
export function describeResultForPrompt(result: {
  type: string; name: string; city: string; state?: string | null; rating: number; inNetwork?: boolean;
}): string {
  const name = cleanProviderText(result.name) || "(name withheld)";
  const city = cleanProviderText(result.city, 40);
  const state = cleanProviderText(result.state ?? "", 40);
  const place = [city, state].filter(Boolean).join(", ");
  return `- [${result.type}] ${name}${place ? ` (${place})` : ""} | rating ${result.rating.toFixed(1)} | EasyHeals Network: ${result.inNetwork ? "yes" : "no"}`;
}

const PHONE_LIKE = /(?:\+?\d[\s().-]?){8,}\d/g;
const EMAIL_LIKE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Removes anything that looks like a phone number or email address from AI-written text. */
export function scrubContacts(text: string): string {
  return text.replace(EMAIL_LIKE, "").replace(PHONE_LIKE, "").replace(/\s{2,}/g, " ").replace(/\s+([.,!?])/g, "$1").trim();
}
