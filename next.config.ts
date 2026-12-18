import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 与 sharp 为原生模块，必须排除在打包之外
  serverExternalPackages: ["better-sqlite3", "sharp"],
};

export default nextConfig;
