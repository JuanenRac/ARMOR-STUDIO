/**
 * How the solar drawing is tied to the rest of A.R.M.O.R., apart from React: what the server says of the equipment an element stands for (its reading, whether it is old, its open
 * alarms), what is declared and not drawn yet, the panels drawn on the roofs of the site and where else, in the other designers, the same node or equipment appears. Everything here only
 * reads.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { RoofItem } from "../domain";
import type { Design as ElectricalDesign } from "../electrical/model";
import type { Design as AlarmDesign } from "../alarm/model";
import type { Design as NetworkDesign } from "../network/model";
import type { SolarDeviceView, SolarKind, SolarRegistration } from "../solarModel";
import { kindDef, linksOf, textProp, type Design, type Element, type Link } from "./model";
import { addElement, connect, setBinding, setProp, updateWire } from "./ops";

export type Equipment = { key: string; node: string; device: string; kind: SolarKind; name: string; model: string; connection: string; reporting: boolean };

/** Every piece of solar equipment the server knows: what is declared and what reports without having been declared. */
export function knownEquipment(devices: readonly SolarDeviceView[], waiting: readonly SolarRegistration[]): Equipment[] {
  const found = new Map<string, Equipment>();
  const add = (item: SolarRegistration, reporting: boolean) => found.set(`${item.node_id}/${item.device}`, { key: `${item.node_id}/${item.device}`, node: item.node_id, device: item.device, kind: item.kind, name: item.name || item.device, model: item.model, connection: item.connection, reporting });
  for (const item of waiting) add(item, false);
  for (const view of devices) add(view.registered ?? { node_id: view.node_id, device: view.device, kind: view.kind, name: view.device, model: "", connection: "", notes: "", created_at: "" }, true);
  return [...found.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** The equipment no element of the drawing stands for. */
export function missingEquipment(design: Design, known: readonly Equipment[]): Equipment[] {
  const drawn = new Set(design.elements.map(element => element.bind?.solar).filter(Boolean));
  return known.filter(item => !drawn.has(item.key));
}

const batteryKind = (model: string): string => (/^(ant|daly|jbd|jk)/i.test(model) ? "battery-bms" : /^lead/i.test(model) ? "battery-lead" : "battery-rack");
const LINK_OF: Record<string, Link> = { rs232: "rs232", rs485: "rs485", usb: "usb", can: "can", wifi: "wifi" };

/**
 * Draws the equipment given: one element for each, tied to it, beside the others, with the node that reads it (drawn once) and the data cable between them. What the drawing has already
 * is left as it is. Answers how many pieces of equipment were added.
 */
export function addEquipment(design: Design, items: readonly Equipment[], words: { node: string }): { design: Design; added: number } {
  let next = design, added = 0;
  const bottom = () => next.elements.reduce((most, element) => Math.max(most, element.y + (kindDef(element.kind)?.h ?? 0)), 0);
  let top = next.elements.length ? bottom() + 80 : 40, column = 0;
  for (const item of missingEquipment(design, items)) {
    let node = next.elements.find(element => element.kind === "solar-node" && textProp(element, "node_id") === item.node);
    if (!node) {
      const placed = addElement(next, "solar-node", 40 + column * 220, top, `${words.node} ${item.node}`);
      if (!placed) break;
      next = setProp(placed.design, placed.id, "node_id", item.node);
      node = next.elements.find(element => element.id === placed.id)!;
      column += 1;
    }
    const mine = next.wires.filter(wire => wire.from.element === node.id || wire.to.element === node.id).length;
    const kind = item.kind === "inverter" ? "inverter-hybrid" : batteryKind(item.model);
    const placed = addElement(next, kind, node.x + (mine % 4) * 40 + Math.floor(mine / 4) * 180, node.y + 180 + (mine % 4) * 140, item.name);
    if (!placed) break;
    next = setBinding(placed.design, placed.id, { solar: item.key });
    if (item.model) next = setProp(next, placed.id, "model", item.model);
    added += 1;
    if (kindDef(kind)?.ports.some(port => port.id === "com")) {
      const joined = connect(next, { element: node.id, port: `s${(mine % 4) + 1}` }, { element: placed.id, port: "com" });
      if (joined.ok) {
        const link = LINK_OF[item.connection];
        next = link && linksOf("comm").includes(link) ? updateWire(joined.design, joined.id, { link }) : joined.design;
      }
    }
    top = Math.max(top, node.y);
  }
  return { design: next, added };
}

/** The solar panels drawn on the roofs of the site: how many, and their power when the site design says it. */
export function roofPanels(roofItems: readonly RoofItem[]): { groups: number; panels: number; watts: number; moduleWp: number } {
  let groups = 0, panels = 0, watts = 0, rated = 0;
  for (const item of roofItems) {
    if (item.kind !== "solar") continue;
    const count = Math.max(1, Math.round(item.count ?? 1));
    groups += 1; panels += count;
    if (item.watts && item.watts > 0) { watts += item.watts * count; rated += count; }
  }
  return { groups, panels, watts, moduleWp: rated ? Math.round(watts / rated) : 0 };
}

/** Draws the panels of the roofs as one array, with all of them in one string for the person to arrange. */
export function addRoofArray(design: Design, roofItems: readonly RoofItem[], name: string): { design: Design; id: string } | undefined {
  const found = roofPanels(roofItems);
  if (!found.panels) return undefined;
  const bottom = design.elements.reduce((most, element) => Math.max(most, element.y + (kindDef(element.kind)?.h ?? 0)), 0);
  const placed = addElement(design, "pv-array", 40, design.elements.length ? bottom + 80 : 40, name);
  if (!placed) return undefined;
  // equal strings of at most 60 panels that add up to the count, as few as can be; when no such split keeps 10 panels a string, the rest goes in a second array
  const fewest = Math.ceil(found.panels / 60);
  let strings = fewest;
  while (found.panels % strings && found.panels / (strings + 1) >= 10) strings += 1;
  if (found.panels % strings) strings = fewest;
  const series = Math.floor(found.panels / strings), rest = found.panels - series * strings;
  let next = setProp(placed.design, placed.id, "series", series);
  next = setProp(next, placed.id, "strings", strings);
  next = setProp(next, placed.id, "module_wp", found.moduleWp);
  const other = rest ? addElement(next, "pv-array", 260, design.elements.length ? bottom + 80 : 40, `${name} 2`) : undefined;
  if (other) next = setProp(setProp(setProp(other.design, other.id, "series", rest), other.id, "strings", 1), other.id, "module_wp", found.moduleWp);
  return { design: next, id: placed.id };
}

// ---- the same thing in the other designers ---------------------------------------------------------------------------------------

export type OtherDesigns = { electrical?: ElectricalDesign; network?: NetworkDesign; alarm?: AlarmDesign };
export type CrossReference = { view: "electricalDesigner" | "networkDesigner" | "alarmDesigner"; names: string[] };

/** The node an element stands for or is tied to. */
export const nodeOfElement = (element: Element): string => (kindDef(element.kind)?.node ? textProp(element, "node_id") : element.bind?.solar?.split("/")[0] ?? "");

/** Where else the equipment or the node of an element is drawn. */
export function crossReferences(element: Element, others: OtherDesigns): CrossReference[] {
  const node = nodeOfElement(element), key = element.bind?.solar;
  if (!node && !key) return [];
  const found: CrossReference[] = [];
  const add = (view: CrossReference["view"], names: string[]) => { if (names.length) found.push({ view, names }); };
  const nodeId = (value: unknown): boolean => Boolean(node) && value === node;
  add("electricalDesigner", (others.electrical?.elements ?? []).filter(item => (key && item.bind?.solar === key) || nodeId(item.props.node_id) || (!key && nodeId(item.bind?.node))).map(item => item.name || item.id));
  add("networkDesigner", (others.network?.elements ?? []).filter(item => nodeId(item.props.node_id)).map(item => item.name || item.id));
  add("alarmDesigner", (others.alarm?.elements ?? []).filter(item => nodeId(item.props.node_id) || nodeId(item.bind?.node)).map(item => item.name || item.id));
  return found;
}

// ---- what the server says of an element ------------------------------------------------------------------------------------------

export type AlarmLike = { source: { type: string; id: string }; code: string; cleared_at?: string; severity?: string };
export type NodeHealthLike = { node_id: string; family: string; stale: boolean; firmware?: string };

export type Live =
  | { type: "equipment"; found: SolarDeviceView | undefined; declared: boolean; alarms: AlarmLike[] }
  | { type: "node"; health: NodeHealthLike | undefined; reads: number; stale: boolean; seen: boolean; alarms: AlarmLike[] };

/** What the server knows of what an element stands for; undefined for an element tied to nothing. An alarm that has ended is not given. */
export function liveOf(element: Element, data: { devices: readonly SolarDeviceView[]; waiting: readonly SolarRegistration[]; health: readonly NodeHealthLike[]; alarms: readonly AlarmLike[] }): Live | undefined {
  const def = kindDef(element.kind);
  const open = data.alarms.filter(alarm => !alarm.cleared_at);
  if (def?.node) {
    const id = textProp(element, "node_id");
    if (!id) return undefined;
    const health = data.health.find(item => item.node_id === id && (def.node === "screen" ? item.family === "hmi" : item.family === "solar"));
    const devices = data.devices.filter(item => item.node_id === id);
    return {
      type: "node", health, reads: devices.length, seen: Boolean(health) || devices.length > 0,
      stale: health ? health.stale : devices.length > 0 && devices.every(item => item.stale),
      alarms: open.filter(alarm => (alarm.source.type === "node" && alarm.source.id === id) || (alarm.source.type === "solar" && alarm.source.id.startsWith(`${id}/`))),
    };
  }
  const key = element.bind?.solar;
  if (!key) return undefined;
  const found = data.devices.find(item => `${item.node_id}/${item.device}` === key);
  return {
    type: "equipment", found, declared: Boolean(found?.registered) || data.waiting.some(item => `${item.node_id}/${item.device}` === key),
    alarms: open.filter(alarm => alarm.source.type === "solar" && alarm.source.id === key),
  };
}
