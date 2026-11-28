import path from "node:path";
import type { NextConfig } from "next";
import { VIDEO_FRAME_HOSTS } from "./lib/video.ts";

const root = path.join(__dirname, "../..");
const dev = process.env.NODE_ENV !== "production";
// Page policy: only this site's own scripts, styles, images and connections. Next.js needs inline scripts;
// dev also needs eval + websockets for hot reload. /api routes keep their own stricter headers (file downloads).
const policy = (frames: string) => [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self' data:", `connect-src 'self'${dev ? " ws: wss:" : ""}`, "media-src 'self' blob: https:",
  `frame-src ${VIDEO_FRAME_HOSTS.join(" ")}`, "object-src 'none'", "base-uri 'self'", "form-action 'self'", `frame-ancestors ${frames}`,
].join("; ");
const CSP = policy("'self'");
const hsts = dev ? [] : [{ source: "/:path*", headers: [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] }];

const config: NextConfig = {
  transpilePackages: ["@p10/core"],
  devIndicators: false,
  outputFileTracingRoot: root,
  turbopack: { root },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      { source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: CSP }] },
      ...hsts,
    ];
  },
};

export default config;
