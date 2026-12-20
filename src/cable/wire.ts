/**
 * What every designer does with the cables of a design: where their ends are, the points a person gave them, and the single `bend` that designs saved before a cable could have several
 * points. A stored `bend` becomes its two corners when it is read; a route that is still no more than that is also written as `bend`, so that an older Studio keeps drawing it.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { CABLE_LIMIT, cleanPoints, shiftPoints, stubOf, type CableEnd, type CablePoint, type CableSide } from "./geometry";

type Ref = { element: string; port: string };
export type RoutedWire = { id: string; from: Ref; to: Ref; points?: CablePoint[] };
export type WireEnds = { from: CableEnd; to: CableEnd };

/** The two ends of a cable, or undefined when one of them is not there. `endOf` says where a port of an element is. */
export function endsOf<E extends { id: string }>(elements: readonly E[], wire: Pick<RoutedWire, "from" | "to">, endOf: (element: E, port: string) => CableEnd | undefined): WireEnds | undefined {
  const a = elements.find(element => element.id === wire.from.element), b = elements.find(element => element.id === wire.to.element);
  const from = a && endOf(a, wire.from.port), to = b && endOf(b, wire.to.port);
  return from && to ? { from, to } : undefined;
}

const sideways = (side: CableSide): boolean => side === "left" || side === "right";

/** The corners a stored `bend` stood for: the x of the vertical middle stretch between two ports that face sideways, the y of the horizontal one between two that face up or down. A wire that turns once had no `bend` to speak of. */
export function pointsFromBend(ends: WireEnds, bend: unknown): CablePoint[] | undefined {
  if (typeof bend !== "number" || !Number.isFinite(bend) || Math.abs(bend) > CABLE_LIMIT) return undefined;
  const across = sideways(ends.from.side);
  if (across !== sideways(ends.to.side)) return undefined;
  const a = stubOf(ends.from), b = stubOf(ends.to);
  return cleanPoints(across ? [{ x: bend, y: a.y }, { x: bend, y: b.y }] : [{ x: a.x, y: bend }, { x: b.x, y: bend }]);
}

/** The `bend` that draws exactly these points, or undefined when one number cannot say them. */
export function bendFromPoints(ends: WireEnds, points: readonly CablePoint[] | undefined): number | undefined {
  if (!points?.length) return undefined;
  const bend = sideways(ends.from.side) ? points[0].x : points[0].y;
  const same = pointsFromBend(ends, bend);
  return same && same.length === points.length && same.every((point, index) => Math.abs(point.x - points[index].x) < 0.5 && Math.abs(point.y - points[index].y) < 0.5) ? bend : undefined;
}

/** The points of a stored cable: its own, or the ones its old `bend` stood for. */
export const storedPoints = (ends: WireEnds | undefined, raw: { points?: unknown; bend?: unknown }): CablePoint[] | undefined =>
  cleanPoints(raw.points) ?? (ends ? pointsFromBend(ends, raw.bend) : undefined);

/** The cables as they are written to a document. */
export const documentWires = <W extends RoutedWire>(wires: readonly W[], ends: (wire: W) => WireEnds | undefined): Array<W & { bend?: number }> => wires.map(wire => {
  const found = wire.points ? ends(wire) : undefined, bend = found ? bendFromPoints(found, wire.points) : undefined;
  return bend === undefined ? wire : { ...wire, bend };
});

/** The route of a cable as the person left it; `undefined` (or no point) gives it back to the program. */
export function setWirePoints<D extends { wires: RoutedWire[] }>(design: D, id: string, points: readonly CablePoint[] | undefined): D {
  const clean = cleanPoints(points);
  return { ...design, wires: design.wires.map(wire => {
    if (wire.id !== id) return wire;
    const { points: _old, ...rest } = wire;
    void _old;
    return clean ? { ...wire, points: clean } : rest;
  }) };
}

/** A cable that joins two of the elements moved together keeps its shape: its points go along. */
export const shiftWires = <W extends RoutedWire>(wires: readonly W[], ids: readonly string[], dx: number, dy: number): W[] =>
  wires.map(wire => wire.points && ids.includes(wire.from.element) && ids.includes(wire.to.element) ? { ...wire, points: shiftPoints(wire.points, dx, dy) } : wire);
