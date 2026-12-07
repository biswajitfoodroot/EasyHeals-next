/**
 * Which main speciality each treatment, procedure and test belongs to (action register F1–F3).
 *
 * One speciality per item, stored as a row in taxonomy_edges (parent = the speciality, child = the item).
 * A proposal (src/data/speciality-mapping-draft.json) is shown for an owner or admin to approve or
 * change; nothing is stored until they save.
 */
import { and, eq, inArray } from "drizzle-orm";

import { taxonomyEdges, taxonomyNodes } from "@/db/schema";
import type { db as AppDb } from "@/db/client";

type Db = typeof AppDb;

export const MAPPABLE_TYPES = ["treatment", "procedure", "pathology", "radiology", "service"] as const;

export type SpecialityMapItem = {
  id: string;
  type: string;
  slug: string;
  title: string;
  /** the approved speciality, or null while it has none */
  currentId: string | null;
  /** the proposed speciality, or null when there is no proposal */
  draftId: string | null;
};

export type SpecialityMap = {
  specialties: { id: string; title: string }[];
  items: SpecialityMapItem[];
};

type Proposal = { slug: string; speciality: string | null }[];

/** Everything the approval screen needs: the specialities, every item, its approved and proposed speciality. */
export async function loadSpecialityMap(db: Db, proposal: Proposal): Promise<SpecialityMap> {
  const nodes = await db
    .select({ id: taxonomyNodes.id, type: taxonomyNodes.type, slug: taxonomyNodes.slug, title: taxonomyNodes.title })
    .from(taxonomyNodes)
    .where(eq(taxonomyNodes.isActive, true));

  const specialties = nodes.filter((n) => n.type === "specialty").sort((a, b) => a.title.localeCompare(b.title));
  const mappable = nodes.filter((n) => (MAPPABLE_TYPES as readonly string[]).includes(n.type));
  const specialtyIds = specialties.map((s) => s.id);

  const edges = specialtyIds.length
    ? await db
        .select({ parent: taxonomyEdges.parentNodeId, child: taxonomyEdges.childNodeId })
        .from(taxonomyEdges)
        .where(inArray(taxonomyEdges.parentNodeId, specialtyIds))
    : [];
  const currentByChild = new Map(edges.map((e) => [e.child, e.parent]));

  const idByTitle = new Map(specialties.map((s) => [s.title, s.id]));
  const draftBySlug = new Map(proposal.map((p) => [p.slug, p.speciality ? idByTitle.get(p.speciality) ?? null : null]));

  return {
    specialties: specialties.map(({ id, title }) => ({ id, title })),
    items: mappable
      .map((n) => ({ id: n.id, type: n.type, slug: n.slug, title: n.title, currentId: currentByChild.get(n.id) ?? null, draftId: draftBySlug.get(n.slug) ?? null }))
      .sort((a, b) => a.type.localeCompare(b.type) || a.title.localeCompare(b.title)),
  };
}

export type Assignment = { id: string; specialityId: string | null };

/**
 * Saves the chosen specialities. A null speciality removes an item's speciality.
 * Throws when an id is not a mappable item or a speciality, so nothing is half-saved.
 */
export async function saveSpecialityMap(db: Db, assignments: Assignment[]): Promise<{ saved: number }> {
  const unique = new Map(assignments.map((a) => [a.id, a])); // the last choice for an item wins
  const list = [...unique.values()];
  if (!list.length) return { saved: 0 };

  const wanted = [...new Set([...list.map((a) => a.id), ...list.flatMap((a) => (a.specialityId ? [a.specialityId] : []))])];
  const nodes = await db
    .select({ id: taxonomyNodes.id, type: taxonomyNodes.type })
    .from(taxonomyNodes)
    .where(and(inArray(taxonomyNodes.id, wanted), eq(taxonomyNodes.isActive, true)));
  const typeById = new Map(nodes.map((n) => [n.id, n.type]));

  for (const a of list) {
    if (!(MAPPABLE_TYPES as readonly string[]).includes(typeById.get(a.id) ?? "")) throw new Error("One of the items cannot be assigned a speciality");
    if (a.specialityId && typeById.get(a.specialityId) !== "specialty") throw new Error("One of the chosen specialities does not exist");
  }

  const allSpecialties = await db.select({ id: taxonomyNodes.id }).from(taxonomyNodes).where(eq(taxonomyNodes.type, "specialty"));
  const specialtyIds = allSpecialties.map((s) => s.id);

  const rows = list.filter((a) => a.specialityId).map((a) => ({ parentNodeId: a.specialityId as string, childNodeId: a.id }));
  const statements = [
    // one speciality per item: clear the earlier one, then add the chosen one
    db.delete(taxonomyEdges).where(and(inArray(taxonomyEdges.childNodeId, list.map((a) => a.id)), inArray(taxonomyEdges.parentNodeId, specialtyIds))),
  ];
  for (let i = 0; i < rows.length; i += 100) statements.push(db.insert(taxonomyEdges).values(rows.slice(i, i + 100)) as never);
  await db.batch(statements as [(typeof statements)[0], ...typeof statements]);
  return { saved: list.length };
}
