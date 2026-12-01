/** Splits an international number into country calling code and national number. */

/** Every two-digit calling code. "1" and "7" are the only one-digit codes; the rest have three. */
const TWO_DIGIT = new Set([
  "20", "27", "30", "31", "32", "33", "34", "36", "39", "40", "41", "43", "44", "45", "46", "47", "48", "49",
  "51", "52", "53", "54", "55", "56", "57", "58", "60", "61", "62", "63", "64", "65", "66",
  "81", "82", "84", "86", "90", "91", "92", "93", "94", "95", "98",
]);

/** @param phone number in the form "+<digits>", as stored with an enquiry */
export function splitPhone(phone: string): { countryCode: string; national: string } {
  const digits = phone.replace(/\D/g, "");
  const length = digits.startsWith("1") || digits.startsWith("7") ? 1 : TWO_DIGIT.has(digits.slice(0, 2)) ? 2 : 3;
  return { countryCode: `+${digits.slice(0, length)}`, national: digits.slice(length) };
}
