import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the workspace root to this app. Without it, Next infers the root from
  // the outermost package-lock.json it finds — on this machine that's the
  // user's home folder — and then scans/watches far more files than needed.
  outputFileTracingRoot: path.join(__dirname),
};

export default nextConfig;
