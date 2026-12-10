/**
 * Which patients a hospital is a network hospital for (plan item 43).
 *
 * An accepted agreement with a tier makes a hospital a network hospital. Its agreed terms can narrow
 * that to patients in India, or to international patients. A hospital with no terms recorded counts
 * for both, so nothing changes until someone unticks a scope.
 *
 * `hospitalIdColumn` is written into SQL as it is: pass a column name from the code, never user input.
 */
import { sql } from "drizzle-orm";

const inScope = (column: "domestic" | "international", hospitalIdColumn: string) =>
  sql.raw(`NOT EXISTS (SELECT 1 FROM hospital_network_terms nt WHERE nt.hospital_id = ${hospitalIdColumn} AND nt.${column} = 0)`);

export const domesticScope = (hospitalIdColumn = "provider_agreements.hospital_id") => inScope("domestic", hospitalIdColumn);
export const internationalScope = (hospitalIdColumn = "provider_agreements.hospital_id") => inScope("international", hospitalIdColumn);
