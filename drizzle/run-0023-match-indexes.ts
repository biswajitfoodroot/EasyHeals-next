/**
 * Migration — three read indexes for network status, city pages and network matches (plan item 31).
 * Safe to re-run (IF NOT EXISTS) and only adds indexes; no data changes.
 * Run: npx tsx drizzle/run-0023-match-indexes.ts
 * Not applied automatically: the owner approves before it touches the live database.
 */
import { createClient } from "@libsql/client";
import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

const client = createClient({
  url: process.env.TURSO_DATABASE_URL ?? "file:./local.db",
  authToken: process.env.TURSO_AUTH_TOKEN,
});

const STATEMENTS = [
  `CREATE INDEX IF NOT EXISTS hospitals_active_city_idx ON hospitals (is_active, city)`,
  `CREATE INDEX IF NOT EXISTS doctor_aff_hospital_idx ON doctor_hospital_affiliations (hospital_id, is_active)`,
  `CREATE INDEX IF NOT EXISTS agreements_status_tier_idx ON provider_agreements (status, tier_code, hospital_id)`,
];

async function main() {
  for (const statement of STATEMENTS) await client.execute(statement);
  console.log("match indexes ready");
}

main().catch((error) => { console.error(error); process.exit(1); });
