/**
 * Solar Designer: the model of the solar installation (the panels, the inverters and charge controllers, the batteries, the solar nodes, the wall screen, the protections and the loads),
 * the cables that join their ports and the frames that group them, and the catalogue of what can be drawn. Everything here is plain data and pure functions.
 * It is a drawing that can be tied to the equipment A.R.M.O.R. reads: nothing here writes to or switches any equipment.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { cableRoute, type CableEnd, type CablePoint, type CableSide } from "../cable/geometry";
import type { SolarKind } from "../solarModel";

/** The kinds of line: the panels' DC (pv), the battery DC, the mains AC, the serial data cable, the cable between inverters in parallel and the network. */
export type Domain = "pv" | "dc" | "ac" | "comm" | "parallel" | "net";
export type Side = CableSide;
export type Category = "generation" | "conversion" | "storage" | "control" | "protection" | "load";

export type PortDef = { id: string; domain: Domain; side: Side; at: number; multi?: boolean; required?: boolean };
export type PropDef =
  | { key: string; type: "number"; unit?: string; min: number; max: number; step?: number }
  | { key: string; type: "text"; max: number }
  | { key: string; type: "choice"; choices: readonly string[] };
export type PropValue = number | string;
export type Props = Record<string, PropValue>;

export type KindDef = {
  kind: string; category: Category; w: number; h: number; ports: readonly PortDef[]; props: readonly PropDef[]; defaults: Props;
  /** The equipment A.R.M.O.R. reads that this element can be tied to, to show its live readings. */
  solar?: SolarKind;
  /** An element that stands for a node of A.R.M.O.R.: its `node_id` says which. */
  node?: "solar" | "screen";
  /** A protection or a busbar: what enters one port of a line leaves by the others. */
  through?: boolean;
};

export const CATEGORY_ORDER: readonly Category[] = ["generation", "conversion", "storage", "control", "protection", "load"];
export const CATEGORY_COLOUR: Record<Category, string> = { generation: "#fbbf24", conversion: "#a78bfa", storage: "#34d399", control: "#22d3ee", protection: "#f87171", load: "#60a5fa" };
export const DOMAIN_COLOUR: Record<Domain, string> = { pv: "#facc15", dc: "#ff5c7a", ac: "#ffb020", comm: "#22d3ee", parallel: "#c084fc", net: "#60a5fa" };
/** How the cable of a data connection can be: what the serial lines of a node and of the equipment are, and the network of a node, a screen and the server. */
export const COMM_LINKS = ["rs232", "rs485", "usb", "can", "wifi"] as const;
export const NET_LINKS = ["ethernet", "wifi"] as const;
export type Link = (typeof COMM_LINKS)[number] | (typeof NET_LINKS)[number];
export const linksOf = (domain: Domain): readonly Link[] => (domain === "comm" ? COMM_LINKS : domain === "net" ? NET_LINKS : []);

const port = (id: string, domain: Domain, side: Side, at = 0.5, extra: Partial<PortDef> = {}): PortDef => ({ id, domain, side, at, ...extra });
const num = (key: string, unit: string, min: number, max: number, step = 1): PropDef => ({ key, type: "number", unit, min, max, step });
const choice = (key: string, choices: readonly string[]): PropDef => ({ key, type: "choice", choices });
const text = (key: string, max: number): PropDef => ({ key, type: "text", max });
const series = (domain: Domain): PortDef[] => [port("in", domain, "left", 0.5, { required: true }), port("out", domain, "right", 0.5, { required: true })];
const rating = (): PropDef => num("rating_a", "A", 0, 4000);
const PHASES = ["single", "l1", "l2", "l3"] as const;

const converter = (extra: PropDef[] = []): PropDef[] => [num("rated_w", "W", 0, 500000), ...extra];
const INVERTER_PROPS: PropDef[] = converter([num("nominal_dc_v", "V", 0, 1000), num("max_pv_voc_v", "V", 0, 1500), num("max_pv_w", "W", 0, 500000), choice("phase", PHASES), text("parallel_group", 24)]);
const INVERTER_DEFAULTS: Props = { rated_w: 0, nominal_dc_v: 48, max_pv_voc_v: 0, max_pv_w: 0, phase: "single", parallel_group: "" };
const hybridPorts = (pvRequired: boolean): PortDef[] => [
  port("acin", "ac", "left", 0.3), port("pv", "pv", "left", 0.72, { multi: true, required: pvRequired }), port("acout", "ac", "right", 0.5, { multi: true, required: true }),
  port("com", "comm", "top", 0.3, { multi: true }), port("par", "parallel", "top", 0.72, { multi: true }), port("bat", "dc", "bottom", 0.5, { multi: true, required: true }),
];
/** One element may stand for several equal units: so many in series (their voltages add up) and so many such strings in parallel (their capacities add up). */
const bank = (): PropDef[] => [num("nominal_v", "V", 0, 1000, 0.1), num("capacity_ah", "Ah", 0, 100000), num("series", "", 1, 32), num("parallel", "", 1, 64)];
const BANK_DEFAULTS: Props = { nominal_v: 48, capacity_ah: 0, series: 1, parallel: 1 };
const consumption = (maxW: number): PropDef[] => [num("power_w", "W", 0, maxW), num("hours_day", "h", 0, 24, 0.1)];
const batteryPorts = (com: boolean): PortDef[] => [port("dc", "dc", "top", 0.5, { multi: true, required: true }), ...(com ? [port("com", "comm", "right", 0.5, { multi: true })] : [])];

const BASE_KINDS: readonly KindDef[] = [
  // ---- generation ----
  { kind: "pv-array", category: "generation", w: 120, h: 72, ports: [port("pv", "pv", "right", 0.5, { multi: true, required: true })], props: [num("module_wp", "Wp", 0, 2000), num("series", "", 1, 60), num("strings", "", 1, 64), num("voc_v", "V", 0, 150, 0.1)], defaults: { module_wp: 0, series: 1, strings: 1, voc_v: 0 } },
  { kind: "grid", category: "generation", w: 96, h: 64, ports: [port("out", "ac", "right", 0.5, { multi: true, required: true })], props: [num("voltage_v", "V", 0, 480)], defaults: { voltage_v: 230 } },
  { kind: "generator", category: "generation", w: 96, h: 64, ports: [port("out", "ac", "right", 0.5, { required: true })], props: [num("rated_w", "W", 0, 500000)], defaults: { rated_w: 0 } },
  // ---- conversion ----
  { kind: "inverter-hybrid", category: "conversion", w: 144, h: 104, ports: hybridPorts(false), props: INVERTER_PROPS, defaults: INVERTER_DEFAULTS, solar: "inverter" },
  { kind: "inverter-offgrid", category: "conversion", w: 144, h: 104, ports: hybridPorts(false), props: INVERTER_PROPS, defaults: INVERTER_DEFAULTS, solar: "inverter" },
  { kind: "inverter-grid", category: "conversion", w: 144, h: 88, ports: [port("pv", "pv", "left", 0.5, { multi: true, required: true }), port("acout", "ac", "right", 0.5, { multi: true, required: true }), port("com", "comm", "top", 0.5, { multi: true })], props: converter([num("max_pv_voc_v", "V", 0, 1500), num("max_pv_w", "W", 0, 500000), choice("phase", PHASES)]), defaults: { rated_w: 0, max_pv_voc_v: 0, max_pv_w: 0, phase: "single" }, solar: "inverter" },
  { kind: "mppt", category: "conversion", w: 120, h: 80, ports: [port("pv", "pv", "left", 0.5, { multi: true, required: true }), port("bat", "dc", "bottom", 0.5, { multi: true, required: true }), port("com", "comm", "top", 0.5, { multi: true })], props: converter([num("nominal_dc_v", "V", 0, 1000), num("max_pv_voc_v", "V", 0, 1500), num("max_pv_w", "W", 0, 500000)]), defaults: { rated_w: 0, nominal_dc_v: 48, max_pv_voc_v: 0, max_pv_w: 0 }, solar: "inverter" },
  // ---- storage ----
  { kind: "battery-rack", category: "storage", w: 128, h: 80, ports: batteryPorts(true), props: bank(), defaults: BANK_DEFAULTS, solar: "battery" },
  { kind: "battery-bms", category: "storage", w: 128, h: 80, ports: batteryPorts(true), props: [...bank(), num("cells", "", 1, 64), choice("bms", ["ant", "jk", "daly", "jbd", "other"]), choice("chemistry", ["lifepo4", "nmc", "other"])], defaults: { ...BANK_DEFAULTS, cells: 16, bms: "ant", chemistry: "lifepo4" }, solar: "battery" },
  { kind: "battery-lead", category: "storage", w: 128, h: 72, ports: batteryPorts(false), props: [...bank(), choice("lead_type", ["agm", "gel", "flooded"])], defaults: { ...BANK_DEFAULTS, lead_type: "agm" } },
  // ---- control ----
  { kind: "solar-node", category: "control", w: 152, h: 72, ports: [port("net", "net", "left", 0.5), port("s1", "comm", "bottom", 0.2, { multi: true }), port("s2", "comm", "bottom", 0.4, { multi: true }), port("s3", "comm", "bottom", 0.6, { multi: true }), port("s4", "comm", "bottom", 0.8, { multi: true })], props: [text("node_id", 64), choice("variant", ["s3-wifi", "s3-eth"])], defaults: { node_id: "", variant: "s3-wifi" }, node: "solar" },
  { kind: "solar-screen", category: "control", w: 128, h: 80, ports: [port("net", "net", "left", 0.5)], props: [text("node_id", 64)], defaults: { node_id: "" }, node: "screen" },
  // a touch panel of another maker (a Cerbo GX, for instance): only a drawing, never tied to a node or to equipment of the server
  { kind: "panel-third", category: "control", w: 128, h: 80, ports: [port("net", "net", "left", 0.5), port("com", "comm", "bottom", 0.5, { multi: true })], props: [], defaults: {} },
  { kind: "server", category: "control", w: 128, h: 72, ports: [port("net", "net", "right", 0.5, { multi: true })], props: [], defaults: {} },
  // ---- protection and distribution ----
  { kind: "pv-isolator", category: "protection", w: 80, h: 56, ports: series("pv"), props: [rating()], defaults: { rating_a: 0 }, through: true },
  { kind: "pv-combiner", category: "protection", w: 80, h: 80, ports: [port("in", "pv", "left", 0.5, { multi: true, required: true }), port("out", "pv", "right", 0.5, { multi: true, required: true })], props: [rating()], defaults: { rating_a: 0 }, through: true },
  { kind: "dc-fuse", category: "protection", w: 80, h: 56, ports: series("dc"), props: [rating()], defaults: { rating_a: 0 }, through: true },
  { kind: "dc-breaker", category: "protection", w: 80, h: 56, ports: series("dc"), props: [rating()], defaults: { rating_a: 0 }, through: true },
  { kind: "ac-breaker", category: "protection", w: 80, h: 56, ports: series("ac"), props: [rating()], defaults: { rating_a: 0 }, through: true },
  { kind: "busbar-dc", category: "protection", w: 40, h: 160, ports: [port("a", "dc", "left", 0.5, { multi: true }), port("b", "dc", "right", 0.5, { multi: true }), port("t", "dc", "top", 0.5, { multi: true })], props: [rating()], defaults: { rating_a: 0 }, through: true },
  { kind: "busbar-ac", category: "protection", w: 40, h: 160, ports: [port("a", "ac", "left", 0.5, { multi: true }), port("b", "ac", "right", 0.5, { multi: true })], props: [rating()], defaults: { rating_a: 0 }, through: true },
  // ---- loads ----
  { kind: "load-ac", category: "load", w: 96, h: 64, ports: [port("in", "ac", "left", 0.5, { multi: true, required: true })], props: consumption(500000), defaults: { power_w: 0, hours_day: 0 } },
  { kind: "load-dc", category: "load", w: 96, h: 64, ports: [port("in", "dc", "left", 0.5, { multi: true, required: true })], props: consumption(100000), defaults: { power_w: 0, hours_day: 0 } },
];

/** What every element can say about itself: who made it and which model it is. */
const COMMON_PROPS: readonly PropDef[] = [text("manufacturer", 40), text("model", 40)];
export const KINDS: readonly KindDef[] = BASE_KINDS.map(def => ({ ...def, props: [...def.props, ...COMMON_PROPS], defaults: { manufacturer: "", model: "", ...def.defaults } }));

const BY_KIND = new Map(KINDS.map(def => [def.kind, def]));
export const kindDef = (kind: string): KindDef | undefined => BY_KIND.get(kind);
export const kindsIn = (category: Category): KindDef[] => KINDS.filter(def => def.category === category);

// ---- the document -----------------------------------------------------------------------------------------------------------------

/** What an element is tied to outside the drawing: a solar device the server knows, as `node/device`. */
export type Binding = { solar?: string };
export type Element = { id: string; kind: string; x: number; y: number; name: string; props: Props; bind?: Binding };
export type PortRef = { element: string; port: string };
/** `points`: where the cable goes between its two ports, chosen by the person; without them the route is made by itself. */
export type Wire = { id: string; from: PortRef; to: PortRef; points?: CablePoint[]; section_mm2?: number; length_m?: number; link?: Link; label?: string };
export type FrameColour = "cyan" | "amber" | "green" | "violet" | "rose" | "slate";
export type Frame = { id: string; name: string; x: number; y: number; w: number; h: number; colour: FrameColour };
/** `assumptions`: the figures of the estimate a person changed for this installation (see simulate.ts); the ones not here are the shipped ones. */
export type Design = { elements: Element[]; wires: Wire[]; frames: Frame[]; assumptions?: Record<string, number> };
export const EMPTY_DESIGN: Design = { elements: [], wires: [], frames: [] };

export const GRID = 20;
export const snap = (value: number, step = GRID): number => Math.round(value / step) * step;

export const portOf = (element: Element, portId: string): PortDef | undefined => kindDef(element.kind)?.ports.find(candidate => candidate.id === portId);

/** Where a port is and which side it looks out from, in the drawing's own units. */
export function portEnd(element: Element, portId: string): CableEnd | undefined {
  const def = kindDef(element.kind), found = portOf(element, portId);
  if (!def || !found) return undefined;
  const { side, at } = found;
  if (side === "left") return { x: element.x, y: element.y + def.h * at, side };
  if (side === "right") return { x: element.x + def.w, y: element.y + def.h * at, side };
  if (side === "top") return { x: element.x + def.w * at, y: element.y, side };
  return { x: element.x + def.w * at, y: element.y + def.h, side };
}

/** The two ends of a cable, or undefined when one of them is not there. */
export function wireEnds(design: Design, wire: Wire): { from: CableEnd; to: CableEnd } | undefined {
  const a = design.elements.find(element => element.id === wire.from.element), b = design.elements.find(element => element.id === wire.to.element);
  const from = a && portEnd(a, wire.from.port), to = b && portEnd(b, wire.to.port);
  return from && to ? { from, to } : undefined;
}

export function wireRoute(design: Design, wire: Wire): CablePoint[] {
  const ends = wireEnds(design, wire);
  return ends ? cableRoute(ends.from, ends.to, wire.points) : [];
}

export const wireDomain = (design: Design, wire: Wire): Domain | undefined => {
  const element = design.elements.find(item => item.id === wire.from.element);
  return element && portOf(element, wire.from.port)?.domain;
};

/** The rectangle that holds everything drawn (the cables' own points included), or undefined for an empty design. */
export function designBounds(design: Design): { minX: number; minY: number; maxX: number; maxY: number } | undefined {
  const xs: number[] = [], ys: number[] = [];
  for (const element of design.elements) { const def = kindDef(element.kind); if (def) { xs.push(element.x, element.x + def.w); ys.push(element.y, element.y + def.h + 28); } }
  for (const frame of design.frames) { xs.push(frame.x, frame.x + frame.w); ys.push(frame.y, frame.y + frame.h); }
  for (const wire of design.wires) for (const point of wire.points ?? []) { xs.push(point.x); ys.push(point.y); }
  return xs.length ? { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) } : undefined;
}

export const numberProp = (element: Element, key: string, fallback = 0): number => { const value = element.props[key]; return typeof value === "number" && Number.isFinite(value) ? value : fallback; };
export const textProp = (element: Element, key: string): string => { const value = element.props[key]; return typeof value === "string" ? value : ""; };

/** The peak power of an array: the panels of a string, times the strings, times the power of one. */
export const arrayPeakW = (element: Element): number => numberProp(element, "module_wp") * numberProp(element, "series", 1) * numberProp(element, "strings", 1);
/** The open-circuit voltage of a string: the panels in series add up. */
export const stringVoc = (element: Element): number => Math.round(numberProp(element, "voc_v") * numberProp(element, "series", 1) * 10) / 10;

/** The voltage and the capacity of the bank a battery element stands for. */
export const bankVolts = (element: Element): number => Math.round(numberProp(element, "nominal_v") * numberProp(element, "series", 1) * 10) / 10;
export const bankAh = (element: Element): number => numberProp(element, "capacity_ah") * numberProp(element, "parallel", 1);

/** A short line of the element's main figures, drawn under its name. */
export function summaryOf(element: Element): string {
  const parts: string[] = [];
  const add = (key: string, unit: string) => { const value = element.props[key]; if (value !== undefined && value !== "" && value !== 0) parts.push(`${value}${unit ? " " + unit : ""}`); };
  const def = kindDef(element.kind);
  if (element.kind === "pv-array") { const panels = numberProp(element, "series", 1) * numberProp(element, "strings", 1), peak = arrayPeakW(element); parts.push(`${numberProp(element, "strings", 1)} × ${numberProp(element, "series", 1)} = ${panels}`); if (peak) parts.push(`${peak} Wp`); }
  else if (def?.node) add("node_id", "");
  else if (def?.category === "storage") { if (bankVolts(element)) parts.push(`${bankVolts(element)} V`); if (bankAh(element)) parts.push(`${bankAh(element)} Ah`); }
  else if (def?.category === "conversion") { add("rated_w", "W"); add("parallel_group", ""); }
  else if (def?.category === "load") add("power_w", "W");
  else { add("rating_a", "A"); add("voltage_v", "V"); add("rated_w", "W"); }
  return parts.join(" · ");
}
