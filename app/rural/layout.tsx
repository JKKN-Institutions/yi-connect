import type { Metadata, Viewport } from "next";
import "./rural.css";
import { ManifestFix } from "./_ui/ManifestFix";

export const metadata: Metadata = {
  title: { absolute: "Yi Rural Initiatives · Entrepreneur tracker" },
  description: "Every rural entrepreneur Yi chapters support, from sign-up to growth.",
  robots: { index: false, follow: false },
  manifest: "/rural/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Yi RI", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#000066" };

const SWAP = `(function(){document.querySelectorAll('link[rel="manifest"]').forEach(function(l){l.setAttribute('href','/rural/manifest.webmanifest');});var m=document.querySelector('meta[name="apple-mobile-web-app-title"]');if(m)m.setAttribute('content','Yi RI');})();`;

export default function RuralLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ri-root">
      {/* The site-wide app/manifest.ts link is also on the page; point every link at this area's own app details (changing, not removing, nodes React owns). */}
      <script dangerouslySetInnerHTML={{ __html: SWAP }} />
      <ManifestFix />
      {children}
    </div>
  );
}
