/**
 * What the energy accounting screen shows of an answer of the server: which figures each kind has, how they are written, and the geometry of the stacked bars (what a subject gave
 * above the line, what it took below it). A figure nobody reported stays a dash: it is never drawn nor written as zero.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { EnergyBucket, EnergyHistoryAnswer, EnergySubject, EnergyTopology } from "./api/contract/armor-rest";

export type EnergyKind = EnergySubject["kind"];
export type EnergyStep = EnergyHistoryAnswer["step"];
export const ENERGY_STEPS: readonly EnergyStep[] = ["1h", "6h", "24h", "7d", "month"];
const HOUR = 3_600_000, DAY = 24 * HOUR;
/** The ranges that can be asked for, each with the step that suits it. */
export const ENERGY_RANGES = [
  { id: "1h", ms: HOUR, step: "1h" }, { id: "6h", ms: 6 * HOUR, step: "1h" }, { id: "24h", ms: DAY, step: "1h" }, { id: "7d", ms: 7 * DAY, step: "24h" },
  { id: "30d", ms: 30 * DAY, step: "24h" }, { id: "1y", ms: 365 * DAY, step: "month" },
] as const satisfies ReadonlyArray<{ id: string; ms: number; step: EnergyStep }>;
export type EnergyRange = (typeof ENERGY_RANGES)[number]["id"];

/** The steps that give a range no more than the 2000 periods the server answers (and, for a short one, something to see). */
export const stepsFor = (range: EnergyRange): readonly EnergyStep[] => {
  const ms = ENERGY_RANGES.find(item => item.id === range)!.ms;
  const length: Record<EnergyStep, number> = { "1h": HOUR, "6h": 6 * HOUR, "24h": DAY, "7d": 7 * DAY, month: 30 * DAY };
  return ENERGY_STEPS.filter(step => ms / length[step] <= 1900 && (length[step] <= ms || step === "1h"));
};

export type Unit = "Wh" | "Ah" | "s" | "V" | "A" | "C" | "mV" | "%" | "n";
export const ENERGY_FIELDS: Record<EnergyKind, ReadonlyArray<readonly [key: string, unit: Unit]>> = {
  battery: [["charge_wh", "Wh"], ["discharge_wh", "Wh"], ["charge_ah", "Ah"], ["discharge_ah", "Ah"], ["charge_s", "s"], ["discharge_s", "s"], ["idle_s", "s"], ["soc_first", "%"], ["soc_last", "%"],
    ["voltage_min", "V"], ["voltage_max", "V"], ["current_min", "A"], ["current_max", "A"], ["temp_min", "C"], ["temp_max", "C"], ["delta_mv_min", "mV"], ["delta_mv_max", "mV"]],
  inverter: [["pv_wh", "Wh"], ["load_wh", "Wh"], ["battery_charge_wh", "Wh"], ["battery_discharge_wh", "Wh"], ["grid_import_est_wh", "Wh"], ["pv_counter_wh", "Wh"], ["load_counter_wh", "Wh"],
    ["pv_counter_gap_wh", "Wh"], ["load_counter_gap_wh", "Wh"], ["grid_present_s", "s"]],
  grid: [["import_wh", "Wh"], ["export_wh", "Wh"], ["estimated_s", "s"]],
};
export const ENERGY_EXTRAS: ReadonlyArray<readonly [key: string, unit: Unit]> = [["round_trip_pct", "%"], ["equivalent_cycles", "n"], ["self_sufficiency_pct", "%"]];

/** What is stacked above the line (what came out of the subject) and below it (what went into it), with their colours. */
export const ENERGY_BARS: Record<EnergyKind, { up: ReadonlyArray<readonly [key: string, colour: string]>; down: ReadonlyArray<readonly [key: string, colour: string]> }> = {
  battery: { up: [["discharge_wh", "#ffb020"]], down: [["charge_wh", "#5df0c4"]] },
  inverter: { up: [["pv_wh", "#ffb020"], ["grid_import_est_wh", "#9b8cff"], ["battery_discharge_wh", "#5df0c4"]], down: [["load_wh", "#00e5ff"], ["battery_charge_wh", "#2f9e83"]] },
  grid: { up: [["import_wh", "#9b8cff"]], down: [["export_wh", "#ffb020"]] },
};

export function formatEnergyValue(value: number | null | undefined, unit: Unit): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "–";
  if (unit === "Wh") return Math.abs(value) >= 1000 ? `${(value / 1000).toFixed(Math.abs(value) >= 100_000 ? 0 : 2)} kWh` : `${value.toFixed(0)} Wh`;
  if (unit === "s") { const minutes = Math.round(value / 60); return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`; }
  if (unit === "C") return `${value.toFixed(1)} °C`;
  if (unit === "n") return value.toFixed(2);
  return `${value.toFixed(unit === "V" ? 2 : unit === "mV" ? 0 : 1)} ${unit}`;
}

/** The change against the period before, in percent; null when either is missing or there was nothing before. */
export const changePct = (now: number | null | undefined, before: number | null | undefined): number | null =>
  (typeof now === "number" && typeof before === "number" && before !== 0 ? Math.round(((now - before) / Math.abs(before)) * 100) : null);

export type Segment = { key: string; colour: string; value: number; y: number; height: number };
export type BarLayout = { zero: number; max: number; bars: Array<{ bucket: EnergyBucket; x: number; width: number; segments: Segment[] }> };

/** The rectangles of the bars in a drawing of `width` by `height`. */
export function layoutBars(kind: EnergyKind, buckets: readonly EnergyBucket[], width: number, height: number): BarLayout {
  const { up, down } = ENERGY_BARS[kind];
  const sum = (bucket: EnergyBucket, list: ReadonlyArray<readonly [string, string]>): number => list.reduce((total, [key]) => total + Math.max(0, bucket.values[key] ?? 0), 0);
  const top = Math.max(0, ...buckets.map(bucket => sum(bucket, up)));
  const bottom = Math.max(0, ...buckets.map(bucket => sum(bucket, down)));
  const span = top + bottom;
  const scale = span > 0 ? height / span : 0;
  const zero = span > 0 ? top * scale : height / 2;
  const slot = width / Math.max(1, buckets.length);
  const bars = buckets.map((bucket, index) => {
    const segments: Segment[] = [];
    let above = zero, below = zero;
    for (const [key, colour] of up) { const value = Math.max(0, bucket.values[key] ?? 0); if (value > 0) { above -= value * scale; segments.push({ key, colour, value, y: above, height: value * scale }); } }
    for (const [key, colour] of down) { const value = Math.max(0, bucket.values[key] ?? 0); if (value > 0) { segments.push({ key, colour, value, y: below, height: value * scale }); below += value * scale; } }
    return { bucket, x: index * slot + slot * 0.1, width: Math.max(1, slot * 0.8), segments };
  });
  return { zero, max: Math.max(top, bottom), bars };
}

/** The name of a period: the day and hour for the short steps, the date for the long ones. */
export function periodLabel(start: string, step: EnergyStep): string {
  const date = new Date(start);
  if (step === "month") return date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
  if (step === "24h" || step === "7d") return date.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
  return date.toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * The choices of the selector for a menu: the total of each kind, the groups or inverters of the declared installation (with what nobody owns) and every source. The batteries menu shows
 * batteries; the inverters menu inverters and grid meters.
 */
export function subjectChoices(menu: "battery" | "inverter", subjects: readonly EnergySubject[], topology?: EnergyTopology): Array<{ value: string; kind: EnergyKind; subject: string; name?: string }> {
  const kinds: EnergyKind[] = menu === "battery" ? ["battery"] : ["inverter", "grid"];
  return kinds.flatMap(kind => {
    const own = subjects.filter(item => item.kind === kind);
    if (own.length === 0) return [];
    const places = kind === "battery" ? topology?.groups ?? [] : kind === "inverter" ? topology?.inverters ?? [] : [];
    const declared = places.length === 0 ? [] : [...places.map(item => ({ value: `${kind}:@${item.id}`, kind, subject: `@${item.id}`, name: item.name })), { value: `${kind}:@unassigned`, kind, subject: "@unassigned" }];
    return [{ value: `${kind}:total`, kind, subject: "total" }, ...declared, ...own.map(item => ({ value: `${kind}:${item.id}`, kind, subject: item.id, ...(item.name ? { name: item.name } : {}) }))];
  });
}
