import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Prisma must stay external so its query engine binary is loaded from
  // node_modules instead of being bundled — required for reliable offline runs.
  serverExternalPackages: ["@prisma/client"],
  // Fully prefetched live views (stock, balances) can change on another
  // device. Keep the in-memory navigation window short on a shared shop LAN.
  experimental: { staleTimes: { static: 20 } },
  // Separate build outputs: `next build`/`next start` use .next-prod while
  // `next dev` uses .next-dev. Sharing one folder let a production build leave
  // stale chunks behind that made every dev page load unstyled and dead
  // (hydration 404s) until the folder was deleted by hand.
  // Browser verification can also select a private output directory so another
  // production build cannot replace scripts underneath an active test server.
  distDir: process.env.KIRANA_NEXT_DIST_DIR ?? (process.env.NODE_ENV === "production" ? ".next-prod" : ".next-dev"),
  // A single-shop LAN app doesn't advertise its framework, and the PIN-gated
  // screens must not be framable (clickjacking against an unlocked session).
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
