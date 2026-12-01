/**
 * Authorised local partners shown to patients. A partner is listed only after
 * authorisation and written consent to publish the contact details.
 * The live list is added in stage 3; until then it is empty outside design review.
 */
export type LocalPartner = {
  id: string;
  /** `id` of a country in the page content */
  countryId: string;
  name: string;
  city: string;
  languages: string;
  /** international format */
  phone: string;
  whatsapp?: string;
  email?: string;
  /** Design review placeholder: contact buttons stay inactive */
  sample?: boolean;
};

const sample = (countryId: string, city: string, languages: string): LocalPartner => ({
  id: `sample-${countryId}-${city.toLowerCase()}`,
  countryId,
  name: `Sample partner, ${city}`,
  city,
  languages,
  phone: "+000 0000 0000",
  whatsapp: "+000 0000 0000",
  email: "partner@example.com",
  sample: true,
});

/** Made-up entries for design review only. They are not real partners. */
export const PREVIEW_PARTNERS: LocalPartner[] = [
  sample("bangladesh", "Dhaka", "Bengali, English"),
  sample("bangladesh", "Chattogram", "Bengali, English"),
  sample("nigeria", "Lagos", "English, Hausa"),
  sample("kenya", "Nairobi", "English, Swahili"),
  sample("iraq", "Baghdad", "Arabic, English"),
  sample("oman", "Muscat", "Arabic, English"),
  sample("united-kingdom", "London", "English"),
];
