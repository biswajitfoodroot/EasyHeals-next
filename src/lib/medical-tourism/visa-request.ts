/**
 * The details a patient gives to ask for a free visa invitation letter (VIL).
 * Shared by the form in the browser and the enquiry route, so both apply the same rules.
 * Passport numbers are personal: the server stores this only encrypted.
 */
import { z } from "zod";

const text = (max: number) => z.string().trim().max(max).default("");
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).default("");

export const VISA_GENDERS = ["male", "female", "other"] as const;
export const VISA_RELATIONSHIPS = ["spouse", "parent", "child", "sibling", "other"] as const;
export const VISA_MAX_ATTENDANTS = 3;

// Only a phone number is needed to capture the request: name and passport details can follow later (or on WhatsApp),
// and a lead must never be lost because a long form was not finished.
const personShape = {
  givenName: z.string().trim().max(80).default(""),
  surname: text(80),
  passportNo: z.union([z.literal(""), z.string().trim().min(5).max(20).regex(/^[A-Za-z0-9 -]+$/)]).default(""),
  dateOfBirth: date,
};

export const visaDetailsSchema = z.object({
  patient: z.object({
    ...personShape,
    gender: z.union([z.literal(""), z.enum(VISA_GENDERS)]).default(""),
  }),
  attendants: z.array(z.object({
    ...personShape,
    relationship: z.union([z.literal(""), z.enum(VISA_RELATIONSHIPS)]).default(""),
  })).max(VISA_MAX_ATTENDANTS).default([]),
  /** the hospital the patient wants the letter from, as the patient names it */
  hospitalName: text(160),
  travelDate: date,
  address: text(300),
});

export type VisaDetails = z.output<typeof visaDetailsSchema>;
export type VisaDetailsInput = z.input<typeof visaDetailsSchema>;

/** Kinds of file in a visa request. The name carries the kind, so no new column is needed. */
export const VISA_FILE_KINDS = ["passport", "report"] as const;
export type VisaFileKind = (typeof VISA_FILE_KINDS)[number];
/** passport copies for the patient and each attendant, plus reports */
export const VISA_MAX_FILES = 8;

/** The CRM's document type for an uploaded file, read from the name the upload route gave it. */
export const crmDocType = (filename: string): "passport" | "prescription" => (/^passport[-_ ]/i.test(filename) ? "passport" : "prescription");
