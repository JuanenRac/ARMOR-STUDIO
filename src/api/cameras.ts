// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { endpoint, localSession, refusal, timedFetch, userCall } from "./transport";
export type DiscoveredCamera = { host: string; ports: number[] };
export type CameraParams = { wifiSsid?: string; ip?: string; encoder?: string; bitrateKbps?: number; resolution?: string };
/** What a camera is beyond how to reach it (all optional; a camera saved before has none). "split" is one stream with two lenses, one above the other; cameras of one body share `group`. */
export type CameraTraits = { layout?: "single" | "split"; group?: string; lensName?: string; preset?: string; ptz?: boolean; zoom?: boolean; webUrl?: string; params?: CameraParams };
export type CameraConnection = CameraTraits & { id: string; name: string; host: string; snapshotUrl: string; rtspPath: string; previewPath?: string; username: string; password: string; onvifPort: number; rtspPort: number };
export type PublicCameraConnection = Omit<CameraConnection, "password"> & { hasCredentials: boolean; liveVideoAvailable: boolean };
export type CameraView = Omit<PublicCameraConnection, "username">;
export type MediaItem = { id: string; cameraId: string; kind: "snapshot" | "recording"; file: string; createdAt: string; bytes: number; protected?: boolean };
export async function discoverCameras(origin: string): Promise<DiscoveredCamera[]> {
  const response = await timedFetch(`${origin.replace(/\/$/, "")}/api/v1/cameras/discover`, {
    method: "POST", headers: { Accept: "application/json" }, ...localSession,
  });
  if (!response.ok) throw new Error(`Camera discovery returned ${response.status}`);
  const body = await response.json() as { cameras?: DiscoveredCamera[] };
  return Array.isArray(body.cameras) ? body.cameras : [];
}
export async function listConfiguredCameras(origin: string): Promise<PublicCameraConnection[]> {
  const response = await timedFetch(origin.replace(/\/$/, "") + "/api/v1/cameras", { headers: { Accept: "application/json" }, ...localSession });
  if (!response.ok) throw new Error("Camera list returned " + response.status);
  const body = await response.json() as { cameras?: PublicCameraConnection[] };
  return Array.isArray(body.cameras) ? body.cameras : [];
}
export async function listCameraViews(origin: string): Promise<CameraView[]> {
  const response = await timedFetch(origin.replace(/\/$/, "") + "/api/v1/camera-views", { headers: { Accept: "application/json" }, ...localSession });
  if (!response.ok) throw new Error("Camera view list returned " + response.status);
  const body = await response.json() as { cameras?: CameraView[] };
  return Array.isArray(body.cameras) ? body.cameras : [];
}
export async function configureCamera(origin: string, camera: CameraConnection): Promise<PublicCameraConnection> {
  const response = await timedFetch(origin.replace(/\/$/, "") + "/api/v1/cameras/configure", {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, ...localSession, body: JSON.stringify(camera),
  });
  if (!response.ok) throw await refusal(response);
  return response.json() as Promise<PublicCameraConnection>;
}
export async function deleteCamera(origin: string, id: string): Promise<void> {
  const response = await timedFetch(endpoint(origin, "/api/v1/cameras/" + encodeURIComponent(id)), { method: "DELETE", ...localSession });
  if (!response.ok) throw await refusal(response);
}
export async function discoverCameraStreams(origin: string, id: string): Promise<{ paths: string[]; camera: PublicCameraConnection }> {
  const response = await timedFetch(origin.replace(/\/$/, "") + "/api/v1/cameras/" + encodeURIComponent(id) + "/discover-rtsp", {
    method: "POST", headers: { Accept: "application/json" }, ...localSession, signal: AbortSignal.timeout(150_000),   // trying the paths of a camera on Wi-Fi can take a minute
  });
  if (!response.ok) throw await refusal(response);
  return response.json() as Promise<{ paths: string[]; camera: PublicCameraConnection }>;
}
/** A path the server may hand out for a camera stream: under the cameras route, with no way back up the tree ("..", also encoded) and no second slash that would make it another host. */
export function isCameraPath(path: unknown): path is string {
  if (typeof path !== "string" || !path.startsWith("/api/v1/cameras/") || path.includes("//") || path.includes("\\")) return false;
  let decoded: string;
  try { decoded = decodeURIComponent(path); } catch { return false; }
  return !decoded.split(/[/?#]/).some(part => part === ".." || part === ".") && !decoded.includes("//");
}
export async function createCameraStreamUrl(origin: string, id: string): Promise<string> {
  const response = await timedFetch(endpoint(origin, `/api/v1/cameras/${encodeURIComponent(id)}/stream-ticket`), {
    method: "POST", headers: { Accept: "application/json" }, ...localSession,
  });
  if (!response.ok) throw new Error(`Camera stream ticket returned ${response.status}`);
  const body = await response.json() as { path?: string };
  if (!isCameraPath(body.path)) throw new Error("Camera stream ticket response is invalid");
  return endpoint(origin, body.path);
}
/** The still picture of a camera that has a snapshot address but no live video: the server fetches it with the camera's login (the address Studio stores carries none) and hands out a short-lived ticket for it. */
export async function createCameraPreviewUrl(origin: string, id: string): Promise<string> {
  const response = await timedFetch(endpoint(origin, `/api/v1/cameras/${encodeURIComponent(id)}/preview-ticket`), {
    method: "POST", headers: { Accept: "application/json" }, ...localSession,
  });
  if (!response.ok) throw new Error(`Camera picture ticket returned ${response.status}`);
  const body = await response.json() as { path?: string };
  if (!isCameraPath(body.path)) throw new Error("Camera picture ticket response is invalid");
  return endpoint(origin, body.path);
}
export async function sendPtz(origin: string, id: string, command: string): Promise<void> {
  const response = await timedFetch(origin.replace(/\/$/, "") + "/api/v1/cameras/" + encodeURIComponent(id) + "/ptz", {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, ...localSession, body: JSON.stringify({ command }),
  });
  if (!response.ok) {
    // The server explains why in plain words (login refused, no PTZ hardware, camera silent): show that.
    const body = await response.clone().json().catch(() => ({})) as { error?: string };
    if (body.error) throw new Error(body.error);
    throw await refusal(response);   // no words from the server: the screen tells the kind of answer in the language of the person
  }
}
export async function captureSnapshot(origin: string, id: string): Promise<MediaItem> {
  const response = await timedFetch(endpoint(origin, "/api/v1/cameras/" + encodeURIComponent(id) + "/snapshot"), { method: "POST", headers: { Accept: "application/json" }, ...localSession });
  if (!response.ok) throw new Error("Snapshot returned " + response.status);
  return (await response.json() as { item: MediaItem }).item;
}
export async function startCameraRecording(origin: string, id: string): Promise<void> {
  const response = await timedFetch(endpoint(origin, "/api/v1/cameras/" + encodeURIComponent(id) + "/recordings/start"), { method: "POST", headers: { Accept: "application/json" }, ...localSession });
  if (!response.ok) throw new Error("Recording start returned " + response.status);
}
export async function stopCameraRecording(origin: string, id: string): Promise<MediaItem> {
  const response = await timedFetch(endpoint(origin, "/api/v1/cameras/" + encodeURIComponent(id) + "/recordings/stop"), { method: "POST", headers: { Accept: "application/json" }, ...localSession });
  if (!response.ok) throw new Error("Recording stop returned " + response.status);
  return (await response.json() as { item: MediaItem }).item;
}
export async function listMedia(origin: string): Promise<{ items: MediaItem[]; activeCameraIds: string[] }> {
  const response = await timedFetch(endpoint(origin, "/api/v1/media"), { headers: { Accept: "application/json" }, ...localSession });
  if (!response.ok) throw new Error("Media list returned " + response.status);
  const body = await response.json() as { items?: MediaItem[]; activeCameraIds?: string[] };
  return { items: Array.isArray(body.items) ? body.items : [], activeCameraIds: Array.isArray(body.activeCameraIds) ? body.activeCameraIds : [] };
}
export async function deleteMedia(origin: string, item: MediaItem): Promise<void> {
  const kind = item.kind === "snapshot" ? "snapshots" : "recordings";
  const response = await timedFetch(endpoint(origin, `/api/v1/media/${encodeURIComponent(item.cameraId)}/${kind}/${encodeURIComponent(item.file)}`), { method: "DELETE", ...localSession });
  if (!response.ok) throw new Error("Media delete returned " + response.status);
}
/** Keeps a piece of evidence out of the automatic pruning (30 days or 20 GB), or lets it go back in. */
export async function setMediaProtected(origin: string, item: MediaItem, protect: boolean): Promise<void> {
  const kind = item.kind === "snapshot" ? "snapshots" : "recordings";
  const response = await timedFetch(endpoint(origin, `/api/v1/media/${encodeURIComponent(item.cameraId)}/${kind}/${encodeURIComponent(item.file)}/protected`), { method: "PUT", headers: { Accept: "application/json", "Content-Type": "application/json" }, ...localSession, body: JSON.stringify({ protected: protect }) });
  if (!response.ok) throw new Error("Media protection returned " + response.status);
}
/** The signed proof of custody of one piece of evidence (its digest now and the audit lines about it), as the text of a JSON file to hand over with it. */
export async function readMediaProof(origin: string, item: MediaItem): Promise<string> {
  const kind = item.kind === "snapshot" ? "snapshots" : "recordings";
  const response = await timedFetch(endpoint(origin, `/api/v1/media/${encodeURIComponent(item.cameraId)}/${kind}/${encodeURIComponent(item.file)}/proof`), { headers: { Accept: "application/json" }, credentials: "include" });
  if (!response.ok) throw new Error("Media proof returned " + response.status);
  return JSON.stringify(await response.json(), null, 2);
}
export async function deleteAllMedia(origin: string, kind: "snapshot" | "recording" | "all"): Promise<number> {
  const response = await timedFetch(endpoint(origin, "/api/v1/media"), { method: "DELETE", headers: { Accept: "application/json", "Content-Type": "application/json" }, ...localSession, body: JSON.stringify({ kind }) });
  if (!response.ok) throw new Error("Media delete returned " + response.status);
  return (await response.json() as { deleted: number }).deleted;
}
export function mediaUrl(origin: string, item: MediaItem): string {
  const kind = item.kind === "snapshot" ? "snapshots" : "recordings";
  return endpoint(origin, `/api/v1/media/${encodeURIComponent(item.cameraId)}/${kind}/${encodeURIComponent(item.file)}`);
}
/** What the server takes by itself when a camera sees something while the perimeter is armed. */
export type CaptureSettings = { enabled: boolean; photo: boolean; photo_count: number; photo_interval_s: number; video: boolean; video_seconds: number; cooldown_s: number };
export type CaptureRecord = { camera_id: string; at: string; photos: number; video: boolean };
/** A part of a camera's picture that the observation service does not look at: a rectangle in fractions of the picture, from the top left. */
export type IgnoreZone = { x: number; y: number; w: number; h: number };
export const readIgnoreZones = (origin: string, id: string) => userCall<{ camera_id: string; zones: IgnoreZone[] }>(origin, "GET", `/api/v1/cameras/${encodeURIComponent(id)}/ignore-zones`);
export type CountLine = { id: string; a: number[]; b: number[]; labels?: string[] };
export const readCountLines = (origin: string, id: string) => userCall<{ camera_id: string; lines: CountLine[] }>(origin, "GET", `/api/v1/cameras/${encodeURIComponent(id)}/count-lines`);
export const saveCountLines = (origin: string, id: string, lines: CountLine[]) => userCall<{ camera_id: string; lines: CountLine[] }>(origin, "PUT", `/api/v1/cameras/${encodeURIComponent(id)}/count-lines`, { lines });
/** A polygon where an object counts, and what each arming mode does with the zones of a camera. */
export type DetectionSensitivity = "low" | "normal" | "high";
export type DetectionZone = { id: string; name: string; points: Array<[number, number]>; kind: "alert" | "detection"; labels: string[]; min_frames: number; min_seconds: number };
export type DetectionProfile = { watch: string[]; sensitivity: DetectionSensitivity; notify: boolean };
export type DetectionZonesBody = { zones: DetectionZone[]; profiles: Partial<Record<"away" | "home" | "night" | "disarmed", DetectionProfile>> };
export const readDetectionZones = (origin: string, id: string) => userCall<DetectionZonesBody & { camera_id: string }>(origin, "GET", `/api/v1/cameras/${encodeURIComponent(id)}/detection-zones`);
export const saveDetectionZones = (origin: string, id: string, body: DetectionZonesBody) => userCall<DetectionZonesBody & { camera_id: string }>(origin, "PUT", `/api/v1/cameras/${encodeURIComponent(id)}/detection-zones`, body);
export const saveIgnoreZones = (origin: string, id: string, zones: IgnoreZone[]) => userCall<{ camera_id: string; zones: IgnoreZone[] }>(origin, "PUT", `/api/v1/cameras/${encodeURIComponent(id)}/ignore-zones`, { zones });
export const readCaptureSettings = (origin: string) => userCall<{ settings: CaptureSettings; recent: CaptureRecord[] }>(origin, "GET", "/api/v1/capture-settings");
export const saveCaptureSettings = (origin: string, settings: CaptureSettings) => userCall<{ settings: CaptureSettings }>(origin, "PUT", "/api/v1/capture-settings", settings);
/** How many times each counting line has been crossed in each direction (numbers only, camera -> line -> counts; an administrator or an operator, and only while the activity report is on). */
export type LineCounts = Record<string, Record<string, { to_left: number; to_right: number }>>;
export const readLineCounts = (origin: string) => userCall<{ cameras: LineCounts }>(origin, "GET", "/api/v1/vision/counts");
