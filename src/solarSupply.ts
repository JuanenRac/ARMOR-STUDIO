/**
 * What an inverter reading says about its AC side, its panel fields and where the house is fed from. Derived here from the reading, never sent by the node; shown only, nothing is written to an inverter.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { SolarInverterReading } from "./solarModel";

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

export type PvField = { field: 1 | 2 | 3; volts: number; amps: number; watts: number };

/** One entry per panel field: the second and third exist only when the reading names their voltage. `pv_w` is the sum of all of them. */
export function pvFields(r: SolarInverterReading): PvField[] {
  const second = typeof r.pv2_v === "number", third = typeof r.pv3_v === "number";
  const others = (second ? r.pv2_w ?? 0 : 0) + (third ? r.pv3_w ?? 0 : 0);
  const fields: PvField[] = [{ field: 1, volts: r.pv_v, amps: r.pv_a, watts: Math.max(0, r.pv_w - others) }];
  if (second) fields.push({ field: 2, volts: r.pv2_v ?? 0, amps: r.pv2_a ?? 0, watts: r.pv2_w ?? 0 });
  if (third) fields.push({ field: 3, volts: r.pv3_v ?? 0, amps: r.pv3_a ?? 0, watts: r.pv3_w ?? 0 });
  return fields;
}

/** A required number of an inverter as text, or "--" when the equipment does not have it (never a made-up 0). */
export const figure = (r: SolarInverterReading, key: keyof SolarInverterReading, digits: number, unit: string): string => {
  const value = r[key];
  return typeof value === "number" && !(r.not_reported ?? []).includes(String(key)) ? `${value.toFixed(digits)} ${unit}` : "--";
};

/** The grid as one line: voltage, current, power (with "estimated" when the inverter does not measure it) and frequency; "--" for what it does not say. */
export function gridLine(r: SolarInverterReading, estimatedW: number | null, estimatedWord: string): string {
  const parts = [figure(r, "grid_v", 1, "V"), typeof r.grid_a === "number" ? `${r.grid_a.toFixed(1)} A` : "--"];
  parts.push(typeof r.grid_w === "number" ? `${Math.round(r.grid_w)} W` : estimatedW !== null ? `${Math.round(estimatedW)} W (${estimatedWord})` : "--");
  parts.push(figure(r, "grid_hz", 1, "Hz"));
  return parts.join(" · ");
}

/** The AC output as one line: voltage, current (only when the inverter says it), power and frequency. */
export function outputLine(r: SolarInverterReading): string {
  return [figure(r, "out_v", 1, "V"), typeof r.out_a === "number" ? `${r.out_a.toFixed(1)} A` : "--", figure(r, "out_w", 0, "W"), figure(r, "out_hz", 1, "Hz")].join(" · ");
}
