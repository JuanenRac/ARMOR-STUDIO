/**
 * Updating the machine from one signed file, without GitHub (an administrator): the file is uploaded, the maintenance helper checks it and says what it would change, and only then is it
 * installed. See ARMOR-SERVER src/routes/update_bundle.ts.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { askElevation, endpoint, localSession, refusal, timedFetch, userCall } from "./transport";

export type UpdateBundleRow = { component: string; installed: string; version: string; action: "update" | "downgrade" | "current" | "not_installed"; changes: string[] };
/** An Android app the file brings; a maintenance helper without them sends no list. */
export type UpdateBundleApp = { app: "phone" | "watch"; installed: string; version: string; version_code: number; action: "update" | "current" | "older" };
export type UpdateBundlePlan = { plan_id: string; name: string; components: UpdateBundleRow[]; apps?: UpdateBundleApp[]; downgrade: boolean; installable: boolean; created: number; expires: number };
export type UpdateBundleRunState = "installing" | "checking" | "restarting_helper" | "done" | "rolled_back" | "rollback_failed";
export type UpdateBundleReport = { name: string; state: UpdateBundleRunState; error: string; detail: string; finished?: number; components: Array<{ component: string; from: string; to: string; state: string }>; apps?: Array<{ app: "phone" | "watch"; version: string; state: "waiting" | "installed" | "rolled_back" | "failed" }> };
export type UpdateBundleState = { enabled: boolean; reason: string; max_bytes: number; busy: boolean; plan: UpdateBundlePlan | null; report: UpdateBundleReport | null; job: Record<string, unknown> | null };

export const readUpdateBundle = (origin: string) => userCall<UpdateBundleState>(origin, "GET", "/api/v1/admin/update-bundle");
/** A file of some hundreds of megabytes over the network of a house takes minutes: the usual limit of a call does not serve. */
export const UPLOAD_TIMEOUT_MS = 15 * 60_000;
export async function uploadUpdateBundle(origin: string, file: Blob, retried = false): Promise<UpdateBundlePlan> {
  const response = await timedFetch(endpoint(origin, "/api/v1/admin/update-bundle/upload"), {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/octet-stream" }, ...localSession, body: file, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (response.ok) return await response.json() as UpdateBundlePlan;
  const why = await refusal(response);
  if (why.code === "elevation_required" && !retried && await askElevation(origin)) return uploadUpdateBundle(origin, file, true);
  throw why;
}
export const installUpdateBundle = (origin: string, order: { plan_id: string; password?: string }, headers?: Record<string, string>) =>
  userCall<{ id: string }>(origin, "POST", "/api/v1/admin/update-bundle/install", { ...order, confirm: true }, false, headers);
