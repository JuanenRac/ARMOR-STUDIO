/**
 * The solar design as one document the server keeps for every browser: what goes into it, and how one that came back (or was imported from a file) is checked and cleaned before it
 * replaces what is on the screen. Nothing here trusts what it is given: unknown kinds, ports that do not exist, numbers outside what a property allows and cables the rules do not allow are
 * dropped. Kept apart from React so it is unit-tested.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { cleanPoints } from "../cable/geometry";
import { cleanProp } from "../electrical/ops";
import { kindDef, linksOf, wireDomain, type Design, type Element, type Frame, type FrameColour, type Link, type PortRef, type Props, type Wire } from "./model";
import { BINDING, canConnect, LIMITS } from "./ops";

export const SOLAR_SCHEMA = "armor-studio/solar/1";
const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const COLOURS: readonly FrameColour[] = ["cyan", "amber", "green", "violet", "rose", "slate"];
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const coordinate = (value: unknown): number | undefined => finite(value) ? Math.min(100000, Math.max(-100000, Math.round(value * 100) / 100)) : undefined;

export const buildSolarDoc = (design: Design): Record<string, unknown> => ({ schema: SOLAR_SCHEMA, elements: design.elements, wires: design.wires, frames: design.frames, ...(design.assumptions ? { assumptions: design.assumptions } : {}) });

/** A stable text of the design, to tell whether it changed since it was last saved. */
export const solarKey = (design: Design): string => JSON.stringify(buildSolarDoc(design), (_key, value: unknown) =>
  isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)) : value);

function cleanElement(value: unknown): Element | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || !ID.test(value.id) || typeof value.kind !== "string") return undefined;
  const def = kindDef(value.kind), x = coordinate(value.x), y = coordinate(value.y);
  if (!def || x === undefined || y === undefined) return undefined;
  const given = isRecord(value.props) ? value.props : {};
  const props: Props = { ...def.defaults };
  for (const prop of def.props) { const clean = cleanProp(prop, given[prop.key]); if (clean !== undefined) props[prop.key] = clean; }
  const element: Element = { id: value.id, kind: value.kind, x, y, name: typeof value.name === "string" ? value.name.slice(0, 60) : "", props };
  if (def.solar && isRecord(value.bind) && typeof value.bind.solar === "string" && BINDING.test(value.bind.solar)) element.bind = { solar: value.bind.solar };
  return element;
}

/** A design from a stored or imported document; undefined when it is not one at all (another designer's document is not one either). */
export function parseSolarDoc(document: unknown): Design | undefined {
  if (!isRecord(document) || !Array.isArray(document.elements) || !Array.isArray(document.wires)) return undefined;
  if (document.schema !== undefined && document.schema !== SOLAR_SCHEMA) return undefined;
  const elements: Element[] = [], known = new Set<string>();
  for (const raw of document.elements.slice(0, LIMITS.elements)) {
    const element = cleanElement(raw);
    if (element && !known.has(element.id)) { elements.push(element); known.add(element.id); }
  }
  let design: Design = { elements, wires: [], frames: [] };
  const wireIds = new Set<string>();
  const ref = (value: unknown): PortRef | undefined => isRecord(value) && typeof value.element === "string" && typeof value.port === "string" ? { element: value.element, port: value.port } : undefined;
  for (const raw of document.wires.slice(0, LIMITS.wires)) {
    if (!isRecord(raw) || typeof raw.id !== "string" || !ID.test(raw.id) || wireIds.has(raw.id)) continue;
    const from = ref(raw.from), to = ref(raw.to);
    if (!from || !to || canConnect(design, from, to) !== undefined) continue;
    const wire: Wire = { id: raw.id, from, to };
    const points = cleanPoints(raw.points);
    if (points) wire.points = points;
    if (finite(raw.section_mm2) && raw.section_mm2 >= 0.1 && raw.section_mm2 <= 400) wire.section_mm2 = raw.section_mm2;
    if (finite(raw.length_m) && raw.length_m >= 0 && raw.length_m <= 5000) wire.length_m = raw.length_m;
    if (typeof raw.link === "string" && (linksOf(wireDomain(design, wire)!) as readonly string[]).includes(raw.link)) wire.link = raw.link as Link;
    if (typeof raw.label === "string" && raw.label) wire.label = raw.label.slice(0, 40);
    design = { ...design, wires: [...design.wires, wire] };
    wireIds.add(raw.id);
  }
  const frames: Frame[] = [], frameIds = new Set<string>();
  for (const raw of Array.isArray(document.frames) ? document.frames.slice(0, LIMITS.frames) : []) {
    if (!isRecord(raw) || typeof raw.id !== "string" || !ID.test(raw.id) || frameIds.has(raw.id)) continue;
    const x = coordinate(raw.x), y = coordinate(raw.y), w = coordinate(raw.w), h = coordinate(raw.h);
    if (x === undefined || y === undefined || w === undefined || h === undefined || w < 40 || h < 40 || w > 20000 || h > 20000) continue;
    const colour = COLOURS.includes(raw.colour as FrameColour) ? raw.colour as FrameColour : "amber";
    frames.push({ id: raw.id, name: typeof raw.name === "string" ? raw.name.slice(0, 60) : "", x, y, w, h, colour }); frameIds.add(raw.id);
  }
  const assumptions: Record<string, number> = {};
  if (isRecord(document.assumptions)) for (const [key, value] of Object.entries(document.assumptions).slice(0, 32)) if (/^[a-z][a-z0-9_]{0,31}$/.test(key) && finite(value) && value >= 0 && value <= 1000) assumptions[key] = value;
  return { ...design, frames, ...(Object.keys(assumptions).length ? { assumptions } : {}) };
}

/** A stored document over the current design: it replaces it when it is a design, and leaves it alone otherwise. */
export function applySolarDoc(document: unknown, current: Design): Design {
  return parseSolarDoc(document) ?? current;
}
