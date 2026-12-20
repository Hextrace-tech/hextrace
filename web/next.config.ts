import type { NextConfig } from "next";

// Where the HEXTRACE engine (indexer + API) runs. On this computer: npm run serve in apps/hextrace/engine.
const ENGINE = process.env.HEXTRACE_API ?? "http://127.0.0.1:4700";

const nextConfig: NextConfig = {
  // Dev only: lets a phone on the same Wi-Fi load the dev scripts (Next 16 blocks other hostnames by default).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  // The browser talks to the engine through the web app, so phones on the same Wi-Fi work and the engine
  // itself only listens on localhost.
  async rewrites() {
    return [{ source: "/hx/:path*", destination: `${ENGINE}/api/:path*` }];
  },
};

export default nextConfig;
