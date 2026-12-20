// @vitest-environment jsdom
/**
 * The preparation of equipment firmware: the checks, the hash, and that nothing is ever sent.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compatibility, equipmentInventory, isPrepared, parseManifest, sha256Hex, type EquipmentRow } from "./equipmentFirmwareModel";
import { equipmentFirmwareCatalogues } from "./equipmentFirmwareText";
import type { SolarDeviceView } from "./solarModel";

const hash = "a".repeat(64);
const manifest = { schema: 1, kind: "battery", models: ["pylontech-up2500"], chips: ["newer"], version: "2.0", size: 4, sha256: hash };
const row: EquipmentRow = { id: "n/d/1", kind: "battery", node_id: "n", device: "d", module: 1, model: "pylontech-up2500", version: "1.0", chip: "newer", fresh: true };

describe("equipment firmware preparation", () => {
  it("hashes like any SHA-256, at every length around a block", () => {
    for (const size of [0, 1, 55, 56, 63, 64, 65, 1000]) {
      const data = Uint8Array.from({ length: size }, (_, i) => (i * 31 + 7) % 256);
      expect(sha256Hex(data), String(size)).toBe(createHash("sha256").update(data).digest("hex"));
    }
  });

  it("refuses a whole description for one wrong thing", () => {
    expect(parseManifest(JSON.stringify(manifest))).not.toBeNull();
    for (const bad of [{ ...manifest, extra: 1 }, { ...manifest, schema: 2 }, { ...manifest, models: [] }, { ...manifest, sha256: "A".repeat(64) }, { ...manifest, size: 0 }, { ...manifest, kind: "inverter" }])
      expect(parseManifest(JSON.stringify(bad)), JSON.stringify(bad)).toBeNull();
    expect(parseManifest("{")).toBeNull();
  });

  it("is prepared only when every check passes; unknown never passes", () => {
    const parsed = parseManifest(JSON.stringify(manifest));
    const file = { name: "f.bin", size: 4, sha256: hash };
    expect(isPrepared(compatibility(parsed, file, row))).toBe(true);
    expect(isPrepared(compatibility(null, file, row))).toBe(false);
    expect(compatibility(parsed, file, { ...row, chip: "unknown" }).find(check => check.id === "chip")?.result).toBe("unknown");
    for (const changed of [{ ...row, chip: "older" }, { ...row, version: "2.0" }, { ...row, model: "pylontech-us3000" }, { ...row, fresh: false }])
      expect(isPrepared(compatibility(parsed, file, changed))).toBe(false);
    expect(isPrepared(compatibility(parsed, { ...file, sha256: "b".repeat(64) }, row))).toBe(false);
  });

  it("lists the present modules and the inverters, without serial numbers", () => {
    const devices = [
      { node_id: "s", device: "inv", kind: "inverter", stale: false, received_at: "", reading: { kind: "inverter", firmware: "00072.70", serial: "SECRET" } },
      { node_id: "s", device: "bat", kind: "battery", stale: false, received_at: "", reading: { kind: "battery", stack: [{ n: 1, present: true, soft_version: "1.2", serial: "SECRET" }, { n: 2, present: false }] } },
    ] as unknown as SolarDeviceView[];
    const rows = equipmentInventory(devices);
    expect(rows.map(item => item.id)).toEqual(["s/inv", "s/bat/1"]);
    expect(JSON.stringify(rows)).not.toContain("SECRET");
  });

  it("has no way to send anything: no request of its own and only the solar reading", () => {
    for (const file of ["equipmentFirmwareModel.ts", "EquipmentFirmware.tsx"]) {
      const source = readFileSync(path.join(__dirname, file), "utf8");
      expect(source, file).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|userCall|timedFetch|firmwareUpload|firmwareStart/);
    }
    expect(readFileSync(path.join(__dirname, "EquipmentFirmware.tsx"), "utf8").match(/from "\.\/api[^"]*"/g)).toEqual(['from "./api"']);
  });

  it("says every phrase in eight languages", () => {
    const keys = Object.keys(equipmentFirmwareCatalogues.en);
    for (const code of ["es", "de", "fr", "it", "ja", "zh", "pt"] as const) {
      expect(Object.keys(equipmentFirmwareCatalogues[code] ?? {}), code).toEqual(keys);
      for (const key of keys) expect(equipmentFirmwareCatalogues[code]?.[key], `${code} ${key}`).not.toBe(equipmentFirmwareCatalogues.en[key]);
    }
  });
});
