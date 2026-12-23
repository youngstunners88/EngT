import type { MetadataRoute } from "next"

/** Web app manifest: lets phones add EngT to the home screen with its own icon. Icons live in public/icons/. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EngT — Letter Tetris",
    short_name: "EngT",
    description: "Learn English words by spelling them with falling letter blocks.",
    start_url: "/",
    display: "standalone",
    background_color: "#0f172a",
    theme_color: "#0f172a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
