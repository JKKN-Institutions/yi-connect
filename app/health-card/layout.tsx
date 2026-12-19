import type { Metadata, Viewport } from "next";
import { Anek_Latin } from "next/font/google";
import "./health-card.css";

// One Indian type family (it covers ten Indian scripts), self-hosted: no font request leaves the phone at use.
const anek = Anek_Latin({ subsets: ["latin"], axes: ["wdth"], variable: "--hc-font", display: "swap" });

export const metadata: Metadata = {
  title: { absolute: "Yi Chapter Health Card" },
  description: "File your chapter's activity for the Yi Health Card in a minute.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#000066" };

export default function HealthCardLayout({ children }: { children: React.ReactNode }) {
  return <div className={`hc-root ${anek.variable}`}>{children}</div>;
}
