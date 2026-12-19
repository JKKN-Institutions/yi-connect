import type { Metadata, Viewport } from "next";
import "./health-card.css";

export const metadata: Metadata = {
  title: { absolute: "Yi Chapter Health Card" },
  description: "File your chapter's activity for the Yi Health Card in a minute.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#000066" };

export default function HealthCardLayout({ children }: { children: React.ReactNode }) {
  return <div className="hc-root">{children}</div>;
}
