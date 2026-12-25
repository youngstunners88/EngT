/** @type {import('next').NextConfig} */
const nextConfig = {
  // Lets a second dev server run from the same folder without sharing .next/ (e.g. NEXT_DIST_DIR=.next-adventure).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
