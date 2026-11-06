import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig & { serverActions?: { bodySizeLimit?: string } } = {
  output: 'standalone',
  turbopack: {
    root: path.join(__dirname),
  },
  serverExternalPackages: ["pdfkit"],
  serverActions: {
    bodySizeLimit: "20mb",
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "20mb",
    },
  },
};

export default nextConfig;
