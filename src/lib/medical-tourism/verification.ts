/**
 * Whether an enquiry needs the patient's WhatsApp number confirmed with a code before it is sent.
 * Switched off for now (9 December 2026, owner's decision): every enquiry is captured, marked "not verified"
 * in the CRM, and still counts as an ad conversion. Set to true to bring the code step back; nothing else changes.
 */
export const MT_PHONE_CODE_REQUIRED = false;
