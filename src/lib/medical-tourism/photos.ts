/**
 * Illustrative pictures, chosen by the visitor's country or, when none is
 * selected, by the region the page language points to.
 */
import type { MtLanguageCode } from "./languages";

type Region = "south-asia" | "africa" | "middle-east" | "europe";

export type MtPhoto = {
  /** key of the description in the page content (`photos.alt`) */
  id: "bangladesh" | "bangladeshTravel" | "iraq" | "kenya" | "nigeria" | "oman" | "unitedKingdom";
  src: string;
  countryId: string;
  region: Region;
  /** keeps faces in view when the frame crops the picture */
  position: string;
};

const photo = (id: MtPhoto["id"], file: string, countryId: string, region: Region, position = "center 25%"): MtPhoto => ({
  id,
  src: `/mt-assets/${file}.webp`,
  countryId,
  region,
  position,
});

const BANGLADESH = photo("bangladesh", "consultation", "bangladesh", "south-asia", "center 43%");
const BANGLADESH_TRAVEL = photo("bangladeshTravel", "reception", "bangladesh", "south-asia", "center");
const NIGERIA = photo("nigeria", "photo-nigeria", "nigeria", "africa");
const KENYA = photo("kenya", "photo-kenya", "kenya", "africa", "center 30%");
const IRAQ = photo("iraq", "photo-iraq", "iraq", "middle-east");
const OMAN = photo("oman", "photo-oman", "oman", "middle-east", "center 20%");
const UNITED_KINGDOM = photo("unitedKingdom", "photo-united-kingdom", "united-kingdom", "europe", "center 30%");

/** Order used when neither country nor region is known; the design's picture leads. */
const ALL = [BANGLADESH, NIGERIA, IRAQ, KENYA, OMAN, UNITED_KINGDOM];

const LANGUAGE_REGION: Partial<Record<MtLanguageCode, Region>> = {
  bn: "south-asia",
  ar: "middle-east",
  fr: "africa",
  sw: "africa",
  ha: "africa",
  so: "africa",
  am: "africa",
};

/** The country's own pictures first, then the rest of its region. */
function forCountry(photos: MtPhoto[], countryId: string): MtPhoto[] {
  const own = photos.filter((item) => item.countryId === countryId);
  if (own.length === 0) return [];
  const region = own[0].region;
  return [...own, ...photos.filter((item) => item.region === region && item.countryId !== countryId)];
}

/** Top picture: follows the enquiry form's country, else the language's region, else all. */
export function heroPhotos(countryId: string, language: MtLanguageCode): MtPhoto[] {
  const country = forCountry([...ALL, BANGLADESH_TRAVEL], countryId);
  if (country.length > 0) return country;
  const region = LANGUAGE_REGION[language];
  return region ? [...ALL, BANGLADESH_TRAVEL].filter((item) => item.region === region) : ALL;
}

/** Country guide picture: follows the selected country tab. Travel scenes lead. */
export function guidePhotos(countryId: string): MtPhoto[] {
  return forCountry([BANGLADESH_TRAVEL, ...ALL], countryId);
}
