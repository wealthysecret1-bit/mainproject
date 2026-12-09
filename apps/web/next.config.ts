import type { NextConfig } from "next";

// The API runs in-process via app/api/[...path]/route.ts; DATABASE_URL and secrets stay server-side.
const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  images: { formats: ["image/avif", "image/webp"] },
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@ws/api", "@ws/db", "@ws/domain"],
  // PGlite loads WASM from its own package folder: keep it out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Workspace packages use NodeNext ".js" specifiers for ".ts" files; Turbopack cannot map them, so builds use webpack.
  webpack(cfg) {
    cfg.resolve.extensionAlias = { ".js": [".ts", ".js"] };
    return cfg;
  },
};

export default config;
