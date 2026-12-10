/**
 * Talks to the CRM through its existing APIs; the CRM itself is not changed.
 * This client reads, and creates new leads, hospitals and payout rows. It never edits or deletes.
 *
 * Error messages hold a status code only: CRM replies can contain patient details.
 */

export type CrmSettings = { url: string; email: string; password: string };

export type CrmLead = {
  id: string;
  refId: string;
  name: string;
  phone: string | null;
  countryCode: string | null;
  status: string | null;
  assignedToName: string | null;
  createdAt: string | null;
  utmParams: Record<string, unknown>;
};

export type CrmHospital = { id: string; name: string; city: string | null };

/** A hospital in the CRM's master data with its booking contact. */
export type CrmHospitalRecord = CrmHospital & { contactPerson: string | null; contactPhone: string | null; contactEmail: string | null };

export type CrmRemark ={ type: string; performedBy: string | null; createdAt: string | null };

export type CrmCreateResult =
  | { ok: true; id: string; refId: string }
  /** the CRM already holds a lead with this phone or email */
  | { ok: false; duplicate: "phone" | "email" };

export type CrmClient = ReturnType<typeof createCrmClient>;

const TIMEOUT_MS = 10_000;

export class CrmError extends Error {}

function parseParams(value: unknown): Record<string, unknown> {
  let parsed = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return {};
    }
  }
  return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
}

export function createCrmClient(settings: CrmSettings, fetchImpl: typeof fetch = fetch) {
  let session: { token: string; userId: string } | null = null;

  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetchImpl(`${settings.url}${path}`, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new CrmError("The CRM did not respond");
    }
  }

  async function signIn() {
    const response = await call("/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: settings.email, password: settings.password }),
    });
    if (!response.ok) throw new CrmError(`CRM sign-in failed (${response.status})`);
    const body = (await response.json().catch(() => null)) as { token?: string; user?: { id?: string } } | null;
    if (!body?.token) throw new CrmError("CRM sign-in returned no token");
    session = { token: body.token, userId: body.user?.id ?? "" };
    return session;
  }

  async function authorised(path: string, init: RequestInit = {}): Promise<Response> {
    const send = async () => {
      const { token } = session ?? (await signIn());
      return call(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
    };
    const response = await send();
    if (response.status !== 401 && response.status !== 403) return response;
    session = null; // the sign-in has expired: sign in once more
    return send();
  }

  async function list(query: string): Promise<CrmLead[]> {
    const response = await authorised(`/v1/leads?${query}`);
    if (!response.ok) throw new CrmError(`CRM search failed (${response.status})`);
    const body = (await response.json().catch(() => null)) as { data?: (Omit<CrmLead, "utmParams"> & { utmParams?: unknown })[] } | null;
    // an unexpected reply must not read as "no such lead", which would create a second one
    if (!Array.isArray(body?.data)) throw new CrmError("CRM search returned an unexpected reply");
    return body.data.map((lead) => ({ ...lead, utmParams: parseParams(lead.utmParams) }));
  }

  return {
    /** id of the CRM user this website signs in as */
    userId: () => session?.userId ?? "",

    /** Active and archived leads matching a phone number or CRM reference. */
    async search(term: string): Promise<CrmLead[]> {
      const query = `search=${encodeURIComponent(term)}&limit=100`;
      const active = await list(query);
      const archived = await list(`${query}&isArchived=true&includeConverted=true`);
      return [...active, ...archived];
    },

    async create(lead: Record<string, unknown>): Promise<CrmCreateResult> {
      const response = await authorised("/v1/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(lead),
      });
      const body = (await response.json().catch(() => null)) as { id?: string; ref_id?: string; field?: string } | null;
      if (response.status === 409 && (body?.field === "phone" || body?.field === "email")) return { ok: false, duplicate: body.field };
      if (!response.ok || !body?.id || !body.ref_id) throw new CrmError(`CRM did not create the lead (${response.status})`);
      return { ok: true, id: body.id, refId: body.ref_id };
    },

    /** Active hospitals in the CRM's master data whose name contains the term. Read only. */
    async hospitals(term: string): Promise<CrmHospital[]> {
      const response = await authorised(`/v1/masters/hospitals?search=${encodeURIComponent(term)}`);
      if (!response.ok) throw new CrmError(`CRM hospitals could not be read (${response.status})`);
      const body = (await response.json().catch(() => null)) as { id?: unknown; name?: unknown; city?: unknown }[] | null;
      if (!Array.isArray(body)) throw new CrmError("CRM hospitals returned an unexpected reply");
      // only these three fields are kept: the reply also holds the hospitals' email addresses
      return body.flatMap((row) => typeof row.id === "string" && typeof row.name === "string"
        ? [{ id: row.id, name: row.name, city: typeof row.city === "string" ? row.city : null }]
        : []);
    },

    /** Every hospital in the CRM's master data, for matching with the website's. Read only. */
    async allHospitals(): Promise<CrmHospitalRecord[]> {
      const response = await authorised("/v1/masters/hospitals");
      if (!response.ok) throw new CrmError(`CRM hospitals could not be read (${response.status})`);
      const body = (await response.json().catch(() => null)) as Record<string, unknown>[] | null;
      if (!Array.isArray(body)) throw new CrmError("CRM hospitals returned an unexpected reply");
      const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
      return body.flatMap((row) => typeof row.id === "string" && typeof row.name === "string"
        ? [{ id: row.id, name: row.name, city: text(row.city), contactPerson: text(row.contactPerson), contactPhone: text(row.contactPhone), contactEmail: text(row.contactEmail) }]
        : []);
    },

    async createHospital(hospital: { name: string; city?: string; state?: string; address?: string; website?: string; contactPerson?: string; contactPhone?: string; contactEmail?: string }): Promise<{ id: string }> {
      const response = await authorised("/v1/masters/hospitals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(hospital),
      });
      const body = (await response.json().catch(() => null)) as { id?: string } | null;
      if (!response.ok || !body?.id) throw new CrmError(`CRM did not create the hospital (${response.status})`);
      return { id: body.id };
    },

    /** How many payout rules the CRM holds for a hospital. */
    async payoutCount(hospitalId: string): Promise<number> {
      const response = await authorised(`/v1/masters/hospitals/${encodeURIComponent(hospitalId)}/agreements`);
      if (!response.ok) throw new CrmError(`CRM payout rules could not be read (${response.status})`);
      const body = (await response.json().catch(() => null)) as unknown;
      if (!Array.isArray(body)) throw new CrmError("CRM payout rules returned an unexpected reply");
      return body.length;
    },

    async createPayout(hospitalId: string, percent: number, notes: string): Promise<void> {
      const response = await authorised(`/v1/masters/hospitals/${encodeURIComponent(hospitalId)}/agreements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payoutType: "percentage", payoutValue: percent, notes }),
      });
      if (!response.ok) throw new CrmError(`CRM did not accept the payout rule (${response.status})`);
    },

    /** Attaches a file to an existing lead (the CRM's Docs tab). Never edits or deletes. */
    async uploadDocument(leadId: string, file: { bytes: Uint8Array; filename: string; mimeType: string; docType: string; notes?: string }): Promise<void> {
      const form = new FormData();
      form.append("file", new Blob([file.bytes as BlobPart], { type: file.mimeType }), file.filename);
      form.append("docType", file.docType);
      if (file.notes) form.append("notes", file.notes);
      const response = await authorised(`/v1/leads/${encodeURIComponent(leadId)}/documents`, { method: "POST", body: form });
      if (!response.ok) throw new CrmError(`CRM did not accept the document (${response.status})`);
    },

    async remarks(leadId: string): Promise<CrmRemark[]> {
      const response = await authorised(`/v1/leads/${encodeURIComponent(leadId)}/remarks`);
      if (!response.ok) throw new CrmError(`CRM remarks could not be read (${response.status})`);
      const body = (await response.json().catch(() => null)) as CrmRemark[] | null;
      return Array.isArray(body) ? body : [];
    },
  };
}
