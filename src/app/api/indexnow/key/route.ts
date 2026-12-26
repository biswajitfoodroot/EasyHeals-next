import { indexNowKey } from "@/lib/indexnow";

/** The IndexNow key file: the key is meant to be public, it only proves this site owns the address. */
export function GET() {
  const key = indexNowKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
