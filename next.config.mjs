/** @type {import('next').NextConfig} */
const ITCH = process.env.ITCH === "1"

const nextConfig = {
  // Lets a second dev server run from the same folder without sharing .next/ (e.g. NEXT_DIST_DIR=.next-adventure).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // No typescript.ignoreBuildErrors: a type error fails the build (npm run typecheck runs the same check faster).
  images: {
    unoptimized: true,
  },
  // The itch.io build (`npm run build:itch`, scripts/build-itch.mjs): a static export with no server routes. Only when
  // ITCH=1 — the normal dev and server builds are unchanged.
  ...(ITCH ? { output: "export", trailingSlash: true } : {}),
}

export default nextConfig
