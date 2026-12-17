import type { Metadata, Viewport } from "next";
import "./rural.css";

export const metadata: Metadata = {
  title: { absolute: "Yi Rural Initiatives · Entrepreneur tracker" },
  description: "Every rural entrepreneur Yi chapters support, from sign-up to growth.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#000066" };

export default function RuralLayout({ children }: { children: React.ReactNode }) {
  return <div className="ri-root">{children}</div>;
}
