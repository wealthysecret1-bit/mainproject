import type { NextConfig } from "next";

// The browser only ever talks to this origin; /api/* is proxied to the API server.
// API_URL is server-side config, never shipped to the browser.
const apiUrl = process.env.API_URL ?? "http://127.0.0.1:3001";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }];
  },
};

export default config;
