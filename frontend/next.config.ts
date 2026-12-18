import type { NextConfig } from "next";

const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const enforceCsp = process.env.CSP_ENFORCE === "true" || process.env.CSP_ENFORCE === "1";

/**
 * Report-only by default (#8). Set CSP_ENFORCE=true on staging first, then
 * production after smoke with zero console CSP errors.
 *
 * Phase 2a: keep 'unsafe-inline' for Next scripts; omit 'unsafe-eval' in
 * production builds (kept in development). Phase 2b (January): nonces to drop
 * 'unsafe-inline'.
 *
 * Blocks public CDNs (unpkg/jsdelivr/cdnjs) for scripts/workers — self-hosted
 * PDF worker + same-origin only.
 */
function buildCsp(): string {
  const allowUnsafeEval = process.env.NODE_ENV !== "production";
  const scriptSrc = allowUnsafeEval
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'";

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    "object-src 'none'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${apiUrl}`,
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
  ];
  return directives.join("; ");
}

const cspHeaderName = enforceCsp
  ? "Content-Security-Policy"
  : "Content-Security-Policy-Report-Only";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    agentUpgrade: "security",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: cspHeaderName, value: buildCsp() },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
