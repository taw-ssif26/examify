// Proxying /api keeps the session cookie first-party (no CORS, no third-party cookie blocking).
export default { async rewrites() {
  return [{ source: "/api/:path*", destination: `${process.env.API_URL || "http://localhost:8000"}/api/:path*` }];
} };
