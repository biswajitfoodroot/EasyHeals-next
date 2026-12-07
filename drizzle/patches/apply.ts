/**
 * Applies the hand-written patches in drizzle/patches (changes outside medical tourism). Safe to run again:
 * tables are "IF NOT EXISTS", added columns are skipped when present, and no
 * other change is made.
 *
 * Usage: npx tsx drizzle/patches/apply.ts <database-host>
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

  // Run again at any time: a column that already exists is skipped, anything else stops the run.
  let skipped = 0;
  for (const statement of statements) {
    try {
      await client.execute(statement);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // comment lines may come first in a statement; look past them
      const sql = statement.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n").trim();
      if (/^ALTER TABLE .* ADD COLUMN/i.test(sql) && /duplicate column/i.test(message)) {
        skipped++;
        continue;
      }
      throw error;
    }
  }
  console.log(`Applied ${statements.length - skipped} statements to ${host} (${skipped} already in place)`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
