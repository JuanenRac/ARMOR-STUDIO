/**
 * Preparing a firmware update of a battery or an inverter, without sending anything: what is installed, what a chosen file is, and whether the description that comes
 * with it fits the equipment. There is no function here, and none in the console, that sends a file to the server or to a device.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { SolarDeviceView, SolarKind } from "./solarModel";

export const MAX_FIRMWARE_BYTES = 32 * 1024 * 1024;
export const MAX_MANIFEST_BYTES = 64 * 1024;

export type FirmwareManifest = { schema: 1; kind: SolarKind; models: string[]; chips?: string[]; version: string; size: number; sha256: string };

const words = (value: unknown, most: number): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.length <= most && value.every(item => typeof item === "string" && item.length > 0 && item.length <= 80);

/** The description that comes with a firmware file, or null: an unknown key or a wrong type refuses all of it (nothing is guessed). */
export function parseManifest(text: string): FirmwareManifest | null {
  if (text.length > MAX_MANIFEST_BYTES) return null;
  let value: unknown;
  try { value = JSON.parse(text); } catch { return null; }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (Object.keys(data).some(key => !["schema", "kind", "models", "chips", "version", "size", "sha256"].includes(key))) return null;
  if (data.schema !== 1 || (data.kind !== "battery" && data.kind !== "inverter") || !words(data.models, 64)) return null;
  if (data.chips !== undefined && (data.kind !== "battery" || !words(data.chips, 8))) return null;
  if (typeof data.version !== "string" || !data.version.trim() || data.version.length > 80) return null;
  if (!Number.isInteger(data.size) || (data.size as number) < 1 || (data.size as number) > MAX_FIRMWARE_BYTES) return null;
  if (typeof data.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(data.sha256)) return null;
  return data as unknown as FirmwareManifest;
}

/** One thing that has firmware: an inverter, or one module of a battery stack. No serial number is carried. */
export type EquipmentRow = { id: string; kind: SolarKind; node_id: string; device: string; module?: number; model?: string; version?: string; board?: string; chip?: string; fresh: boolean };

export function equipmentInventory(devices: readonly SolarDeviceView[]): EquipmentRow[] {
  const rows: EquipmentRow[] = [];
  for (const view of devices) {
    const fresh = !view.stale && !view.example;
    const base = { node_id: view.node_id, device: view.device, fresh };
    const declared = view.registered?.model;
    if (view.reading.kind === "inverter") {
      rows.push({ ...base, id: `${view.node_id}/${view.device}`, kind: "inverter", model: declared, version: view.reading.firmware });
      continue;
    }
    for (const module of view.reading.stack ?? []) {
      if (!module.present) continue;
      rows.push({ ...base, id: `${view.node_id}/${view.device}/${module.n}`, kind: "battery", module: module.n, model: module.model ?? declared,
        version: module.main_soft_version ?? module.soft_version, board: module.board_version, chip: module.chip, fresh: fresh && !module.absent });
    }
  }
  return rows;
}

export type CheckId = "size" | "hash" | "kind" | "model" | "chip" | "version" | "fresh";
export type CheckResult = "pass" | "fail" | "unknown";
export type Check = { id: CheckId; result: CheckResult };
export type ChosenFile = { name: string; size: number; sha256: string };

const plain = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** What can be said about this file for this equipment. "unknown" never counts as a pass. */
export function compatibility(manifest: FirmwareManifest | null, file: ChosenFile, row: EquipmentRow): Check[] {
  const said = (known: boolean, good: boolean): CheckResult => (known ? (good ? "pass" : "fail") : "unknown");
  const checks: Check[] = [
    { id: "size", result: said(manifest !== null, manifest?.size === file.size) },
    { id: "hash", result: said(manifest !== null, manifest?.sha256 === file.sha256) },
    { id: "kind", result: said(manifest !== null, manifest?.kind === row.kind) },
    { id: "model", result: said(manifest !== null && Boolean(row.model), Boolean(manifest?.models.some(model => plain(model) === plain(row.model ?? "")))) },
  ];
  if (manifest?.chips) checks.push({ id: "chip", result: said(Boolean(row.chip) && row.chip !== "unknown", manifest.chips.includes(row.chip ?? "")) });
  checks.push({ id: "version", result: said(manifest !== null && Boolean(row.version), manifest?.version !== row.version) });
  checks.push({ id: "fresh", result: row.fresh ? "pass" : "fail" });
  return checks;
}

/** Every check passes. It still cannot be sent: there is no way to. */
export const isPrepared = (checks: readonly Check[]): boolean => checks.length > 0 && checks.every(check => check.result === "pass");

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** SHA-256 in hex. Written here because a page served over plain HTTP has no crypto.subtle. */
export function sha256Hex(data: Uint8Array): string {
  const total = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(total);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(total - 8, Math.floor(data.length / 0x20000000));
  view.setUint32(total - 4, (data.length << 3) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < total; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = w[i - 16]! + s0 + w[i - 7]! + s1;
    }
    let [a, b, c, d, e, f, g, j] = [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!];
    for (let i = 0; i < 64; i++) {
      const t1 = (j + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      j = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, j].forEach((value, i) => { h[i] = h[i]! + value; });
  }
  return Array.from(h, value => value.toString(16).padStart(8, "0")).join("");
}
