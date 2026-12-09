/**
 * Migration — seo_keywords table (SEO keyword review screen, plan item 15).
 * Safe to re-run. Run: npx tsx drizzle/run-0022-seo-keywords.ts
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
  `CREATE TABLE IF NOT EXISTS seo_keywords (
    id text PRIMARY KEY NOT NULL,
    phrase text NOT NULL,
    speciality_slug text NOT NULL,
    city_slug text NOT NULL,
    used_in text NOT NULL DEFAULT 'heading',
    language text NOT NULL DEFAULT 'en',
    status text NOT NULL DEFAULT 'suggested',
    source text NOT NULL DEFAULT 'variant',
    evidence text,
    evidence_count integer NOT NULL DEFAULT 0,
    decided_by text REFERENCES users(id),
    decided_at integer,
    created_at integer DEFAULT (unixepoch() * 1000)
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS seo_keywords_unique_idx ON seo_keywords (phrase, speciality_slug, city_slug, used_in, language)`,
  `CREATE INDEX IF NOT EXISTS seo_keywords_page_idx ON seo_keywords (speciality_slug, city_slug, status)`,
];

async function main() {
  for (const statement of STATEMENTS) await client.execute(statement);
  console.log("seo_keywords ready");
}

main().catch((error) => { console.error(error); process.exit(1); });
