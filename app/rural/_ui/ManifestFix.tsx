"use client";
import { useEffect } from "react";

/** After the page wakes up, make sure every app-details link points at Yi RI's own. */
export function ManifestFix() {
  useEffect(() => {
    document.querySelectorAll('link[rel="manifest"]').forEach((l) => l.setAttribute("href", "/rural/manifest.webmanifest"));
  }, []);
  return null;
}
