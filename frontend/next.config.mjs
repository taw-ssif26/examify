// Proxying /api keeps the session cookie first-party (no CORS, no third-party cookie blocking).
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

if (process.env.VERCEL) {
  securityHeaders.push({ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" });
}

const apiUrl = process.env.API_URL || "http://localhost:8000";
if (process.env.VERCEL && !process.env.API_URL) {
  throw new Error("API_URL must be set to the Render API origin for Vercel deployments");
}

export default {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl.replace(/\/$/, "")}/api/:path*` }];
  },
};
