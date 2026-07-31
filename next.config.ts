import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  // Include @sparticuz/chromium binaries in the Vercel deployment bundle.
  // Without this, the .br brotli files are excluded by tree-shaking and
  // PDF generation fails silently in production.
  outputFileTracingIncludes: {
    "/api/generate-pdf": ["./node_modules/@sparticuz/chromium/bin/**"],
  },
};

export default nextConfig;
