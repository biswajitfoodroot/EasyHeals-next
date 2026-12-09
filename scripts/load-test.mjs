/**
 * Small load test for before a campaign (plan item 32). No install needed: node scripts/load-test.mjs
 *
 *   node scripts/load-test.mjs --base http://localhost:5000 --concurrency 20 --requests 400
 *
 * Fetches a mix of public pages and read APIs and reports errors and latency (p50, p95, max).
 * It refuses easyheals.com unless --allow-production is given, and it only does GET requests.
 * Run it against a preview deployment or local build, and watch the database and Vercel dashboards meanwhile.
 */
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const base = (flag("base", "http://localhost:5000")).replace(/\/$/, "");
const concurrency = Math.max(1, Number(flag("concurrency", 10)));
const total = Math.max(1, Number(flag("requests", 200)));
const paths = (flag("paths", "") || "/,/hospitals,/doctors,/specialities,/cities,/api/public/hospitals,/api/public/doctors,/api/v1/search/suggest?q=card").split(",");

if (/(^|\/\/)(www\.)?easyheals\.com/.test(base) && !args.includes("--allow-production")) {
  console.error("Refusing to load-test production. Use a preview or local URL, or pass --allow-production if you are sure.");
  process.exit(1);
}

const timings = [];
const failures = new Map();
let sent = 0;

async function worker() {
  while (sent < total) {
    const n = sent++;
    const path = paths[n % paths.length];
    const started = performance.now();
    try {
      const response = await fetch(base + path, { redirect: "follow" });
      await response.arrayBuffer();
      timings.push(performance.now() - started);
      if (!response.ok) failures.set(`${response.status} ${path}`, (failures.get(`${response.status} ${path}`) ?? 0) + 1);
    } catch (error) {
      failures.set(`error ${path}`, (failures.get(`error ${path}`) ?? 0) + 1);
    }
  }
}

const begin = performance.now();
await Promise.all(Array.from({ length: concurrency }, worker));
const seconds = (performance.now() - begin) / 1000;

timings.sort((a, b) => a - b);
const at = (p) => (timings.length ? timings[Math.min(timings.length - 1, Math.floor(timings.length * p))].toFixed(0) : "n/a");
console.log(`Requests: ${total} in ${seconds.toFixed(1)}s (${(total / seconds).toFixed(1)}/s), concurrency ${concurrency}`);
console.log(`Latency ms: p50 ${at(0.5)}, p95 ${at(0.95)}, max ${at(1)}`);
const failed = [...failures.values()].reduce((a, b) => a + b, 0);
console.log(`Failed: ${failed} (${((failed / total) * 100).toFixed(1)}%)`);
for (const [what, count] of failures) console.log(`  ${count} x ${what}`);
process.exit(failed / total > 0.01 ? 1 : 0);
