// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import type { CableEnd } from "./geometry";
import { bendFromPoints, documentWires, endsOf, pointsFromBend, setWirePoints, shiftWires, storedPoints, type RoutedWire } from "./wire";

const across = { from: { x: 100, y: 100, side: "right" } as CableEnd, to: { x: 300, y: 200, side: "left" } as CableEnd };
const upright = { from: { x: 100, y: 100, side: "bottom" } as CableEnd, to: { x: 300, y: 300, side: "top" } as CableEnd };
const once = { from: across.from, to: upright.to };
const wire: RoutedWire = { id: "w", from: { element: "a", port: "p" }, to: { element: "b", port: "p" } };

describe("the one bend of an older design", () => {
  it("is the two corners of the middle stretch, whichever way the ports face", () => {
    expect(pointsFromBend(across, 200)).toEqual([{ x: 200, y: 100 }, { x: 200, y: 200 }]);
    expect(pointsFromBend(upright, 150)).toEqual([{ x: 100, y: 150 }, { x: 300, y: 150 }]);
    expect(pointsFromBend({ from: across.from, to: { ...across.to, y: 100 } }, 200)).toEqual([{ x: 200, y: 100 }]);
  });

  it("says nothing on a wire that turns once, or when it is not a place of the drawing", () => {
    expect(pointsFromBend(once, 200)).toBeUndefined();
    for (const bad of [undefined, "200", Number.NaN, 1e9]) expect(pointsFromBend(across, bad)).toBeUndefined();
  });

  it("is written back only while the route is still no more than that", () => {
    expect(bendFromPoints(across, pointsFromBend(across, 200))).toBe(200);
    expect(bendFromPoints(upright, pointsFromBend(upright, 150))).toBe(150);
    expect(bendFromPoints(across, undefined)).toBeUndefined();
    expect(bendFromPoints(across, [{ x: 200, y: 100 }, { x: 210, y: 200 }])).toBeUndefined();
    expect(bendFromPoints(once, [{ x: 200, y: 100 }])).toBeUndefined();
  });

  it("gives way to the points a cable already has", () => {
    expect(storedPoints(across, { points: [{ x: 1, y: 2 }], bend: 200 })).toEqual([{ x: 1, y: 2 }]);
    expect(storedPoints(undefined, { bend: 200 })).toBeUndefined();
  });
});

describe("the cables of a design", () => {
  it("find their ends only when both are there", () => {
    const end = () => across.from;
    expect(endsOf([{ id: "a" }, { id: "b" }], wire, end)).toEqual({ from: across.from, to: across.from });
    expect(endsOf([{ id: "a" }], wire, end)).toBeUndefined();
  });

  it("are written, moved and given back without touching the others", () => {
    const bent = { ...wire, points: pointsFromBend(across, 200) };
    expect(documentWires([bent, wire], () => across)).toEqual([{ ...bent, bend: 200 }, wire]);
    expect(documentWires([bent], () => undefined)).toEqual([bent]);
    expect(shiftWires([bent], ["a", "b"], 10, 0)[0].points![0]).toEqual({ x: 210, y: 100 });
    expect(shiftWires([bent], ["a"], 10, 0)[0]).toBe(bent);
    expect(setWirePoints({ wires: [bent] }, "w", []).wires[0]).toEqual(wire);
  });
});
