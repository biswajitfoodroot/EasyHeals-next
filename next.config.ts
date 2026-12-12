import type { NextConfig } from "next";

const nextConfig: any = {
  // Prevent Next.js from bundling packages with native binaries.
  // @libsql/client ships .node files; bundling them breaks Vercel builds.
  // cross-fetch must stay external too: src/db/resilient-fetch.ts and the database client must share ONE copy,
  // or the client rejects the wrapper's requests ("Only absolute URLs are supported").
  serverExternalPackages: ["@libsql/client", "cross-fetch"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http",  hostname: "**" },
    ],
    dangerouslyAllowSVG: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  async redirects() {
    return [
      // Medical tourism: other spellings of the address
      { source: "/medical-tourism/:path*", destination: "/medicaltourism/:path*", permanent: true },
      { source: "/medicaltourisom/:path*", destination: "/medicaltourism/:path*", permanent: true },
      // browsers and crawlers ask for favicon.ico; the site's icon is a PNG
      { source: "/favicon.ico", destination: "/favicon.png", permanent: true },
      // duplicate hospital record merged into the fuller one (7 December 2026)
      { source: "/hospitals/manipal-hospital-dhakuria-kolkata", destination: "/hospitals/manipal-hospitals-dhakuria-kolkata", permanent: true },
      { source: "/search/treatment", destination: "/treatments", permanent: false },
      { source: "/search/hospital", destination: "/hospitals", permanent: false },
      { source: "/search/doctor", destination: "/hospitals", permanent: false },
      { source: "/search/lab-test", destination: "/treatments", permanent: false },
      { source: "/symptoms", destination: "/treatments", permanent: false },
      { source: "/specialties", destination: "/treatments", permanent: false },
      { source: "/subscription", destination: "/admin", permanent: false },
    ];
  },
};

export default nextConfig;
