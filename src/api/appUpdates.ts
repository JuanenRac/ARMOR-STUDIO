/**
 * The Android apps this machine offers to the phones and watches of the house, without GitHub: what is held, uploading an APK (an administrator) and removing one.
 * See ARMOR-SERVER src/routes/app_updates.ts.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { askElevation, endpoint, localSession, refusal, timedFetch, userCall } from "./transport";

export type AppKind = "phone" | "watch";
export type AppRelease = { app: AppKind; package_name: string; version_name: string; version_code: number; size: number; sha256: string; cert_sha256: string[]; source: "upload" | "bundle"; added_at: number };
export type AppReleases = { enabled: boolean; max_bytes: number; apps: AppRelease[] };

export const readAppReleases = (origin: string) => userCall<AppReleases>(origin, "GET", "/api/v1/apps");
export const removeAppRelease = (origin: string, app: AppKind) => userCall<AppReleases>(origin, "DELETE", `/api/v1/admin/apps/${app}`);

/** An APK over the network of a house takes a while: the usual limit of a call does not serve. */
const UPLOAD_TIMEOUT_MS = 10 * 60_000;
export async function uploadAppRelease(origin: string, file: Blob, sha256 = "", retried = false): Promise<AppRelease> {
  const response = await timedFetch(endpoint(origin, "/api/v1/admin/apps/upload"), {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/octet-stream", ...(sha256 ? { "X-Armor-Sha256": sha256 } : {}) }, ...localSession, body: file,
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (response.ok) return await response.json() as AppRelease;
  const why = await refusal(response);
  if (why.code === "elevation_required" && !retried && await askElevation(origin)) return uploadAppRelease(origin, file, sha256, true);
  throw why;
}
