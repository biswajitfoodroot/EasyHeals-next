import { revalidatePath } from "next/cache";

/**
 * Network status decides which phone and email a page shows (see lib/network-contact.ts), and
 * hospital, doctor and medical tourism pages are cached for up to an hour, so refresh them the
 * moment a hospital joins or leaves the network.
 */
export function refreshNetworkPages() {
  try {
    revalidatePath("/hospitals/[slug]", "page");
    revalidatePath("/doctors/[slug]", "page");
    revalidatePath("/medicaltourism/[[...path]]", "page");
  } catch {
    // never fail the action over a cache refresh; the pages still refresh within the hour
  }
}
