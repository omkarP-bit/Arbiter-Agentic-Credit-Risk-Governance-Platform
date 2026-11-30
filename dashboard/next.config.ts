import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emit a self-contained server bundle so the dashboard can run inside the
  // all-in-one container without node_modules or a package manager.
  output: "standalone",
};

export default nextConfig;
