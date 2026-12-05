import type { MetadataRoute } from "next";

/**
 * Web app manifest for home-screen bookmarks and installed desktop/Android shells.
 *
 * Why: Android and desktop "Add to Home Screen" / PWA install UIs read manifest icons,
 * not only <link rel="icon"> tags.
 * How: Next.js serves this file at /manifest.webmanifest from the App Router convention.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Persona Lab",
    short_name: "Persona Lab",
    description: "Synthetic user research with AI personas",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#963d1b",
    icons: [
      {
        src: "/icons/favicon-48x48.png",
        sizes: "48x48",
        type: "image/png",
      },
      {
        src: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
