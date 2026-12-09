# Partner API, webhooks and ABDM/ABHA readiness

Plan item 34 (P3, later). This is the groundwork and the decisions needed; no partner API is built yet.

## Partner API: proposed shape
Purpose: a network hospital or a partner system reads its own leads and appointments and pushes availability.
- Base path `/api/partner/v1/*`, separate from staff and patient routes.
- Authentication: one API key per hospital (random 32 bytes, shown once, only its SHA-256 hash stored in a new `partner_api_keys` table with hospital id, scopes, created, last used, revoked). Header `Authorization: Bearer <key>`.
- Scopes: `leads:read`, `appointments:read`, `appointments:write`, `availability:write`.
- Every call is checked against the hospital id stored with the key; a key can never read another hospital's rows.
- Rate limit per key with `rateLimitResponse`; every write goes to the audit log; responses never include a patient's phone unless the patient consented for that hospital (the same rule as the staff screens).
- Zod validation on every body; versioned under `/v1`.

## Webhooks
- Events: `appointment.created`, `appointment.confirmed`, `appointment.cancelled`, `agreement.accepted`.
- Each partner registers an HTTPS URL; the body is signed with HMAC-SHA-256 of the raw body using a per-partner secret, sent as `X-EasyHeals-Signature: t=<unix>,v1=<hex>`; receivers reject signatures older than 5 minutes.
- Retries with growing waits (1 min, 5 min, 30 min, 6 h), then marked failed and shown in admin. Events carry ids and status, not names or phone numbers; the partner fetches details through the API.

## ABDM / ABHA readiness
ABHA (Ayushman Bharat Health Account) sign-in and health-record sharing need registration with the National Health Authority.
Owner steps (cannot be done in code):
1. Register as a Health Information Provider and/or User under the Ayushman Bharat Digital Mission sandbox (sandbox.abdm.gov.in) and get client credentials.
2. Pass the NHA sandbox tests (ABHA creation/verification, consent flow, health record linking) before production approval.
3. Decide which role EasyHeals plays: ABHA address collection only, or full record exchange (FHIR).
Technical groundwork already in place: consent records for patient data, encrypted PHI storage (`HEALTH_PHI_ENCRYPTION_KEY`), audit logging. Still to build when approved: an `abha_address` field on patients (encrypted), the consent-manager callbacks, and FHIR resource mapping for the EMR feature.
