/**
 * Solar Designer operations: every edit the designer makes, as a pure function from one design to the next, so they are testable and the undo history is simply the list of designs.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { cleanPoints, shiftPoints, type CablePoint } from "../cable/geometry";
import { nextId } from "../designer/ops";
import { cleanProp } from "../electrical/ops";
import { GRID, kindDef, linksOf, portOf, snap, wireDomain, type Binding, type Design, type Element, type Frame, type FrameColour, type Link, type PortRef, type Wire } from "./model";

export const LIMITS = { elements: 300, wires: 600, frames: 40 } as const;
const clampNumber = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
export const BINDING = /^[a-z0-9][a-z0-9_-]{0,63}\/[a-z0-9][a-z0-9_-]{0,31}$/;

export function addElement(design: Design, kind: string, x: number, y: number, name = ""): { design: Design; id: string } | undefined {
  const def = kindDef(kind);
  if (!def || design.elements.length >= LIMITS.elements) return undefined;
  const id = nextId(kind, design.elements.map(element => element.id));
  const element: Element = { id, kind, x: snap(x), y: snap(y), name: name.slice(0, 60), props: { ...def.defaults } };
  return { design: { ...design, elements: [...design.elements, element] }, id };
}

const change = (design: Design, id: string, make: (element: Element) => Element): Design => ({ ...design, elements: design.elements.map(element => element.id === id ? make(element) : element) });

export const moveElement = (design: Design, id: string, x: number, y: number): Design => change(design, id, element => ({ ...element, x: snap(x), y: snap(y) }));
export const renameElement = (design: Design, id: string, name: string): Design => change(design, id, element => ({ ...element, name: name.slice(0, 60) }));

/** Move a group of elements by the same amount; a cable that joins two of them keeps its shape (its points go along). */
export function nudgeElements(design: Design, ids: readonly string[], dx: number, dy: number): Design {
  return {
    ...design,
    elements: design.elements.map(element => ids.includes(element.id) ? { ...element, x: element.x + dx, y: element.y + dy } : element),
    wires: design.wires.map(wire => wire.points && ids.includes(wire.from.element) && ids.includes(wire.to.element) ? { ...wire, points: shiftPoints(wire.points, dx, dy) } : wire),
  };
}

/** Set one property of an element; a value the property does not allow leaves it as it was. */
export function setProp(design: Design, id: string, key: string, value: unknown): Design {
  const element = design.elements.find(item => item.id === id), def = element && kindDef(element.kind)?.props.find(prop => prop.key === key);
  if (!element || !def) return design;
  const clean = cleanProp(def, value);
  return clean === undefined ? design : change(design, id, item => ({ ...item, props: { ...item.props, [key]: clean } }));
}

/** Tie an element to a solar device of the server (`node/device`), or untie it. An element that cannot be tied is left alone. */
export function setBinding(design: Design, id: string, bind: Binding | undefined): Design {
  return change(design, id, element => {
    const { bind: _old, ...rest } = element;
    void _old;
    return kindDef(element.kind)?.solar && bind?.solar && BINDING.test(bind.solar) ? { ...rest, bind: { solar: bind.solar } } : rest;
  });
}

export function removeElement(design: Design, id: string): Design {
  return { ...design, elements: design.elements.filter(element => element.id !== id), wires: design.wires.filter(wire => wire.from.element !== id && wire.to.element !== id) };
}

export function duplicateElement(design: Design, id: string): { design: Design; id: string } | undefined {
  const source = design.elements.find(element => element.id === id);
  if (!source || design.elements.length >= LIMITS.elements) return undefined;
  const copyId = nextId(source.kind, design.elements.map(element => element.id));
  const copy: Element = { ...source, id: copyId, x: source.x + GRID * 2, y: source.y + GRID * 2, props: { ...source.props } };
  delete copy.bind;   // two elements are never the same equipment
  if (kindDef(copy.kind)?.node) copy.props.node_id = "";
  return { design: { ...design, elements: [...design.elements, copy] }, id: copyId };
}

// ---- cables ------------------------------------------------------------------------------------------------------------------------

export type ConnectError = "unknown_port" | "same_element" | "domain" | "comm_pair" | "net_pair" | "exists" | "busy" | "too_many";

const samePort = (a: PortRef, b: PortRef): boolean => a.element === b.element && a.port === b.port;

/** A data cable joins a node or a third-party panel to a piece of equipment, an inverter to a battery (the link of its management system) or two batteries; never two nodes or two inverters. */
function commPair(a: Element, b: Element): boolean {
  const role = (element: Element): "node" | "panel" | "converter" | "battery" | "other" => {
    const def = kindDef(element.kind);
    return def?.node ? "node" : element.kind === "panel-third" ? "panel" : def?.category === "conversion" ? "converter" : def?.category === "storage" ? "battery" : "other";
  };
  const pair = [role(a), role(b)].sort().join("+");
  return pair === "converter+node" || pair === "battery+node" || pair === "battery+converter" || pair === "battery+battery" || pair === "converter+panel" || pair === "battery+panel";
}

/** Can these two ports be joined? The reason when they cannot. */
export function canConnect(design: Design, from: PortRef, to: PortRef): ConnectError | undefined {
  const a = design.elements.find(element => element.id === from.element), b = design.elements.find(element => element.id === to.element);
  const pa = a && portOf(a, from.port), pb = b && portOf(b, to.port);
  if (!a || !b || !pa || !pb) return "unknown_port";
  if (a.id === b.id) return "same_element";
  if (pa.domain !== pb.domain) return "domain";
  if (pa.domain === "comm" && !commPair(a, b)) return "comm_pair";
  if (pa.domain === "net" && (a.kind === "server") === (b.kind === "server")) return "net_pair";
  if (design.wires.some(wire => (samePort(wire.from, from) && samePort(wire.to, to)) || (samePort(wire.from, to) && samePort(wire.to, from)))) return "exists";
  const used = (ref: PortRef) => design.wires.some(wire => samePort(wire.from, ref) || samePort(wire.to, ref));
  if ((!pa.multi && used(from)) || (!pb.multi && used(to))) return "busy";
  if (design.wires.length >= LIMITS.wires) return "too_many";
  return undefined;
}

export function connect(design: Design, from: PortRef, to: PortRef): { ok: true; design: Design; id: string } | { ok: false; error: ConnectError } {
  const error = canConnect(design, from, to);
  if (error) return { ok: false, error };
  const id = nextId("wire", design.wires.map(wire => wire.id));
  return { ok: true, design: { ...design, wires: [...design.wires, { id, from, to }] }, id };
}

export function removeWire(design: Design, id: string): Design { return { ...design, wires: design.wires.filter(wire => wire.id !== id) }; }

/** The route of a cable as the person left it; `undefined` (or no point) gives it back to the program. */
export function setWirePoints(design: Design, id: string, points: readonly CablePoint[] | undefined): Design {
  const clean = cleanPoints(points);
  return { ...design, wires: design.wires.map(wire => {
    if (wire.id !== id) return wire;
    const { points: _old, ...rest } = wire;
    void _old;
    return clean ? { ...rest, points: clean } : rest;
  }) };
}

export function updateWire(design: Design, id: string, patch: { section_mm2?: number | null; length_m?: number | null; link?: Link | ""; label?: string }): Design {
  const found = design.wires.find(wire => wire.id === id);
  if (!found) return design;
  const allowed = linksOf(wireDomain(design, found) ?? "ac");
  return { ...design, wires: design.wires.map(wire => {
    if (wire.id !== id) return wire;
    const next: Wire = { ...wire };
    if (patch.section_mm2 !== undefined) { if (patch.section_mm2 === null) delete next.section_mm2; else next.section_mm2 = clampNumber(patch.section_mm2, 0.1, 400); }
    if (patch.length_m !== undefined) { if (patch.length_m === null) delete next.length_m; else next.length_m = clampNumber(patch.length_m, 0, 5000); }
    if (patch.link !== undefined) { if (patch.link === "") delete next.link; else if (allowed.includes(patch.link)) next.link = patch.link; }
    if (patch.label !== undefined) { if (patch.label === "") delete next.label; else next.label = patch.label.slice(0, 40); }
    return next;
  }) };
}

// ---- frames ------------------------------------------------------------------------------------------------------------------------

export function addFrame(design: Design, x: number, y: number, w = 320, h = 200, name = ""): { design: Design; id: string } | undefined {
  if (design.frames.length >= LIMITS.frames) return undefined;
  const id = nextId("frame", design.frames.map(frame => frame.id));
  const frame: Frame = { id, name: name.slice(0, 60), x: snap(x), y: snap(y), w: Math.max(80, snap(w)), h: Math.max(60, snap(h)), colour: "amber" };
  return { design: { ...design, frames: [...design.frames, frame] }, id };
}
export function updateFrame(design: Design, id: string, patch: Partial<Pick<Frame, "name" | "x" | "y" | "w" | "h" | "colour">>): Design {
  return { ...design, frames: design.frames.map(frame => {
    if (frame.id !== id) return frame;
    const next: Frame = { ...frame };
    if (patch.name !== undefined) next.name = patch.name.slice(0, 60);
    if (patch.x !== undefined) next.x = snap(patch.x);
    if (patch.y !== undefined) next.y = snap(patch.y);
    if (patch.w !== undefined) next.w = Math.max(80, snap(patch.w));
    if (patch.h !== undefined) next.h = Math.max(60, snap(patch.h));
    if (patch.colour !== undefined) next.colour = patch.colour as FrameColour;
    return next;
  }) };
}
export function removeFrame(design: Design, id: string): Design { return { ...design, frames: design.frames.filter(frame => frame.id !== id) }; }

/** The elements whose box lies inside a frame (so moving the frame can carry them along). */
export function elementsInFrame(design: Design, frame: Frame): string[] {
  return design.elements.filter(element => { const def = kindDef(element.kind); return def && element.x >= frame.x && element.y >= frame.y && element.x + def.w <= frame.x + frame.w && element.y + def.h <= frame.y + frame.h; }).map(element => element.id);
}
