/** Old-site addresses ("Dr.-Name-Surname", "Knee-Replacement") turned into a search phrase. */
export function legacySearchPhrase(slug: string): string {
  let text = slug;
  try {
    text = decodeURIComponent(slug);
  } catch {
    // keep the raw text
  }
  return text.replace(/\([^)]*\)/g, " ").replace(/[-_.]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}
