/**
 * What can be said of a solar drawing by reading it: ports left unconnected, strings with more voltage than their inverter takes, batteries of another voltage than what charges them,
 * inverters wrongly put in parallel and data cables that do not match who reads what. It is help while drawing, not a project check: the makers' manuals and an installer decide.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { arrayPeakW, bankAh, bankVolts, kindDef, numberProp, stringVoc, textProp, wireDomain, type Design, type Domain, type Element } from "./model";

export type IssueCode = "open_port" | "pv_voc" | "pv_power" | "dc_voltage" | "parallel_kind" | "parallel_model" | "parallel_group" | "parallel_missing" | "parallel_ac" | "node_id" | "node_other" | "not_bound" | "duplicate_bind";
export type Issue = { level: "error" | "warn" | "info"; code: IssueCode; element?: string; wire?: string; args: Array<string | number> };
export type Totals = { elements: number; wires: number; panels: number; pv_wp: number; inverters: number; inverter_w: number; batteries: number; battery_kwh: number };

/** How much more panel power than the inverter says it takes is worth a warning. */
export const PV_OVERSIZE = 1.3;
/** How far apart the voltage of a battery and of what it feeds may be (a "48 V" LiFePO4 battery is 51.2 V). */
export const DC_TOLERANCE = 0.15;

const nameOf = (element: Element): string => element.name || element.id;

/** The elements a line reaches from a port, going on through protections and busbars. */
export function reach(design: Design, element: string, port: string, domain: Domain): Element[] {
  const byId = new Map(design.elements.map(item => [item.id, item]));
  const seen = new Set<string>([element]), found: Element[] = [];
  const queue: Array<{ element: string; port?: string }> = [{ element, port }];
  while (queue.length) {
    const at = queue.shift()!;
    for (const wire of design.wires) {
      if (wireDomain(design, wire) !== domain) continue;
      for (const [near, far] of [[wire.from, wire.to], [wire.to, wire.from]]) {
        if (near.element !== at.element || (at.port !== undefined && near.port !== at.port) || seen.has(far.element)) continue;
        const other = byId.get(far.element);
        if (!other) continue;
        seen.add(far.element);
        if (kindDef(other.kind)?.through) queue.push({ element: other.id }); else found.push(other);
      }
    }
  }
  return found;
}

export function analyse(design: Design): { issues: Issue[]; totals: Totals } {
  const issues: Issue[] = [];
  const of = (test: (element: Element) => boolean) => design.elements.filter(test);
  const connected = new Set<string>();
  for (const wire of design.wires) { connected.add(`${wire.from.element}/${wire.from.port}`); connected.add(`${wire.to.element}/${wire.to.port}`); }

  for (const element of design.elements) {
    const open = kindDef(element.kind)?.ports.filter(port => port.required && !connected.has(`${element.id}/${port.id}`)) ?? [];
    if (open.length) issues.push({ level: "warn", code: "open_port", element: element.id, args: [nameOf(element), open.map(port => port.domain.toUpperCase()).join(", ")] });
  }

  // ---- the panels against what takes them ----
  const converters = of(element => kindDef(element.kind)?.category === "conversion");
  for (const converter of converters) {
    if (!kindDef(converter.kind)?.ports.some(port => port.id === "pv")) continue;
    const arrays = reach(design, converter.id, "pv", "pv").filter(item => item.kind === "pv-array");
    const limit = numberProp(converter, "max_pv_voc_v"), maxW = numberProp(converter, "max_pv_w");
    for (const array of arrays) {
      const voc = stringVoc(array);
      if (limit > 0 && voc > limit) issues.push({ level: "error", code: "pv_voc", element: array.id, args: [nameOf(array), voc, nameOf(converter), limit] });
    }
    const peak = arrays.reduce((sum, array) => sum + arrayPeakW(array), 0);
    if (maxW > 0 && peak > maxW * PV_OVERSIZE) issues.push({ level: "warn", code: "pv_power", element: converter.id, args: [nameOf(converter), peak, maxW] });
  }

  // ---- the voltage of the batteries against what charges and uses them ----
  for (const converter of converters) {
    const nominal = numberProp(converter, "nominal_dc_v");
    if (!nominal) continue;
    for (const battery of reach(design, converter.id, "bat", "dc")) {
      const volts = bankVolts(battery);
      if (kindDef(battery.kind)?.category === "storage" && volts > 0 && Math.abs(volts - nominal) > nominal * DC_TOLERANCE) issues.push({ level: "error", code: "dc_voltage", element: battery.id, args: [nameOf(battery), volts, nameOf(converter), nominal] });
    }
  }

  // ---- inverters in parallel ----
  const parallelOf = new Map<string, Element[]>();
  for (const inverter of of(element => Boolean(kindDef(element.kind)?.ports.some(port => port.domain === "parallel")))) parallelOf.set(inverter.id, reach(design, inverter.id, "par", "parallel"));
  const done = new Set<string>();
  for (const [id, direct] of parallelOf) {
    const first = design.elements.find(element => element.id === id)!;
    if (direct.length === 0) { if (textProp(first, "parallel_group")) issues.push({ level: "warn", code: "parallel_missing", element: id, args: [nameOf(first), textProp(first, "parallel_group")] }); continue; }
    if (done.has(id)) continue;
    const group: Element[] = [first];
    done.add(id);
    for (let index = 0; index < group.length; index += 1) for (const other of parallelOf.get(group[index].id) ?? []) if (!done.has(other.id)) { done.add(other.id); group.push(other); }
    const outputs = new Set(reach(design, first.id, "acout", "ac").map(item => item.id));
    for (const other of group.slice(1)) {
      const pair = [nameOf(first), nameOf(other)];
      if (other.kind !== first.kind || numberProp(other, "nominal_dc_v") !== numberProp(first, "nominal_dc_v")) issues.push({ level: "error", code: "parallel_kind", element: other.id, args: pair });
      else if (textProp(other, "model") !== textProp(first, "model") || textProp(other, "manufacturer") !== textProp(first, "manufacturer") || numberProp(other, "rated_w") !== numberProp(first, "rated_w")) issues.push({ level: "warn", code: "parallel_model", element: other.id, args: pair });
      if (textProp(other, "parallel_group") !== textProp(first, "parallel_group")) issues.push({ level: "warn", code: "parallel_group", element: other.id, args: pair });
      // the outputs meet when one reaches the other, or both reach the same thing
      const reached = reach(design, other.id, "acout", "ac");
      if (!outputs.has(other.id) && !reached.some(item => outputs.has(item.id)) && !sharedThrough(design, first.id, other.id)) issues.push({ level: "warn", code: "parallel_ac", element: other.id, args: pair });
    }
  }

  // ---- who reads what ----
  const bound = new Map<string, Element>();
  for (const element of design.elements) {
    const def = kindDef(element.kind)!, key = element.bind?.solar;
    if (def.node && !textProp(element, "node_id")) issues.push({ level: "info", code: "node_id", element: element.id, args: [nameOf(element)] });
    if (key) {
      const before = bound.get(key);
      if (before) issues.push({ level: "warn", code: "duplicate_bind", element: element.id, args: [nameOf(element), nameOf(before), key] });
      else bound.set(key, element);
    }
  }
  for (const wire of design.wires) {
    if (wireDomain(design, wire) !== "comm") continue;
    const ends = [wire.from.element, wire.to.element].map(id => design.elements.find(element => element.id === id)!);
    const node = ends.find(element => kindDef(element.kind)?.node), equipment = ends.find(element => element !== node);
    if (!node || !equipment) continue;
    const key = equipment.bind?.solar, id = textProp(node, "node_id");
    if (!key) issues.push({ level: "info", code: "not_bound", element: equipment.id, args: [nameOf(equipment)] });
    else if (id && key.split("/")[0] !== id) issues.push({ level: "warn", code: "node_other", wire: wire.id, element: equipment.id, args: [nameOf(equipment), key.split("/")[0], id] });
  }

  const arrays = of(element => element.kind === "pv-array");
  const inverters = of(element => element.kind.startsWith("inverter-"));
  const batteries = of(element => kindDef(element.kind)?.category === "storage");
  const order = { error: 0, warn: 1, info: 2 } as const;
  return {
    issues: issues.sort((a, b) => order[a.level] - order[b.level]),
    totals: {
      elements: design.elements.length, wires: design.wires.length,
      panels: arrays.reduce((sum, array) => sum + numberProp(array, "series", 1) * numberProp(array, "strings", 1), 0),
      pv_wp: arrays.reduce((sum, array) => sum + arrayPeakW(array), 0),
      inverters: inverters.length, inverter_w: inverters.reduce((sum, item) => sum + numberProp(item, "rated_w"), 0),
      batteries: batteries.length, battery_kwh: batteries.reduce((sum, item) => sum + bankVolts(item) * bankAh(item), 0) / 1000,
    },
  };
}

/** Whether the AC outputs of two inverters meet on a busbar or a protection (which `reach` goes through without naming it). */
function sharedThrough(design: Design, first: string, second: string): boolean {
  const walk = (start: string): Set<string> => {
    const passed = new Set<string>(), queue: Array<{ element: string; port?: string }> = [{ element: start, port: "acout" }];
    while (queue.length) {
      const at = queue.shift()!;
      for (const wire of design.wires) {
        if (wireDomain(design, wire) !== "ac") continue;
        for (const [near, far] of [[wire.from, wire.to], [wire.to, wire.from]]) {
          if (near.element !== at.element || (at.port !== undefined && near.port !== at.port) || passed.has(far.element)) continue;
          const other = design.elements.find(item => item.id === far.element);
          if (other && kindDef(other.kind)?.through) { passed.add(other.id); queue.push({ element: other.id }); }
        }
      }
    }
    return passed;
  };
  const one = walk(first);
  return [...walk(second)].some(id => one.has(id));
}
