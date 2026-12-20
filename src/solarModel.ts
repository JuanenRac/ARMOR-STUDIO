/**
 * The arithmetic of the solar menus, apart from React so it can be tested: the cells of a battery module, the flows of an inverter (which arrow
 * moves, how fast), the scale and the paths of a history chart, and the words of numbers. Types mirror what ARMOR-SERVER sends (ARMOR-COMMON's
 * solar_inverter and solar_battery messages).
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */

import type { SolarProtocol } from "./solarProtocols";

export type SolarMode = "power_on" | "standby" | "line" | "battery" | "fault" | "power_saving" | "shutdown" | "unknown";
export type SolarBmsSystem = {
  modules_total?: number; modules_present?: number; modules_sleep?: number; soc_percent?: number; health_percent?: number; remaining_ah?: number; full_capacity_ah?: number;
  charge_voltage_v?: number; discharge_voltage_v?: number; charge_current_a?: number; discharge_current_a?: number;
  /** What a battery on CAN allows and asks (0x35C). */
  charge_allowed?: boolean; discharge_allowed?: boolean; force_charge?: boolean;
};
export type SolarEnergyCounters = { day?: string; pv_today_wh?: number; pv_month_wh?: number; pv_year_wh?: number; load_today_wh?: number; load_month_wh?: number; load_year_wh?: number; load_total_wh?: number };
export type SolarInverterBms = { connected?: boolean; soc_percent?: number; force_charge?: boolean; stop_discharge?: boolean; stop_charge?: boolean; bulk_v?: number; float_v?: number; cutoff_v?: number; max_charge_a?: number; max_discharge_a?: number };
export type SolarInverterReading = {
  /** What the unit counts and says besides its readings (read only; see SolarExtras.tsx). */
  energy?: SolarEnergyCounters; options_on?: string[]; options_off?: string[]; defaults?: SolarRatingsReading; charge_current_options_a?: number[]; ac_charge_current_options_a?: number[]; bms?: SolarInverterBms;
  kind: "inverter"; node_id: string; device: string; timestamp_ms: number; mode: SolarMode;
  grid_v: number; grid_hz: number; out_v: number; out_hz: number; out_va: number; out_w: number; load_percent: number;
  battery_v: number; battery_a: number; battery_percent: number; pv_v: number; pv_a: number; pv_w: number; heatsink_c: number;
  ac_charging: boolean; pv_charging: boolean; load_on: boolean; warnings: string[];
  /** A second PV input (pv_w is already the sum of both) and, for a parallel system, the totals and the units the node reads. */
  /** False: this inverter's dialect cannot ask for its warnings, so the empty list means unknown, not none. */
  warnings_known?: boolean;
  pv2_v?: number; pv2_a?: number; pv2_w?: number;
  /** The DC bus voltage inside the inverter, when it says it. */
  bus_v?: number;
  total_out_w?: number; total_out_va?: number; total_load_percent?: number; total_charging_a?: number;
  units?: SolarUnitReading[];
  /** What the unit says about itself: its serial number and firmware, the energy the panels have made in all (Wh) and what it is rated for and how it is set. */
  serial?: string; firmware?: string; pv_energy_total_wh?: number;
  manufacturer?: string; manufacturer_source?: MakerSource;
  ratings?: SolarRatingsReading;
  /** The finer mode the unit reports (bypass, eco...) and its output current when it says it. */
  reported_mode?: "bypass" | "charging" | "hybrid" | "eco" | "battery_test"; out_a?: number;
  /** The grid current and power the unit measures (grid_w positive while taking from the grid), the battery power it reports and a third panel input. */
  grid_a?: number; grid_w?: number; battery_w?: number; pv3_v?: number; pv3_a?: number; pv3_w?: number;
  /** Which way the power flows at the grid, as the node tells it, and each phase of a three-phase unit. */
  grid_direction?: "import" | "export" | "idle"; phases?: PhaseReading[];
  /** calculated: the panel current is the power over the voltage (the protocol has none). */
  pv_a_source?: "reported" | "calculated";
  /** The required numbers this equipment does not have: carried as 0, shown as "--". */
  not_reported?: string[];
};
/** Whether a required number of an inverter was really reported (a grid-tie inverter has no battery: its 0 is not a reading). */
export const reported = (r: { not_reported?: string[] }, key: string): boolean => !(r.not_reported ?? []).includes(key);
export type SolarRatingsReading = {
  grid_rating_v?: number; out_rating_v?: number; out_rating_hz?: number; out_rating_va?: number; out_rating_w?: number;
  battery_rating_v?: number; battery_recharge_v?: number; battery_under_v?: number; battery_bulk_v?: number; battery_float_v?: number;
  max_charge_a?: number; max_ac_charge_a?: number;
  battery_type?: string; input_range?: string; output_priority?: string; charger_priority?: string;
};

/** The rows of the ratings table: what the unit said, as [label key, text]. A member the unit did not say is not a row. */
export function ratingRows(r: SolarRatingsReading): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  const number = (key: keyof SolarRatingsReading, label: string, unit: string, digits = 1) => { const v = r[key]; if (typeof v === "number") rows.push([label, `${v.toFixed(digits).replace(/\.0+$/, "")} ${unit}`]); };
  number("out_rating_va", "rt_out_rating_va", "VA", 0); number("out_rating_w", "rt_out_rating_w", "W", 0);
  number("out_rating_v", "rt_out_rating_v", "V"); number("out_rating_hz", "rt_out_rating_hz", "Hz"); number("grid_rating_v", "rt_grid_rating_v", "V");
  number("battery_rating_v", "rt_battery_rating_v", "V"); number("battery_bulk_v", "rt_battery_bulk_v", "V"); number("battery_float_v", "rt_battery_float_v", "V");
  number("battery_under_v", "rt_battery_under_v", "V"); number("battery_recharge_v", "rt_battery_recharge_v", "V");
  number("max_charge_a", "rt_max_charge_a", "A", 0); number("max_ac_charge_a", "rt_max_ac_charge_a", "A", 0);
  for (const key of ["battery_type", "input_range", "output_priority", "charger_priority"] as const) { const v = r[key]; if (typeof v === "string") rows.push([`rt_${key}`, `@rt_${key}_${v}`]); }
  return rows;
}
export type SolarUnitReading = {
  unit: number; mode: SolarMode; serial?: string; fault_code?: string; grid_v?: number; out_v?: number; out_va?: number; out_w?: number;
  load_percent?: number; battery_v?: number; battery_percent?: number; pv_v?: number; charging_a?: number;
};
export type SolarModuleReading = {
  n: number; present: boolean; /** The battery stopped answering for longer than the node's setting and is counted out of the stack. */ absent?: boolean; voltage_v?: number; current_a?: number; temperature_c?: number; soc_percent?: number; state?: string;
  cells_v?: number[]; temperatures_c?: number[]; capacity_ah?: number; full_capacity_ah?: number; cycles?: number; health_percent?: number;
  /** The counters of the module's life that its console prints, by the console's own name (lowercase with underscores); what they mean is not official. */
  counters?: Record<string, number>;
  /** What the module says about itself: its model (a stack may mix models), the versions of its board and software, its cells, the current it allows each way (amperes, positive) and the speed of its console. */
  model?: string; board_version?: string; main_soft_version?: string; soft_version?: string; cell_count?: number; max_charge_a?: number; max_discharge_a?: number; console_baud?: number;
  /** From the console's info: the serial number (private data), the Board, the chip the node tells from them (the rules that decide which firmware fits; "unknown" when they cannot), the specification and the other versions. */
  serial?: string; board?: string; chip?: "older" | "newer" | "unknown" | "tm4c123"; specification?: string; boot_version?: string; comm_version?: string; release_date?: string;
  /** The state of health of each cell, in cell order, and the cells (0-based) the console does not call Normal. */
  soh_counts?: number[]; soh_abnormal?: number[];
  /** The newest entry of the module's own event log, as the console prints it. */
  last_event?: SolarEventRecord;
  /** Who made it, and whether the equipment said it or its protocol or model tells it. */
  manufacturer?: string; manufacturer_source?: MakerSource;
  /** The states of the module and of its cells that are not the normal one, with the battery's own word (a cell counts from 0), and the cells (0-based) it does not read. */
  flags?: BatteryState[]; cells_unread?: number[]; /** The cells (from 0) the BMS is balancing; absent when the battery does not say which. */ cells_balancing?: number[]; left_out?: string[];
  /** The module's own lowest and highest cell temperature, every sensor with what it measures, and the charge every cell counts. */
  temperature_low_c?: number; temperature_high_c?: number; temperature_sensors?: TemperatureSensor[]; cells_coulomb_percent?: number[];
  /** What the shared rules tell from the model and the serial number. */
  hardware?: ModuleHardware;
  /** The node port whose console this module answers on, the date it was made, the date and time of its own clock and the charge every cell counts in mAh. */
  console_port?: number; manufacture_date?: string; battery_time?: string; cells_capacity_mah?: number[];
};
export type TemperatureSensor = { kind: "bms" | "cells" | "mos" | "ambient" | "probe"; label?: string; c: number; state?: string };
export type ModuleHardware = { source: "reported" | "deduced_serial"; year?: number; plant?: string; revision?: string; board?: string; cells_series?: number; family?: string; part?: string };
/** What the shared rules tell of a module's hardware, as one line: year, plant, revision, likely board, exact chip and cells in series (only what is known). */
export function hardwareText(h: ModuleHardware, t: (key: string) => string): string {
  const parts: string[] = [];
  if (h.year !== undefined) parts.push(`${t("solx_hw_year")} ${h.year}`);
  if (h.plant) parts.push(`${t("solx_hw_plant")} ${h.plant}`);
  if (h.revision) parts.push(`${t("solx_hw_revision")} ${h.revision}`);
  if (h.board) parts.push(`${t("solx_hw_board")} ${h.board}`);
  if (h.part) parts.push(`${t("solx_hw_part")} ${h.part}`);
  if (h.cells_series !== undefined) parts.push(`${t("solx_hw_cells")} ${h.cells_series}`);
  return parts.join(" · ");
}
/** The sensors of a module as [kind, label, reading, state]: the labelled ones when the node says what each is, else the plain list as "probe". */
export function temperatureRows(m: Pick<SolarModuleReading, "temperature_sensors" | "temperatures_c">): TemperatureSensor[] {
  if (m.temperature_sensors && m.temperature_sensors.length > 0) return m.temperature_sensors;
  return (m.temperatures_c ?? []).map(c => ({ kind: "probe" as const, c }));
}
export type BatteryState = { column: "base" | "voltage" | "current" | "temperature" | "cell_voltage" | "cell_temperature" | "mosfet_temperature" | "system"; word: string; cell?: number };
/** The level of a battery's own word: 1 a notice (High, Low and the like: not an alarm), 2 a protection or an alarm (a word never seen included), 3 a fault of its electronics. */
export const stateLevel = (state: Pick<BatteryState, "column" | "word">): 1 | 2 | 3 => (state.word === "SysError" ? 3 : /^(High|Low|COCAlm|DOCAlm)$/.test(state.word) && state.column !== "system" ? 1 : 2);
/** How a maker is known: the equipment said it, its protocol or model tells it, or the owner wrote it in the settings of the node's port. */
export type MakerSource = "reported" | "deduced" | "configured";
/** "Pylon", "Daly (deduced)" or "Turbo Energy (set on the node)"; "" when the maker is not known (it is never made up). */
export const makerText = (item: { manufacturer?: string; manufacturer_source?: MakerSource }, deduced: string, configured = ""): string => {
  if (!item.manufacturer) return "";
  const how = item.manufacturer_source === "deduced" ? deduced : item.manufacturer_source === "configured" ? configured : "";
  return how ? `${item.manufacturer} (${how})` : item.manufacturer;
};
/** The voltages of a cell a battery port warns and alarms at, as the node's settings have them. */
export type CellLimitsReading = { low_alarm_v: number; low_warn_v: number; high_warn_v: number; high_alarm_v: number };
/** The name of a chemistry as it is written everywhere (the same in every language). */
export const CHEMISTRY_LABEL: Record<string, string> = { lfp: "LiFePO4", lto: "LTO", "li-ion": "Li-ion" };
/** One phase of a three-phase inverter. */
export type PhaseReading = { n: number; voltage_v?: number; current_a?: number; va?: number };
/** "L2 231.0 V · 2.1 A · 480 VA": only what the inverter said of that phase. */
export const phaseText = (phase: PhaseReading): string =>
  [phase.voltage_v !== undefined ? `${phase.voltage_v.toFixed(1)} V` : "", phase.current_a !== undefined ? `${phase.current_a.toFixed(1)} A` : "", phase.va !== undefined ? `${Math.round(phase.va)} VA` : ""].filter(Boolean).join(" · ") || "--";
/** An entry of a battery's event log: the protection fields are the console's own words (a number and a mnemonic), never decoded. */
export type SolarEventRecord = {
  index: number; time: string; voltage_v?: number; current_a?: number; temperature_c?: number; percent?: number;
  base_state?: string; voltage_state?: string; current_state?: string; temperature_state?: string; coulomb_state?: string; power_events?: string; battery_events?: string; system_fault?: string;
};
export type LoggedSolarEvent = { n: number; seen_at: number; event: SolarEventRecord };
/**
 * The battery messages the server is refusing now, from the list of what the nodes send (GET /api/v1/system/ingest): without this a stack whose message is refused only looks old or absent.
 * A topic counts when its last refusal is newer than its last accepted message and what was refused is a battery message.
 */
export function refusedBatteries(topics: unknown): Array<{ name: string; error: string }> {
  if (!Array.isArray(topics)) return [];
  return (topics as Array<{ topic?: string; last_ok_at?: string | null; last_error?: string | null; last_error_at?: string | null; last_payload?: string | null }>).flatMap(item => {
    const named = /^armor\/solar\/([^/]+)\/([^/]+)\/state$/.exec(item.topic ?? "");
    if (!named || !item.last_error_at || !/"kind"\s*:\s*"battery"/.test(item.last_payload ?? "")) return [];
    if (item.last_ok_at && item.last_ok_at >= item.last_error_at) return [];
    return [{ name: `${named[1]} / ${named[2]}`, error: item.last_error ?? "" }];
  });
}

export type SolarBatteryReading = {
  /** What the first battery says of the whole stack. */
  bms_system?: SolarBmsSystem;
  kind: "battery"; node_id: string; device: string; timestamp_ms: number; modules: number; stack: SolarModuleReading[];
  state?: "charging" | "discharging" | "idle"; voltage_v?: number; current_a?: number; temperature_min_c?: number; temperature_max_c?: number;
  cell_min_v?: number; cell_max_v?: number; soc_percent?: number; alarm?: boolean;
  model?: string; capacity_ah?: number; full_capacity_ah?: number; energy_kwh?: number; cycles?: number; health_percent?: number;
  /** The chemistry of the cells, the nominal voltage and the cell limits of the node's port; sent when they are not the usual LFP ones. */
  chemistry?: "lfp" | "lto" | "li-ion"; nominal_v?: 12 | 24 | 48; cell_limits?: CellLimitsReading;
  /** What the shared rules say is wrong with the mix of modules (cells_mismatch, family_mismatch, master_older, voltage_mismatch). */
  mix_notes?: string[];
  /** What a battery management system adds: its own power (negative while discharging), the cells being balanced, a protection active and the status codes of its MOSFETs. */
  power_w?: number; balancing?: number; protecting?: boolean; charge_mos?: number; discharge_mos?: number;
  manufacturer?: string; manufacturer_source?: MakerSource;
};
export type SolarReading = SolarInverterReading | SolarBatteryReading;
export type SolarKind = "inverter" | "battery";
/** A device an operator declared: what it is, how it is connected and which gateway node reads it. */
export type SolarRegistration = { node_id: string; device: string; kind: SolarKind; name: string; model: string; connection: string; notes: string; created_at: string };
/** What the server offers when equipment is declared: the models (with their names and, for inverters, the serial dialect each answers in) and the connections. */
export type SolarCatalog = { inverter_models: string[]; battery_models: string[]; connections: string[]; labels?: Record<string, string>; inverter_dialects?: Record<string, string>; /** The shared table of the protocols a node speaks, when the server hands it out. */ protocols?: SolarProtocol[] };
/** The extremes of the cells of a battery today, per module (the server's day): the lowest and highest cell with its number and the moment, and the widest gap. */
export type CellReach = { v: number; cell: number; at: number };
export type ModuleDayCells = { n: number; min: CellReach; max: CellReach; delta_v: number };
export type DayCells = { date: string; modules: ModuleDayCells[]; bank_delta_v: number; bank?: { at: number; low: { module: number; cell: number; v: number }; high: { module: number; cell: number; v: number } }; reset_at?: number; discarded?: Array<{ at: number; module: number; cell?: number; v?: number; delta_v?: number; reason: "range" | "unconfirmed" }> };
export type SolarDeviceView = { node_id: string; device: string; kind: SolarKind; reading: SolarReading; received_at: string; stale: boolean; example?: boolean; registered?: SolarRegistration; day_cells?: DayCells; events?: LoggedSolarEvent[] };

/** How the models and connections are written (the brands are the same in every language; "other" is translated where it is shown). */
export const MODEL_LABEL: Record<string, string> = {
  voltronic: "Voltronic (Axpert, PIP)", "mpp-solar": "MPP Solar (Axpert, PIP, InfiniSolar)", "pylontech-us2000": "Pylontech US2000", "pylontech-us3000": "Pylontech US3000",
  "pylontech-us5000": "Pylontech US5000", "ant-bms": "ANT-BMS (own battery)",
};
/** A model as words: the server's name for it, else the built-in one, else an ANT-BMS combination (`ant-bms-16s-100a`) read from its identifier; undefined when nothing knows it. */
export function modelName(model: string, catalog?: SolarCatalog | null): string | undefined {
  const named = catalog?.labels?.[model] ?? MODEL_LABEL[model];
  if (named) return named;
  const ant = /^ant-bms-(\d{1,2})s-(\d{2,3})a$/.exec(model);
  return ant ? `ANT-BMS ${Number(ant[1])}S · ${Number(ant[2])} A` : undefined;
}
/** How worn a battery looks from the capacity it has learned against its rated one: 80 or more is fine, from 60 a warning, below that bad. */
export const healthTone = (percent: number): "ok" | "warn" | "bad" => (percent >= 80 ? "ok" : percent >= 60 ? "warn" : "bad");
export const CONNECTION_LABEL: Record<string, string> = { rs232: "RS232", rs485: "RS485", usb: "USB", can: "CAN", wifi: "Wi-Fi" };
/** The name an operator gave a device, or its identifier when nobody declared it. */
/** "3.312 V (cell 5, 14:02)": a cell extreme of the day as a line; the time is the viewer's own clock. */
export function formatReach(reach: CellReach, cellWord: string, locale?: string): string {
  const time = new Date(reach.at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  return `${reach.v.toFixed(3)} V (${cellWord} ${reach.cell}, ${time})`;
}

/** The widest gap of the day in millivolts, rounded. */
export const deltaMv = (deltaV: number): number => Math.round(deltaV * 1000);

/** The counters of protections and errors: a value above zero here is worth a look (the same list the server tells a rise of). */
export const SEVERE_COUNTERS: ReadonlySet<string> = new Set([
  "lifealarm_times", "bat_ov_times", "bat_hv_times", "bat_uv_times", "input_ov_times", "pwr_ov_times", "pwr_hv_times", "pwr_uv_times", "coc_times", "coc2_times", "doc_times", "doc2_times",
  "sc_times", "cot_times", "dot_times", "bmicerr_times", "system_error_times",
]);

/** The counters of a module as lines: the name as the battery's console prints it ("bat_ov_times" -> "Bat OV Times") and the value, the severe ones first and flagged when they are above zero. */
export function counterLines(counters: Record<string, number> | undefined): Array<{ name: string; label: string; value: number; severe: boolean; raised: boolean }> {
  if (!counters) return [];
  const acronyms = new Set(["ov", "hv", "lv", "uv", "coc", "coc2", "doc", "doc2", "sc", "coca", "doca", "cot", "cut", "dot", "dut", "cht", "clt", "dht", "dlt", "ht", "lt", "slp", "rv", "bmicerr"]);
  const label = (name: string) => name.split("_").map(word => (acronyms.has(word) ? word.toUpperCase() : word[0]!.toUpperCase() + word.slice(1))).join(" ");
  return Object.entries(counters).map(([name, value]) => ({ name, label: label(name), value, severe: SEVERE_COUNTERS.has(name), raised: SEVERE_COUNTERS.has(name) && value > 0 }))
    .sort((a, b) => Number(b.severe) - Number(a.severe) || a.name.localeCompare(b.name));
}

/**
 * What the makers' manuals say about mixing models in one group, from the model each module reports: the group's master (module 1) is the newest model, from the 9th module on only the
 * C, UP and US5000 models are accepted, and a 24 V model (UP2500) does not share a group with 48 V ones. A model nobody knows is not judged. The answer is warnings, never a block.
 */
export type CompositionWarning = { code: "solarCompBeyond8" | "solarCompMaster" | "solarCompVoltage"; modules: number[] };
const generationOf = (model: string | undefined): 0 | 1 | 2 => {
  const name = (model ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^(US2000|US2000B|US2000BPLUS|US2000PLUS|US2KBPL|US3000)$/.test(name)) return 1;
  if (/^(US2000C|US3000C|US5000|US5000B|UP2500|UP5000)$/.test(name)) return 2;
  return 0;
};
const is24Volt = (model: string | undefined): boolean => (model ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "") === "UP2500";
export function compositionWarnings(stack: SolarModuleReading[]): CompositionWarning[] {
  const present = stack.filter(module => module.present && module.model);
  const out: CompositionWarning[] = [];
  const beyond = present.filter(module => module.n >= 9 && generationOf(module.model) === 1).map(module => module.n);
  if (beyond.length > 0) out.push({ code: "solarCompBeyond8", modules: beyond });
  const master = present.find(module => module.n === 1);
  if (master && generationOf(master.model) > 0) {
    const newer = present.filter(module => module.n !== 1 && generationOf(module.model) > generationOf(master.model)).map(module => module.n);
    if (newer.length > 0) out.push({ code: "solarCompMaster", modules: newer });
  }
  const small = present.filter(module => is24Volt(module.model)), big = present.filter(module => !is24Volt(module.model) && generationOf(module.model) > 0);
  if (small.length > 0 && big.length > 0) out.push({ code: "solarCompVoltage", modules: small.map(module => module.n) });
  return out;
}

/**
 * A battery of a console stack that is there and has told nothing about itself, while others of the same stack have: the node asked its data sheet with the first reading and got no
 * answer. (A stack where no battery has a sheet says nothing: there is no telling it from a battery board that has none.)
 */
export function sheetUnanswered(module: SolarModuleReading, stack: readonly SolarModuleReading[]): boolean {
  const silent = (item: SolarModuleReading): boolean => item.model === undefined && item.full_capacity_ah === undefined && item.cycles === undefined && item.counters === undefined && item.soft_version === undefined;
  return module.present && (module.cells_v?.length ?? 0) > 0 && silent(module) && stack.some(item => item.present && (item.board_version !== undefined || item.soft_version !== undefined || item.console_baud !== undefined));
}

/** The cells (counted from 1, as a person counts them) the battery's console calls abnormal in its state of health. */
export const abnormalCells = (module: Pick<SolarModuleReading, "soh_abnormal">): number[] => (module.soh_abnormal ?? []).map(cell => cell + 1);

/** "BHV BOV BHV ...": how often each mnemonic of the events appears in a list of entries, most frequent first (the words are the console's, kept as printed). */
export function repeatedEvents(events: LoggedSolarEvent[]): Array<{ word: string; count: number }> {
  const counts = new Map<string, number>();
  for (const item of events) for (const word of `${item.event.power_events ?? ""} ${item.event.battery_events ?? ""}`.split(/\s+/)) if (/^[A-Z][A-Z0-9]{1,7}$/.test(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts.entries()].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
}

export const displayName = (view: Pick<SolarDeviceView, "device" | "registered">): string => view.registered?.name ?? view.device;
export type SolarTotals = {
  inverters: number; batteries: number; stale: number; pv_w: number; load_w: number; battery_w: number | null; soc_percent: number | null;
  capacity_ah: number | null; full_capacity_ah: number | null; energy_kwh: number | null; grid_present: boolean; mode: SolarMode | null;
};
export type SolarSample = { t: number } & Record<string, number | string>;

// ---- cells -----------------------------------------------------------------------------------------------------------------------------

export type CellStats = { min: number; max: number; mean: number; spreadMv: number; minIndex: number; maxIndex: number };

/** The extremes and the spread of a module's cells (volts); null when there are none. */
export function cellStats(cells: readonly number[] | undefined): CellStats | null {
  if (!cells || cells.length === 0) return null;
  let min = cells[0], max = cells[0], minIndex = 0, maxIndex = 0, sum = 0;
  cells.forEach((v, i) => { sum += v; if (v < min) { min = v; minIndex = i; } if (v > max) { max = v; maxIndex = i; } });
  return { min, max, mean: sum / cells.length, spreadMv: Math.round((max - min) * 1000), minIndex, maxIndex };
}

export type Tone = "ok" | "warn" | "bad";
/** How a cell looks next to its neighbours: within 30 mV of the mean is fine, within 80 mV worth a look, beyond that a problem. */
export function cellTone(volts: number, mean: number): Tone {
  const off = Math.abs(volts - mean) * 1000;
  return off < 30 ? "ok" : off < 80 ? "warn" : "bad";
}
/** The state of a whole module from its cells: the spread is what matters (a balanced stack of any charge is healthy). */
export function spreadTone(spreadMv: number): Tone { return spreadMv < 30 ? "ok" : spreadMv < 80 ? "warn" : "bad"; }

/** Where a cell voltage sits on a bar, 0 to 1: between the alarm limits of its port when the node says them, else those of lithium iron phosphate (2.8 V empty, 3.65 V full). */
export const cellFill = (volts: number, limits?: CellLimitsReading): number => {
  const low = limits?.low_alarm_v ?? 2.8, high = limits?.high_alarm_v ?? 3.65;
  return Math.min(1, Math.max(0, high > low ? (volts - low) / (high - low) : 0));
};

// ---- numbers as words ------------------------------------------------------------------------------------------------------------------

export function formatPower(watts: number): string {
  const magnitude = Math.abs(watts);
  return magnitude >= 1000 ? `${(watts / 1000).toFixed(magnitude >= 10_000 ? 1 : 2)} kW` : `${Math.round(watts)} W`;
}
export const formatEnergy = (kwh: number): string => `${kwh.toFixed(kwh >= 100 ? 0 : kwh >= 10 ? 1 : 2)} kWh`;
export const formatVolts = (v: number, digits = 1): string => `${v.toFixed(digits)} V`;
export const formatAmps = (a: number): string => `${a.toFixed(Math.abs(a) >= 100 ? 0 : 1)} A`;
/** A warning's name (line_fail) as words when the catalogue has none: "Line fail". */
export const humanize = (name: string): string => { const text = name.replace(/_/g, " ").trim(); return text.charAt(0).toUpperCase() + text.slice(1); };
/** The colour a state of charge wears: green well charged, amber getting low, red nearly empty. */
export const levelTone = (percent: number): Tone => (percent >= 40 ? "ok" : percent >= 20 ? "warn" : "bad");

// ---- the flows of an inverter ----------------------------------------------------------------------------------------------------------

export type Flows = {
  pvW: number; loadW: number; batteryW: number; gridW: number;
  /** The grid power is worked out (load + charge - panels) because the inverter does not measure it; false when it reports it. */
  gridEstimated: boolean;
  /** The inverter feeds the grid (it reports a negative grid power). */
  gridExport: boolean;
  /** Which arrows move. */
  pvToInverter: boolean; gridToInverter: boolean; inverterToLoad: boolean; inverterToBattery: boolean; batteryToInverter: boolean;
  gridPresent: boolean;
};
const MOVING_W = 5;

/**
 * What moves where, from one inverter's reading: the panels feed the inverter, the inverter feeds the load, the battery charges (positive battery power) or
 * discharges, and the grid makes up what the panels and the battery do not, when there is a grid and the inverter is on it.
 */
export function flowsOf(inverter: SolarInverterReading): Flows {
  const pvW = reported(inverter, "pv_w") ? inverter.pv_w : 0, loadW = reported(inverter, "out_w") ? inverter.out_w : 0;
  const batteryW = typeof inverter.battery_w === "number" ? inverter.battery_w : reported(inverter, "battery_v") && reported(inverter, "battery_a") ? inverter.battery_v * inverter.battery_a : 0;
  const gridPresent = inverter.grid_v > 100;
  const onGrid = gridPresent && (inverter.mode === "line" || inverter.mode === "standby" || inverter.mode === "power_on");
  const measured = typeof inverter.grid_w === "number";
  const gridW = measured ? Math.abs(inverter.grid_w as number) : onGrid ? Math.max(0, loadW + Math.max(0, batteryW) - pvW) : 0;
  const gridExport = measured && (inverter.grid_w as number) < -MOVING_W;
  return {
    pvW, loadW, batteryW, gridW, gridPresent, gridEstimated: !measured, gridExport,
    pvToInverter: pvW > MOVING_W, gridToInverter: gridW > MOVING_W || (inverter.ac_charging && gridPresent), inverterToLoad: loadW > MOVING_W,
    inverterToBattery: batteryW > MOVING_W, batteryToInverter: batteryW < -MOVING_W,
  };
}

/** How long one dash takes to run along an arrow, in seconds: fast for a lot of power, slow for a little. */
export const flowSeconds = (watts: number): number => Math.min(4, Math.max(0.7, 4 - Math.abs(watts) / 1200));

// ---- history charts --------------------------------------------------------------------------------------------------------------------

export type ChartSeries = { key: string; label: string; color: string; unit: string };
export type Point = { x: number; y: number };

/** A pleasant axis for values: [low, high, step], with at most about `ticks` steps and zero kept in when the data is near it. */
export function niceScale(values: readonly number[], ticks = 4): { low: number; high: number; step: number } {
  if (values.length === 0) return { low: 0, high: 1, step: 0.25 };
  let low = Math.min(...values), high = Math.max(...values);
  if (low === high) { low -= 1; high += 1; }
  if (low > 0 && low < (high - low) * 0.5) low = 0;
  const raw = (high - low) / Math.max(1, ticks), magnitude = 10 ** Math.floor(Math.log10(raw)), norm = raw / magnitude;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * magnitude;
  return { low: Math.floor(low / step) * step, high: Math.ceil(high / step) * step, step };
}

/** The samples of a series inside a time window, as points in a box of `width` by `height` (y up is smaller): a path of "M x y L x y ..." and the points. */
export function seriesPoints(samples: readonly SolarSample[], key: string, from: number, to: number, scale: { low: number; high: number }, width: number, height: number): Point[] {
  const span = Math.max(1, to - from), rise = Math.max(1e-9, scale.high - scale.low);
  const points: Point[] = [];
  for (const sample of samples) {
    const value = sample[key];
    if (typeof value !== "number" || sample.t < from || sample.t > to) continue;
    points.push({ x: ((sample.t - from) / span) * width, y: height - ((value - scale.low) / rise) * height });
  }
  return points;
}
export const pathOf = (points: readonly Point[]): string => points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
/** The same points closed down to the bottom edge, for an area fill. */
export const areaOf = (points: readonly Point[], height: number): string => (points.length === 0 ? "" : `${pathOf(points)} L${points[points.length - 1].x.toFixed(1)} ${height} L${points[0].x.toFixed(1)} ${height} Z`);

/** The sample nearest to a time, or undefined for none. */
export function nearestSample(samples: readonly SolarSample[], t: number): SolarSample | undefined {
  let best: SolarSample | undefined, distance = Infinity;
  for (const sample of samples) { const d = Math.abs(sample.t - t); if (d < distance) { distance = d; best = sample; } }
  return best;
}

/** Clock ticks for a window: whole hours (or half hours, or ten minutes) that fall inside it. */
export function timeTicks(from: number, to: number): number[] {
  const hour = 3_600_000, span = to - from, step = span <= hour * 1.5 ? 600_000 : span <= hour * 8 ? hour : span <= hour * 36 ? 4 * hour : span <= hour * 96 ? 12 * hour : span <= hour * 24 * 12 ? 24 * hour : 5 * 24 * hour;
  const first = Math.ceil(from / step) * step, ticks: number[] = [];
  for (let t = first; t <= to; t += step) ticks.push(t);
  return ticks;
}

/** How much of the remaining capacity is left of the full one, 0 to 100, or null when either is unknown. */
export const capacityPercent = (remaining: number | undefined, full: number | undefined): number | null => (remaining === undefined || full === undefined || full <= 0 ? null : Math.min(100, Math.max(0, Math.round((remaining / full) * 100))));
