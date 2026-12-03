import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Foodo",
    short_name: "Foodo",
    description: "Order directly from your favourite restaurants",
    start_url: "/",
    display: "standalone",
    background_color: "#F8F3E8",
    theme_color: "#0D5C45",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
