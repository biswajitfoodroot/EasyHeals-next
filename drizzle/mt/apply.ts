/**
 * Creates the medical tourism tables. Safe to run again: every statement is
 * "IF NOT EXISTS" and no existing table is touched.
 *
 * Usage: npx tsx drizzle/mt/apply.ts <database-host>
 *
 * The host must match TURSO_DATABASE_URL in .env.local, so the target database
 * is always named on purpose. Take a snapshot of the database first.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient } from "@libsql/client";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

async function main() {
  const url = process.env.TURSO_DATABASE_URL ?? "";
  const host = url ? new URL(url.replace(/^libsql:/, "https:")).host : "";
  const confirmed = process.argv[2];

  if (!host || confirmed !== host) {
    console.error(`Not applied. Target database: ${host || "(not configured)"}`);
    console.error("Run again with that host as the argument to confirm.");
    process.exit(1);
  }

  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  const statements = readdirSync(__dirname)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .flatMap((file) => readFileSync(join(__dirname, file), "utf8").split("--> statement-breakpoint"))
    .map((statement) => statement.trim())
    .filter(Boolean);

  await client.batch(statements, "write");
  console.log(`Applied ${statements.length} statements to ${host}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
