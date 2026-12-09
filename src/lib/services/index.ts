/**
 * Service interfaces (plan item 33). Payments, maps and the AI text model each sit behind an interface;
 * features call these, never a vendor. To change a vendor, add an implementation and set it here.
 */
export { getPaymentProvider } from "@/lib/payments";
export type { PaymentProvider } from "@/lib/payments";
export { getMapsProvider, setMapsProvider } from "./maps";
export type { MapsProvider } from "./maps";
export { getTextModel, setTextModel } from "./ai-model";
export type { TextModel } from "./ai-model";
