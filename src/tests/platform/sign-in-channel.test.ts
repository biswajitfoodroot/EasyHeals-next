/** WhatsApp sign-in channel (A1–A2) and the public address (H1). */
import { afterEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({ whatsapp_otp: false }));
vi.mock("@/lib/config/feature-flags", () => ({
  isFeatureEnabled: async (key: string) => (flags as Record<string, boolean>)[key] ?? false,
}));

import { codeChannel, requireCodeChannel } from "@/lib/sign-in/channel";
import { sendWhatsAppCode, whatsAppCodePayload, whatsAppCodeSettings, whatsAppSendUrl } from "@/lib/notifications/whatsapp-otp";
import { LEGACY_HOSTS, SITE_URL } from "@/lib/site-url";

const SETTINGS = { WHATSAPP_PHONE_NUMBER_ID: "123456789012345", WHATSAPP_ACCESS_TOKEN: "token", WHATSAPP_OTP_TEMPLATE: "easyheals_sign_in" };

function withSettings() {
  for (const [name, value] of Object.entries(SETTINGS)) vi.stubEnv(name, value);
}

afterEach(() => {
  vi.unstubAllEnvs();
  flags.whatsapp_otp = false;
});

describe("WhatsApp sender (Meta Cloud API, no MSG91)", () => {
  it("is off until every setting exists", () => {
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token");
    expect(whatsAppCodeSettings()).toBeNull();
    withSettings();
    const settings = whatsAppCodeSettings()!;
    expect(settings).toEqual({ phoneNumberId: "123456789012345", accessToken: "token", template: "easyheals_sign_in", language: "en", graphVersion: "v23.0" });
    expect(whatsAppSendUrl(settings)).toBe("https://graph.facebook.com/v23.0/123456789012345/messages");
  });

  it("puts the code in the message and the copy-code button, and sends digits only", () => {
    withSettings();
    const message = whatsAppCodePayload(whatsAppCodeSettings()!, "+254712345678", "482913");
    expect(message).toMatchObject({ messaging_product: "whatsapp", to: "254712345678", type: "template", template: { name: "easyheals_sign_in" } });
    expect(JSON.stringify(message.template.components)).toBe(
      JSON.stringify([
        { type: "body", parameters: [{ type: "text", text: "482913" }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "482913" }] },
      ]),
    );
  });

  it("logs only the status and Meta's error numbers, never the number, code or message text", async () => {
    withSettings();
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { logged.push(args.join(" ")); });
    const reply = { error: { message: "(#100) Object with ID 254712345678 does not exist, code 482913", type: "OAuthException", code: 100, error_subcode: 33, fbtrace_id: "AbC123xyz" } };
    const fetchImpl = (async () => new Response(JSON.stringify(reply), { status: 400 })) as unknown as typeof fetch;
    const error = await sendWhatsAppCode(whatsAppCodeSettings()!, "+254712345678", "482913", fetchImpl).catch((e) => e);
    spy.mockRestore();
    expect(logged.join("\n")).toContain("HTTP 400, code 100, subcode 33, type OAuthException, trace AbC123xyz");
    for (const text of [logged.join("\n"), String(error.message)]) {
      expect(text).not.toContain("254712345678");
      expect(text).not.toContain("482913");
      expect(text).not.toContain("does not exist");
    }
    expect(error).toMatchObject({ code: "AUTH_CODE_UNAVAILABLE", statusCode: 502 });
  });

  it("reports a failed send without repeating Meta's reply, and signs the call with the token", async () => {
    withSettings();
    let auth = "";
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      auth = (init.headers as Record<string, string>).Authorization;
      return new Response("number +254712345678 is not on WhatsApp", { status: 400 });
    }) as unknown as typeof fetch;
    const error = await sendWhatsAppCode(whatsAppCodeSettings()!, "+254712345678", "482913", fetchImpl).catch((e) => e);
    expect(error).toMatchObject({ code: "AUTH_CODE_UNAVAILABLE", statusCode: 502 });
    expect(String(error.message)).not.toContain("254712345678");
    expect(String(error.message)).not.toContain("482913");
    expect(auth).toBe("Bearer token");
  });
});

describe("choosing where codes go", () => {
  it("uses WhatsApp only when the switch is on and the settings exist", async () => {
    vi.stubEnv("NODE_ENV", "production");
    withSettings();
    expect(await codeChannel()).toBeNull();
    flags.whatsapp_otp = true;
    expect(await codeChannel()).toBe("whatsapp");
  });

  it("never sends SMS: in production without WhatsApp, phone sign-in is unavailable", async () => {
    vi.stubEnv("NODE_ENV", "production");
    flags.whatsapp_otp = true;
    expect(await codeChannel()).toBeNull();
    await expect(requireCodeChannel()).rejects.toMatchObject({ code: "AUTH_CODE_UNAVAILABLE", statusCode: 503 });
  });

  it("prints codes in the terminal only during local development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await codeChannel()).toBe("dev-log");
  });
});

describe("public address", () => {
  it("is easyheals.com, and older addresses are known", () => {
    expect(SITE_URL).toBe("https://easyheals.com");
    expect(LEGACY_HOSTS.has("medipedia.co.in")).toBe(true);
    expect(LEGACY_HOSTS.has("easy-heals-next.vercel.app")).toBe(true);
    expect(LEGACY_HOSTS.has("easyheals.com")).toBe(false);
  });
});
