/** @type {import('next').NextConfig} */
const nextConfig = {
  // Type errors fail the build (npm run typecheck is the fast way to see them).
  images: {
    unoptimized: true,
  },
}

export default nextConfig
