import "server-only";
import { randomUUID } from "node:crypto";
import { riDb } from "./db";

const BUCKET = "ri-media";
const OK = ["image/jpeg", "image/png", "image/webp", "image/heic"];

/** Store one photo in the private bucket. Returns its path, or null if nothing usable was sent. */
export async function savePhoto(file: FormDataEntryValue | null, folder: string): Promise<string | null> {
  if (!file || typeof file === "string" || file.size === 0) return null;
  if (!OK.includes(file.type)) throw new Error("Photo must be JPG, PNG, WEBP or HEIC");
  if (file.size > 5 * 1024 * 1024) throw new Error("Photo is over 5 MB");
  const ext = file.type.split("/")[1].replace("jpeg", "jpg");
  const path = `${folder}/${randomUUID()}.${ext}`;
  const { error } = await riDb().storage.from(BUCKET).upload(path, file, { contentType: file.type });
  if (error) throw new Error("Photo upload failed");
  return path;
}

/** Short-lived links (1 hour) for photos the viewer is already allowed to see. */
export async function signedUrls(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const list = [...new Set(paths.filter((p): p is string => !!p))];
  if (!list.length) return {};
  const { data } = await riDb().storage.from(BUCKET).createSignedUrls(list, 3600);
  const out: Record<string, string> = {};
  for (const r of data ?? []) if (r.path && r.signedUrl) out[r.path] = r.signedUrl;
  return out;
}
