import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Ensure server routes run with adequate timeouts for live fetching
  serverExternalPackages: [],
};

export default nextConfig;
