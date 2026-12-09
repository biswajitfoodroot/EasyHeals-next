# Operations runbook: backups, incidents, security testing

Plan items 32 and 35. The steps below are written to be followed; the drills themselves need a person to run them and record the date.

## 1. Backup restore test (do every quarter; record the result below)
EasyHeals data is in Turso (SQLite). A backup nobody has restored is only a hope.
1. In the Turso dashboard, create a database from a point-in-time of the production database into a NEW database named `easyheals-restore-test` (never restore over production).
2. Point a local `.env.restore` at it (URL and token only) and run read-only checks: row counts for `hospitals`, `doctors`, `provider_agreements`, `users`, `appointments`, `audit_logs` against production (within the expected gap).
3. Open three patient-facing records and confirm the encrypted phone fields decrypt only with the production `ENCRYPTION_KEY` (the keys are not in the backup; confirm they are stored in the password vault).
4. Time the whole restore. Write it down: date, who, minutes taken, anything missing.
5. Delete the test database.

| Date | Who | Minutes | Result |
|---|---|---|---|
| (first drill not yet done) | | | |

Secrets that must exist outside the database: `ENCRYPTION_KEY`, `HEALTH_PHI_ENCRYPTION_KEY`, `PHONE_SALT` (never change after the first patient row). Losing them makes patient phones unreadable.

## 2. Incident plan
**Severity**
- S1: patient data exposed or altered, sign-in broken for everyone, site down. Act now.
- S2: a feature broken for many (booking, search, WhatsApp codes). Same day.
- S3: cosmetic or a few users. Normal queue.

**First hour**
1. Name one incident lead and one note-taker. Write the time you learned of it.
2. Contain: for exposure, rotate the affected keys or tokens, and revoke sessions (delete rows in `sessions`). To stop a bad deploy, promote the previous deployment in Vercel.
3. Keep evidence: the Vercel logs, `audit_logs` rows and the error alert text. Do not delete anything.
4. Check `/admin` audit logs for the affected records.

**Patient data exposure**
- Decide within 72 hours whether the Data Protection Board and the affected patients must be told (India's DPDP Act). Ask the company's legal adviser; do not decide alone.
- Tell patients plainly what happened, what data, and what to do.

**After**: write what happened, the cause and the fix; add a test or a check so it cannot recur; add a line to the plan doc's review log.

**Who is told**: owner (always), then the hospital partners affected, then patients if their data was involved.

## 3. Error alerts and load test (item 32)
- Set `ERROR_WEBHOOK_URL` in Vercel to a Slack-style incoming webhook. Server errors are sent with the path, error name and a masked message (no query strings, emails or long numbers). The same error alerts once per ten minutes.
- Before a campaign: `node scripts/load-test.mjs --base <preview url> --concurrency 20 --requests 400`. Do not point it at production. Pass if failures stay under 1% and p95 is under 1500 ms. Without Redis the rate limits do nothing, so check `UPSTASH_REDIS_REST_URL` is set in the environment being tested.
- A hosted error service (Sentry) can replace the webhook later; it needs the owner to create the account and give a DSN.

## 4. Penetration test (scope to give a tester)
In scope: easyheals.com, `/api/*`, sign-in (Google, WhatsApp code, staff password and TOTP), booking, document upload, the admin area.
Out of scope: denial of service, social engineering of staff, third-party services (Meta, Google, Turso, Vercel).
Ask for: authentication and session handling, role bypass (a viewer reaching owner routes), access to another patient's records or documents, injection in search and forms, rate-limit bypass, exposed secrets, and the PHI handling in logs.
Provide: a test patient account, a test staff account per role, and a separate test database copy. Do not give production keys.
Fix order: anything touching patient data first. Keep the report and the fix dates here.
