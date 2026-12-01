import type { ResultSet } from "@libsql/client";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";

/**
 * The database handle the medical tourism services work with. Passing it in keeps
 * them testable against a temporary database.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MtDb = BaseSQLiteDatabase<"async", ResultSet, any>;
