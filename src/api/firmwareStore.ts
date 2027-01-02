/**
 * The store of firmware packages of the server (ARMOR-SERVER src/routes/firmware_store.ts): the signed images it keeps for the nodes, the solar screen and its radio chip, uploading one,
 * archiving and restoring a version and reading the folder of the machine. Administrators only.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { ApiError, askElevation, endpoint, headerName, localSession, refusal, timedFetch, userCall } from "./transport";

export type StoreType = "radar" | "solar" | "electrical" | "alarm" | "hmi" | "solar-hmi" | "c6";
export const STORE_TYPES: readonly StoreType[] = ["radar", "solar", "electrical", "alarm", "hmi", "solar-hmi", "c6"];
export type StoreEntry = { id: string; type: StoreType; board: string; project: string; version: string; sha256: string; size: number; signature: string; signed: true; uploaded_at: string; uploaded_by: string; source: "upload" | "folder"; archived_at?: string };
export type StoreAttempt = { at: string; ok: boolean; version_before?: string; version_after?: string; to_version?: string; error?: string };
export type StoreState = { enabled: boolean; keep?: number; held?: StoreEntry[]; archived?: StoreEntry[]; attempts?: Record<string, StoreAttempt> };
export type StoreAdded = { entry: StoreEntry; added: boolean; archived: string[] };
export type StoreScanResult = { file: string; result: "added" | "already_held" | "rejected" | "unchanged"; id?: string; error?: string };

export const readFirmwareStore = (origin: string) => userCall<StoreState>(origin, "GET", "/api/v1/admin/firmware/store");
export const archiveStorePackage = (origin: string, id: string) => userCall<{ entry: StoreEntry; archived: string[] }>(origin, "POST", `/api/v1/admin/firmware/store/${encodeURIComponent(id)}/archive`);
export const restoreStorePackage = (origin: string, id: string) => userCall<{ entry: StoreEntry; archived: string[] }>(origin, "POST", `/api/v1/admin/firmware/store/${encodeURIComponent(id)}/restore`);
export const scanStoreFolder = (origin: string) => userCall<{ results: StoreScanResult[] }>(origin, "POST", "/api/v1/admin/firmware/store/scan");

/** Hands the server an image and the signature of its release (the text of the .sig2 file); the server checks both before it keeps anything. */
export async function uploadStorePackage(origin: string, file: File, signature: File | null, retried = false): Promise<StoreAdded> {
  const signed = signature ? (await signature.text()).trim() : "";
  const response = await timedFetch(endpoint(origin, "/api/v1/admin/firmware/store/uploads"), {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/octet-stream", "X-Firmware-Name": headerName(file.name), ...(signed ? { "X-Firmware-Signature": signed } : {}) }, ...localSession, body: file,
    signal: AbortSignal.timeout(5 * 60_000),
  });
  if (response.ok) return await response.json() as StoreAdded;
  const why = await refusal(response);
  if (why.code === "elevation_required" && !retried && await askElevation(origin)) return uploadStorePackage(origin, file, signature, true);
  throw why instanceof ApiError ? why : new ApiError(response.status, "generic");
}
