// Home-screen app for the RI tracker: its own name and start page, limited to /rural.
export const dynamic = "force-static";

export function GET() {
  return Response.json(
    {
      id: "/rural",
      name: "Yi Rural Initiatives",
      short_name: "Yi RI",
      description: "Every rural entrepreneur Yi chapters support, from sign-up to growth.",
      start_url: "/rural",
      scope: "/rural",
      display: "standalone",
      orientation: "portrait",
      background_color: "#faf8f4",
      theme_color: "#000066",
      lang: "en-IN",
      categories: ["business", "productivity"],
      icons: [
        { src: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/icon-192x192-maskable.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
        { src: "/icons/icon-512x512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
      shortcuts: [
        { name: "Sign up entrepreneur", short_name: "Sign up", url: "/rural/new" },
        { name: "My chapter", short_name: "Chapter", url: "/rural/chapter" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } }
  );
}
