/** CRM delivery, against a stand-in that follows the rules of the CRM's own APIs. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient } from "@libsql/client";
import { eq, getTableColumns, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  // throwaway test values, never used outside this file
  process.env.ENCRYPTION_KEY = "11".repeat(32);
  process.env.PHONE_SALT = "test-salt";
});

import * as mt from "@/db/mt-schema";
import { hospitals } from "@/db/schema";
import { mtCrmSettings } from "@/lib/medical-tourism/config";
import { splitPhone } from "@/lib/medical-tourism/dial-codes";
import { createCrmClient } from "@/lib/medical-tourism/server/crm-client";
import { crmSummary, deliverEnquiry, matchCrmHospital, resendEnquiry, runCrmCycle } from "@/lib/medical-tourism/server/crm-delivery";
import { profileSchema, saveProfile } from "@/lib/medical-tourism/server/directory";
import { createEnquiry, enquirySchema, getEnquiry, listEnquiries } from "@/lib/medical-tourism/server/enquiries";

const migration = ["0001_medical_tourism.sql", "0002_crm_delivery.sql", "0003_enquiry_hospital.sql", "0004_enquiry_files.sql", "0005_phone_verified.sql", "0006_enquiry_message.sql"]
  .flatMap((file) => readFileSync(join(process.cwd(), "drizzle/mt", file), "utf8").split("--> statement-breakpoint"))
  .map((s) => s.trim()).filter(Boolean);

type Lead = Record<string, unknown> & { id: string; refId: string; phone: string; isArchived: boolean; status: string };

function fakeCrm() {
  const state = {
    leads: [] as Lead[],
    remarks: [] as { leadId: string; type: string; performedBy: string | null; createdAt: string }[],
    calls: [] as { method: string; path: string }[],
    down: false,
    /** the lead is stored but the reply never arrives */
    loseNextReply: false,
    tokens: 0,
    hospitals: [] as { id: string; name: string; city: string | null }[],
    hospitalsDown: false,
  };

  const add = (lead: Record<string, unknown>) => {
    const stored = {
      status: "new", isArchived: false, assignedToName: null, createdAt: new Date(Date.UTC(2026, 0, state.leads.length + 1)).toISOString(),
      ...lead, id: `id-${state.leads.length + 1}`, refId: `EH-${100001 + state.leads.length}`,
    } as unknown as Lead;
    state.leads.push(stored);
    return stored;
  };

  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? "GET";
    state.calls.push({ method, path: url.pathname });
    if (state.down) throw new Error("connection refused");
    if (url.pathname === "/v1/auth/login") return reply(200, { token: `t${++state.tokens}`, user: { id: "website-user" } });
    if (!(init.headers as Record<string, string>).Authorization) return reply(401, {});

    if (method === "GET" && url.pathname === "/v1/leads") {
      const term = url.searchParams.get("search") ?? "";
      const archived = url.searchParams.get("isArchived") === "true";
      return reply(200, { data: state.leads.filter((l) => l.isArchived === archived && (l.phone.includes(term) || l.refId.includes(term))) });
    }
    if (method === "POST" && url.pathname === "/v1/leads") {
      const body = JSON.parse(String(init.body));
      const samePhone = state.leads.find((l) => l.phone === body.phone);
      if (!body.force && samePhone) return reply(409, { field: "phone", existing: samePhone });
      const sameEmail = body.email && state.leads.find((l) => l.email === body.email);
      if (sameEmail) return reply(409, { field: "email", existing: sameEmail });
      const { force, ...rest } = body;
      void force;
      const lead = add(rest);
      if (state.loseNextReply) {
        state.loseNextReply = false;
        throw new Error("timeout");
      }
      return reply(201, { id: lead.id, ref_id: lead.refId, status: lead.status });
    }
    if (method === "GET" && url.pathname === "/v1/masters/hospitals") {
      if (state.hospitalsDown) return reply(403, {});
      const term = (url.searchParams.get("search") ?? "").toLowerCase();
      // the real reply also carries email addresses, which the website must not keep
      return reply(200, state.hospitals.filter((h) => h.name.toLowerCase().includes(term)).map((h) => ({ ...h, emailIds: ["desk@hospital.example"] })));
    }
    const remarksFor = url.pathname.match(/^\/v1\/leads\/([^/]+)\/remarks$/);
    if (method === "GET" && remarksFor) return reply(200, state.remarks.filter((r) => r.leadId === remarksFor[1]));
    return reply(404, {});
  }) as typeof fetch;

  const client = () => createCrmClient({ url: "https://crm.test", email: "site@test", password: "p" }, fetchImpl);
  return { state, add, client };
}

let db: ReturnType<typeof drizzle>;
let crm: ReturnType<typeof fakeCrm>;

beforeEach(async () => {
  const connection = createClient({ url: ":memory:" });
  await connection.execute("CREATE TABLE hospital_network_terms (hospital_id TEXT PRIMARY KEY, domestic INTEGER, international INTEGER)");
  for (const statement of migration) await connection.execute(statement);
  db = drizzle(connection);
  // only the columns the website reads from its existing hospitals table
  await connection.execute(`CREATE TABLE hospitals (${Object.values(getTableColumns(hospitals)).map((c) => `"${c.name}"`).join(", ")})`);
  await connection.execute("CREATE TABLE provider_agreements (hospital_id TEXT, status TEXT, tier_code TEXT)");
  crm = fakeCrm();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const NOW = new Date("2026-12-04T20:00:00Z");
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

async function submit(over: Record<string, unknown> = {}, at = NOW) {
  const input = enquirySchema.parse({ country: "kenya", treatment: "cardiac", phone: "+254 712 345678", name: "Amina Test", channel: "whatsapp", consent: true, ...over });
  const result = await createEnquiry(db, input, "ip", at, { queueForCrm: true, phoneVerified: true });
  return { ref: result.ref, id: result.id! };
}

const delivery = async (id: string) => (await db.select().from(mt.mtCrmDeliveries).where(eq(mt.mtCrmDeliveries.enquiryId, id)))[0];

describe("phone numbers", () => {
  it("separates the country code", () => {
    expect(splitPhone("+8801712345678")).toEqual({ countryCode: "+880", national: "1712345678" });
    expect(splitPhone("+919175576299")).toEqual({ countryCode: "+91", national: "9175576299" });
    expect(splitPhone("+447700900123")).toEqual({ countryCode: "+44", national: "7700900123" });
    expect(splitPhone("+12025550123")).toEqual({ countryCode: "+1", national: "2025550123" });
    expect(splitPhone("+2348012345678")).toEqual({ countryCode: "+234", national: "8012345678" });
  });
});

describe("settings", () => {
  it("accepts only a complete setup with an encrypted or local address", () => {
    const set = (url: string, email = "a@b", password = "p") => {
      vi.stubEnv("MT_CRM_URL", url);
      vi.stubEnv("MT_CRM_EMAIL", email);
      vi.stubEnv("MT_CRM_PASSWORD", password);
      return mtCrmSettings();
    };
    expect(set("https://crm.easyheals.com/")?.url).toBe("https://crm.easyheals.com");
    expect(set("http://localhost:4000")).not.toBeNull();
    expect(set("http://crm.easyheals.com")).toBeNull();
    expect(set("http://localhost.attacker.example")).toBeNull();
    expect(set("https://crm.easyheals.com", "a@b", "")).toBeNull();
    vi.unstubAllEnvs();
  });
});

describe("delivery", () => {
  it("queues only when asked to, so earlier and test enquiries stay out", async () => {
    const input = enquirySchema.parse({ country: "kenya", treatment: "cancer", phone: "+254700000001", name: "Old", channel: "whatsapp", consent: true });
    await createEnquiry(db, input, "ip", NOW);
    expect(await db.select().from(mt.mtCrmDeliveries)).toEqual([]);
    expect(await runCrmCycle(db, crm.client(), NOW)).toEqual({ delivered: 0, failed: 0, synced: 0 });
    expect(crm.state.calls).toEqual([]);
  });

  it("sends a held enquiry only when a person releases it", async () => {
    const { id } = await submit({ website: "x" });
    expect(await runCrmCycle(db, crm.client(), minutes(10))).toEqual({ delivered: 0, failed: 0, synced: 0 });
    expect((await crmSummary(db, minutes(10))).held).toBe(1);
    expect(await resendEnquiry(db, crm.client(), id, minutes(11))).toBe("delivered");
    expect(crm.state.leads).toHaveLength(1);
  });

  it("creates a new website lead", async () => {
    const { id, ref } = await submit({ needs: ["interpreter"], channel: "email", email: "amina@example.test", utmSource: "facebook" });
    expect(await deliverEnquiry(db, crm.client(), id, NOW)).toBe("delivered");
    expect(crm.state.leads).toHaveLength(1);
    expect(crm.state.leads[0]).toMatchObject({
      name: "Amina Test", phone: "712345678", countryCode: "+254", email: "amina@example.test", country: "Kenya",
      medicalIssue: "Cardiac care", source: "website", status: "new",
      utmParams: { web_ref: ref, channel: "medical_tourism", utm_source: "facebook" },
    });
    expect(crm.state.leads[0].notes).toBe(`Website ${ref} | Cardiac care | Contact: Email | Support: Interpreter`);
    expect(await delivery(id)).toMatchObject({ state: "delivered", crmRef: "EH-100001", match: "new" });
    expect(await getEnquiry(db, id)).toMatchObject({ crm: { crmRef: "EH-100001" } });
  });

  it("marks a returning patient as a re-query and leaves the earlier lead untouched", async () => {
    const earlier = crm.add({ name: "  amina   TEST ", phone: "712345678", countryCode: "+254", status: "prospect" });
    const before = JSON.stringify(earlier);
    const { id } = await submit();
    await deliverEnquiry(db, crm.client(), id, NOW);
    expect(crm.state.leads).toHaveLength(2);
    expect(crm.state.leads[1]).toMatchObject({ status: "new", utmParams: { requery: true, previous_ref: "EH-100001" } });
    expect(String(crm.state.leads[1].notes).startsWith("RE-QUERY of EH-100001 | ")).toBe(true);
    expect(JSON.stringify(crm.state.leads[0])).toBe(before);
    expect(await delivery(id)).toMatchObject({ match: "requery", previousRef: "EH-100001" });
    expect(crm.state.calls.filter((c) => c.method !== "GET" && c.path !== "/v1/auth/login")).toEqual([{ method: "POST", path: "/v1/leads" }]);
  });

  it("notes a shared phone for another name, and finds archived leads", async () => {
    crm.add({ name: "Joseph", phone: "+254712345678", countryCode: "+91", isArchived: true });
    crm.add({ name: "Grace", phone: "712345678", countryCode: "+254" });
    const { id } = await submit();
    await deliverEnquiry(db, crm.client(), id, NOW);
    expect(crm.state.leads[2].notes).toContain("Shares a phone with EH-100002");
    expect(await delivery(id)).toMatchObject({ match: "shared_phone" });
  });

  it("does not call another country's identical number a match", async () => {
    crm.add({ name: "Amina Test", phone: "712345678", countryCode: "+254" });
    const { id } = await submit({ phone: "+255 712345678" });
    await deliverEnquiry(db, crm.client(), id, NOW);
    expect(await delivery(id)).toMatchObject({ state: "delivered", match: "new" });
    expect(crm.state.leads).toHaveLength(2);
  });

  it("moves an already used email into the remark", async () => {
    crm.add({ name: "Other", phone: "999999999", countryCode: "+254", email: "family@example.test" });
    const { id } = await submit({ channel: "email", email: "family@example.test" });
    await deliverEnquiry(db, crm.client(), id, NOW);
    expect(crm.state.leads[1].email).toBeUndefined();
    expect(crm.state.leads[1].notes).toContain("Email (already on another lead): family@example.test");
  });

  it("keeps the enquiry while the CRM is down and delivers it later", async () => {
    const { id } = await submit();
    crm.state.down = true;
    expect(await deliverEnquiry(db, crm.client(), id, NOW)).toBe("failed");
    expect(await delivery(id)).toMatchObject({ state: "pending", attempts: 1, lastError: "The CRM did not respond", nextAttemptAt: minutes(4) });
    expect((await runCrmCycle(db, crm.client(), minutes(2))).failed).toBe(0); // not due yet
    expect((await runCrmCycle(db, crm.client(), minutes(35))).failed).toBe(1);
    expect(await delivery(id)).toMatchObject({ nextAttemptAt: minutes(95) }); // hourly after 30 minutes
    expect(await crmSummary(db, minutes(35))).toEqual({ waiting: 1, attention: 1, missing: 0, held: 0 });

    crm.state.down = false;
    expect((await runCrmCycle(db, crm.client(), minutes(60 * 24 * 40))).delivered).toBe(1); // never given up
    expect(crm.state.leads).toHaveLength(1);
  });

  it("creates one lead when the reply is lost after the CRM stored it", async () => {
    const { id } = await submit();
    crm.state.loseNextReply = true;
    expect(await deliverEnquiry(db, crm.client(), id, NOW)).toBe("failed");
    expect(await deliverEnquiry(db, crm.client(), id, minutes(5))).toBe("delivered");
    expect(crm.state.leads).toHaveLength(1);
    expect(await delivery(id)).toMatchObject({ crmRef: "EH-100001", match: "new" });
  });

  it("creates one lead when two sends run at once", async () => {
    const { id } = await submit();
    const outcomes = await Promise.all([deliverEnquiry(db, crm.client(), id, NOW), deliverEnquiry(db, crm.client(), id, NOW)]);
    expect(outcomes.sort()).toEqual(["delivered", "skipped"]);
    expect(crm.state.leads).toHaveLength(1);
  });

  it("does not create a lead when the search reply is not understood", async () => {
    const { id } = await submit();
    const odd = createCrmClient({ url: "https://crm.test", email: "e", password: "p" }, (async (url: string) =>
      new Response(JSON.stringify(url.endsWith("login") ? { token: "t" } : { message: "maintenance" }), { status: 200 })) as unknown as typeof fetch);
    expect(await deliverEnquiry(db, odd, id, NOW)).toBe("failed");
    expect((await delivery(id)).lastError).toBe("CRM search returned an unexpected reply");
  });
});

describe("reading progress back", () => {
  const sent = async () => {
    const enquiry = await submit();
    await deliverEnquiry(db, crm.client(), enquiry.id, NOW);
    return enquiry.id;
  };
  const row = async () => (await listEnquiries(db, { offset: 0 }, minutes(20))).data[0];

  it("is not a reply while the lead is new and only the website has written on it", async () => {
    const id = await sent();
    crm.state.remarks.push({ leadId: "id-1", type: "remark_added", performedBy: null, createdAt: minutes(1).toISOString() });
    await runCrmCycle(db, crm.client(), minutes(20));
    expect(await delivery(id)).toMatchObject({ crmStatus: "new", crmMissing: false });
    expect((await row()).firstRepliedAt).toBeNull();
  });

  it("counts a person's remark as the reply, timed when it was written", async () => {
    await sent();
    crm.state.remarks.push({ leadId: "id-1", type: "remark_added", performedBy: "advisor", createdAt: minutes(10).toISOString() });
    await runCrmCycle(db, crm.client(), minutes(20));
    expect(await row()).toMatchObject({ firstRepliedAt: minutes(10), status: "contacted", sla: "replied" });
  });

  it("counts a status change, and reports status and handler", async () => {
    const id = await sent();
    Object.assign(crm.state.leads[0], { status: "discussion", assignedToName: "Ravi" });
    await runCrmCycle(db, crm.client(), minutes(20));
    expect(await delivery(id)).toMatchObject({ crmStatus: "discussion", crmHandler: "Ravi" });
    expect(await row()).toMatchObject({ sla: "replied", status: "contacted" });
  });

  it("closes a junked lead without counting a reply", async () => {
    await sent();
    Object.assign(crm.state.leads[0], { status: "junk", isArchived: true });
    await runCrmCycle(db, crm.client(), minutes(20));
    expect(await row()).toMatchObject({ status: "closed", firstRepliedAt: null, sla: "not_required" });
  });

  it("flags a lead that has disappeared and sends it again only when asked", async () => {
    const id = await sent();
    crm.state.leads.length = 0;
    await runCrmCycle(db, crm.client(), minutes(20));
    await runCrmCycle(db, crm.client(), minutes(40));
    expect(crm.state.leads).toHaveLength(0);
    expect((await crmSummary(db, minutes(40))).missing).toBe(1);
    expect(await resendEnquiry(db, crm.client(), id, minutes(41))).toBe("delivered");
    expect(crm.state.leads).toHaveLength(1);
  });

  it("never changes an existing CRM lead", async () => {
    await sent();
    await runCrmCycle(db, crm.client(), minutes(20));
    expect(crm.state.calls.some((c) => ["PATCH", "PUT", "DELETE"].includes(c.method))).toBe(false);
  });
});

describe("hospital on the lead", () => {
  // a network hospital: Medical Tourism lists only those
  const site = async (id: string, name: string, city: string) => {
    await db.run(sql`INSERT INTO hospitals (id, name, slug, city, is_active, is_private) VALUES (${id}, ${name}, ${id}, ${city}, 1, 1)`);
    await db.run(sql`INSERT INTO provider_agreements (hospital_id, status, tier_code) VALUES (${id}, 'accepted', 'basic')`);
  };

  async function enquireAbout(id: string, name: string, city: string) {
    await site(id, name, city);
    await saveProfile(db, profileSchema.parse({ hospitalId: id, ready: true }), "u");
    const { id: enquiryId } = await submit({ hospitalId: id });
    expect(await deliverEnquiry(db, crm.client(), enquiryId, NOW)).toBe("delivered");
    return crm.state.leads[0];
  }

  it("fills in the CRM's own record of the hospital and names it in the remark", async () => {
    crm.state.hospitals.push({ id: "crm-peerless", name: "Peerless Hospital & B K Roy Research Centre", city: "Kolkata" }, { id: "crm-manipal", name: "Manipal Hospital EM Bypass", city: "Kolkata" });
    const lead = await enquireAbout("web-manipal", "Manipal Hospitals EM Bypass", "Kolkata");
    expect(lead).toMatchObject({ hospitalId: "crm-manipal", utmParams: { hospital: "Manipal Hospitals EM Bypass" } });
    expect(String(lead.notes)).toContain("Hospital: Manipal Hospitals EM Bypass, Kolkata");
    expect(String(lead.notes)).not.toContain("not matched");
  });

  it("still creates the lead, naming the hospital, when the CRM has no single match", async () => {
    crm.state.hospitals.push({ id: "a", name: "Manipal Hospital EM Bypass", city: "Kolkata" }, { id: "b", name: "Manipal Hospital EM Bypass", city: "Kolkata" });
    const lead = await enquireAbout("web-manipal", "Manipal Hospitals EM Bypass", "Kolkata");
    expect(lead).not.toHaveProperty("hospitalId");
    expect(String(lead.notes)).toContain("Hospital: Manipal Hospitals EM Bypass, Kolkata (not matched in CRM: please choose it)");
  });

  it("does not hold the lead back when the hospital look-up is refused", async () => {
    crm.state.hospitalsDown = true;
    const lead = await enquireAbout("web-a", "Alpha Hospital", "Mumbai");
    expect(lead).not.toHaveProperty("hospitalId");
    expect(String(lead.notes)).toContain("Hospital: Alpha Hospital, Mumbai");
  });

  it("sends no hospital look-up for an enquiry that names none", async () => {
    const { id } = await submit();
    await deliverEnquiry(db, crm.client(), id, NOW);
    expect(crm.state.calls.some((c) => c.path === "/v1/masters/hospitals")).toBe(false);
    expect(crm.state.leads[0]).not.toHaveProperty("hospitalId");
  });

  it("only ever reads the hospital list", async () => {
    crm.state.hospitals.push({ id: "crm-a", name: "Alpha Hospital", city: "Mumbai" });
    await enquireAbout("web-a", "Alpha Hospital", "Mumbai");
    expect(crm.state.calls.filter((c) => c.path.startsWith("/v1/masters")).every((c) => c.method === "GET")).toBe(true);
  });

  it("matches names apart from generic words, and never guesses", () => {
    const list = [
      { id: "1", name: "Apollo Hospitals", city: "Chennai" },
      { id: "2", name: "Apollo Hospitals", city: "Delhi" },
      { id: "3", name: "The Fortis Hospital", city: null },
    ];
    expect(matchCrmHospital(list, "Apollo Hospital", "Chennai")?.id).toBe("1");
    expect(matchCrmHospital(list, "Apollo Hospitals", "New Delhi")?.id).toBe("2");
    expect(matchCrmHospital(list, "Apollo Hospitals", "Mumbai")).toBeNull();
    expect(matchCrmHospital(list, "Fortis", "Mumbai")?.id).toBe("3");
    expect(matchCrmHospital(list, "Apollo Gleneagles", "Kolkata")).toBeNull();
    expect(matchCrmHospital([...list, { id: "4", name: "Fortis", city: "Mumbai" }], "Fortis Hospital", "Mumbai")).toBeNull();
  });
});

describe("a number without a WhatsApp code", () => {
  it("is still sent to the CRM, marked as not confirmed so the coordinator checks it on the first call", async () => {
    const { buildCrmLead } = await import("@/lib/medical-tourism/server/crm-delivery");
    const base = { ref: "EHMT-TEST", treatment: "cardiac", country: "kenya", channel: "whatsapp", needs: [], language: "en", restricted: false, hospitalName: null, hospitalCity: null, preferredTime: null, timeZone: null } as never;
    const patient = { name: "A Patient", phone: "+254712345678", email: null };
    const unconfirmed = buildCrmLead({ ...(base as object), phoneVerified: false } as never, patient, "new", null, true);
    expect(unconfirmed.notes).toMatch(/^NUMBER NOT VERIFIED/);
    expect(unconfirmed.utmParams.phone_verified).toBe(false);
    const confirmed = buildCrmLead({ ...(base as object), phoneVerified: true } as never, patient, "new", null, true);
    expect(confirmed.notes).not.toMatch(/NOT VERIFIED/);
  });
});

describe("the patient's own note", () => {
  it("goes into the CRM remark after the labels, on one line", async () => {
    const { buildCrmLead } = await import("@/lib/medical-tourism/server/crm-delivery");
    const enquiry = { ref: "EHMT-TEST", treatment: "cardiac", country: "kenya", channel: "whatsapp", needs: [], language: "en", restricted: false, hospitalName: null, hospitalCity: null, preferredTime: null, timeZone: null, phoneVerified: false } as never;
    const lead = buildCrmLead(enquiry, { name: "A Patient", phone: "+254712345678", email: null, message: "Knee pain\n\nMRI done in May,   budget 5 lakh" }, "new", null, true);
    expect(lead.notes).toMatch(/Website EHMT-TEST .*\| Patient note: Knee pain MRI done in May, budget 5 lakh$/);
    const none = buildCrmLead(enquiry, { name: "A Patient", phone: "+254712345678", email: null, message: "  " }, "new", null, true);
    expect(none.notes).not.toMatch(/Patient note/);
  });
});
