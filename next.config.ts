import type { NextConfig } from "next";

const securityHeaders = [
  // Nobody may frame the app: a hidden frame could trick someone into approving.
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Emailed links carry one-time codes, so no address is passed to other sites.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
};

export default nextConfig;
