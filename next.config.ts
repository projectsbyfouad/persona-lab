import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pg uses Node built-ins that break when bundled into the Next.js server runtime.
  serverExternalPackages: ["pg", "pdfkit"],
};

export default nextConfig;
