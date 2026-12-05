/**
 * What an inverter reading says about its AC side, its panel fields and where the house is fed from. Derived here from the reading, never sent by the node; shown only, nothing is written to an inverter.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D). GPL-3.0-or-later.
 */
import type { SolarInverterReading, SolarMode, SolarReportedMode } from "./solarModel";

export type HouseSupply = "grid" | "solar" | "solar_battery" | "battery" | "off" | "unknown";

/** A unit with no AC side (a charge controller, a shunt) tells zero, or nothing, for all four. */
export const hasAcSide = (r: Partial<SolarInverterReading>): boolean => [r.grid_v, r.grid_hz, r.out_v, r.out_hz].some(value => typeof value === "number" && value !== 0);

/** Where the house is fed from; the first rule that applies wins. */
export function houseSupply(r: Partial<SolarInverterReading>, stale: boolean): HouseSupply {
  if (stale || !r.mode || r.mode === "unknown" || r.mode === "fault") return "unknown";
  if (r.mode === "standby" || r.mode === "power_on" || r.mode === "shutdown" || r.load_on === false) return "off";
  if (!hasAcSide(r)) return "unknown";
  if (r.mode === "line") return "grid";
  if (typeof r.out_v === "number" && r.out_v < 50) return "off";
  if (!((r.pv_w ?? 0) > 20)) return "battery";
  return (r.battery_a ?? 0) < -1 ? "solar_battery" : "solar";
}

const REPORTED: readonly string[] = ["bypass", "charging", "hybrid", "eco", "battery_test"];

/** The mode as the inverter reports it: the finer one when the reading has one this console knows, else the common one. */
export const shownMode = (r: { mode: SolarMode; reported_mode?: string }): SolarMode | SolarReportedMode =>
  (r.reported_mode && REPORTED.includes(r.reported_mode) ? r.reported_mode as SolarReportedMode : r.mode);

/** The output current: the unit's own figure; else apparent power over voltage, marked approximate; null when neither can be told. */
export function outputAmps(r: Partial<SolarInverterReading>): { amps: number; approximate: boolean } | null {
  if (!hasAcSide(r)) return null;
  if (typeof r.out_a === "number") return { amps: r.out_a, approximate: false };
  if (typeof r.out_v !== "number" || r.out_v < 50 || typeof r.out_va !== "number" || (r.out_va === 0 && (r.out_w ?? 0) > 0)) return null;
  return { amps: r.out_va / r.out_v, approximate: true };
}

/** Output volts, amperes and hertz in one line; "--" for a unit with no AC side. */
export function outputText(r: Partial<SolarInverterReading>): string {
  if (!hasAcSide(r)) return "--";
  const current = outputAmps(r);
  const amps = current ? `${current.approximate ? "≈ " : ""}${current.amps.toFixed(1)} A` : "-- A";
  return `${(r.out_v ?? 0).toFixed(1)} V · ${amps} · ${(r.out_hz ?? 0).toFixed(1)} Hz`;
}

export type PvField = { field: 1 | 2; volts: number; amps: number; watts: number };

/** One entry per panel field: the second one exists only when the reading names its voltage. `pv_w` is the sum of both. */
export function pvFields(r: SolarInverterReading): PvField[] {
  const second = typeof r.pv2_v === "number";
  const first: PvField = { field: 1, volts: r.pv_v, amps: r.pv_a, watts: Math.max(0, r.pv_w - (second ? r.pv2_w ?? 0 : 0)) };
  return second ? [first, { field: 2, volts: r.pv2_v ?? 0, amps: r.pv2_a ?? 0, watts: r.pv2_w ?? 0 }] : [first];
}
