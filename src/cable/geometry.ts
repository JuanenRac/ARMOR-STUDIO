/**
 * The route of a cable between two ports, apart from React so it is unit-tested and any designer can use it. With no points of its own a cable runs by itself in right angles; a person
 * gives it as many points as they like (drag the middle of a stretch to make one, drag a point to move it, remove it), and those places of the drawing are kept with the design: the ends
 * follow the elements when they move, the points stay where they were put.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
export type CablePoint = { x: number; y: number };
export type CableSide = "left" | "right" | "top" | "bottom";
/** One end of a cable: where its port is and the side of the element it looks out from. */
export type CableEnd = CablePoint & { side: CableSide };
/** A handle of a chosen cable: `point` moves the point `index`; `add` makes a new point at position `index` of the list when it is dragged. */
export type CableHandle = { kind: "point" | "add"; index: number; x: number; y: number };

export const CABLE_STUB = 16, CABLE_STEP = 10, CABLE_MAX_POINTS = 32, CABLE_LIMIT = 100000;
/** A stretch shorter than this gets no handle to add a point: there is no room for it. */
const MIN_STRETCH = 30;

const clamp = (value: number): number => Math.max(-CABLE_LIMIT, Math.min(CABLE_LIMIT, value));
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const same = (a: CablePoint, b: CablePoint): boolean => a.x === b.x && a.y === b.y;
const dedupe = <T extends CablePoint>(points: readonly T[]): T[] => points.filter((point, index) => index === 0 || !same(point, points[index - 1]));

export const snapPoint = (point: CablePoint): CablePoint => ({ x: clamp(Math.round(point.x / CABLE_STEP) * CABLE_STEP), y: clamp(Math.round(point.y / CABLE_STEP) * CABLE_STEP) });

/** The points of a stored or imported cable: what is not a point is left out, and none at all is `undefined` (the cable runs by itself). */
export function cleanPoints(value: unknown): CablePoint[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const points: CablePoint[] = [];
  for (const raw of value) {
    if (points.length >= CABLE_MAX_POINTS) break;
    const point = raw as Partial<CablePoint> | null;
    if (point && finite(point.x) && finite(point.y) && Math.abs(point.x) <= CABLE_LIMIT && Math.abs(point.y) <= CABLE_LIMIT) points.push({ x: point.x, y: point.y });
  }
  return points.length ? dedupe(points) : undefined;
}

/** Where a cable turns for the first time: a short way straight out of its port. */
export function stubOf(end: CableEnd): CablePoint {
  switch (end.side) {
    case "left": return { x: end.x - CABLE_STUB, y: end.y };
    case "right": return { x: end.x + CABLE_STUB, y: end.y };
    case "top": return { x: end.x, y: end.y - CABLE_STUB };
    case "bottom": return { x: end.x, y: end.y + CABLE_STUB };
  }
}

const sideways = (side: CableSide): boolean => side === "left" || side === "right";

/** The corners of the route a cable takes by itself (right angles only), between the two stubs. */
export function autoCorners(from: CableEnd, to: CableEnd): CablePoint[] {
  const a = stubOf(from), b = stubOf(to);
  const middle = (one: number, other: number): number => Math.round((one + other) / 2 / CABLE_STEP) * CABLE_STEP;
  let corners: CablePoint[];
  if (sideways(from.side) && sideways(to.side)) { const x = middle(a.x, b.x); corners = [{ x, y: a.y }, { x, y: b.y }]; }
  else if (!sideways(from.side) && !sideways(to.side)) { const y = middle(a.y, b.y); corners = [{ x: a.x, y }, { x: b.x, y }]; }
  else corners = sideways(from.side) ? [{ x: b.x, y: a.y }] : [{ x: a.x, y: b.y }];
  return dedupe(corners).filter(point => !same(point, a) && !same(point, b));
}

const ownOrAuto = (from: CableEnd, to: CableEnd, points: readonly CablePoint[] | undefined): CablePoint[] => (points?.length ? [...points] : autoCorners(from, to));

/** The whole route, port to port. */
export function cableRoute(from: CableEnd, to: CableEnd, points?: readonly CablePoint[]): CablePoint[] {
  const route = [{ x: from.x, y: from.y }, stubOf(from), ...ownOrAuto(from, to, points), stubOf(to), { x: to.x, y: to.y }];
  return dedupe(route);
}

export const cablePath = (route: readonly CablePoint[]): string => route.map((point, index) => `${index ? "L" : "M"}${point.x} ${point.y}`).join(" ");

/** The middle of the longest stretch: where the words of a cable go. */
export function cableMiddle(route: readonly CablePoint[]): CablePoint {
  let best = { x: route[0]?.x ?? 0, y: route[0]?.y ?? 0 }, longest = -1;
  for (let index = 1; index < route.length; index += 1) {
    const a = route[index - 1], b = route[index], length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > longest) { longest = length; best = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  }
  return best;
}

/** The handles of a chosen cable: one on each point and one on the middle of each stretch long enough to take a new point. */
export function cableHandles(from: CableEnd, to: CableEnd, points?: readonly CablePoint[]): CableHandle[] {
  const own = ownOrAuto(from, to, points);
  const handles: CableHandle[] = own.map((point, index) => ({ kind: "point", index, x: point.x, y: point.y }));
  if (own.length >= CABLE_MAX_POINTS) return handles;
  const through = [stubOf(from), ...own, stubOf(to)];
  for (let index = 0; index < through.length - 1; index += 1) {
    const a = through[index], b = through[index + 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) >= MIN_STRETCH) handles.push({ kind: "add", index, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  return handles;
}

/** The points after a handle is dragged to `target`. A cable that ran by itself keeps its corners as points from then on. */
export function dragCable(from: CableEnd, to: CableEnd, points: readonly CablePoint[] | undefined, handle: Pick<CableHandle, "kind" | "index">, target: CablePoint): CablePoint[] {
  const own = ownOrAuto(from, to, points), place = snapPoint(target);
  if (handle.kind === "point") { if (own[handle.index]) own[handle.index] = place; }
  else if (own.length < CABLE_MAX_POINTS) own.splice(Math.min(handle.index, own.length), 0, place);
  return own;
}

/** The points without one of them; with none left the cable runs by itself again. */
export function removeCablePoint(from: CableEnd, to: CableEnd, points: readonly CablePoint[] | undefined, index: number): CablePoint[] | undefined {
  const own = ownOrAuto(from, to, points).filter((_point, at) => at !== index);
  return own.length ? own : undefined;
}

/** The points carried along with the elements they join (a group moved together). */
export const shiftPoints = (points: readonly CablePoint[], dx: number, dy: number): CablePoint[] => points.map(point => ({ x: clamp(point.x + dx), y: clamp(point.y + dy) }));
