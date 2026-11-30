import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bible Study",
    short_name: "Bible Study",
    description: "Interactive Bible studies, live sessions, and personal study notes.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f172a",
    icons: [
      { src: "/icons/bible-study-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/bible-study-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/bible-study-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
