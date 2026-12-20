// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "../testLive";
import { CableHandles, CableLine } from "./Cable";
import { autoCorners, CABLE_MAX_POINTS, cableHandles, cableMiddle, cablePath, cableRoute, cleanPoints, dragCable, removeCablePoint, shiftPoints, snapPoint, stubOf, type CableEnd } from "./geometry";

const from: CableEnd = { x: 100, y: 100, side: "right" };
const to: CableEnd = { x: 300, y: 200, side: "left" };

afterEach(() => { document.body.innerHTML = ""; });

describe("the route of a cable", () => {
  it("leaves each port straight and turns in right angles when it has no points of its own", () => {
    expect(stubOf(from)).toEqual({ x: 116, y: 100 });
    expect(stubOf({ x: 0, y: 0, side: "top" })).toEqual({ x: 0, y: -16 });
    expect(stubOf({ x: 0, y: 0, side: "bottom" })).toEqual({ x: 0, y: 16 });
    expect(autoCorners(from, to)).toEqual([{ x: 200, y: 100 }, { x: 200, y: 200 }]);
    expect(cableRoute(from, to)).toEqual([{ x: 100, y: 100 }, { x: 116, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }, { x: 284, y: 200 }, { x: 300, y: 200 }]);
    expect(autoCorners({ x: 0, y: 0, side: "bottom" }, { x: 200, y: 100, side: "top" })).toEqual([{ x: 0, y: 50 }, { x: 200, y: 50 }]);
    expect(autoCorners(from, { x: 300, y: 200, side: "top" })).toEqual([{ x: 300, y: 100 }]);
    expect(autoCorners({ x: 100, y: 100, side: "bottom" }, to)).toEqual([{ x: 100, y: 200 }]);
    // two ports in line: one corner, not two in the same place
    expect(autoCorners(from, { x: 300, y: 100, side: "left" })).toEqual([{ x: 200, y: 100 }]);
    expect(cablePath([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toBe("M1 2 L3 4");
    expect(cableMiddle([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 100 }])).toEqual({ x: 10, y: 50 });
  });

  it("goes through every point a person gave it, wherever they are", () => {
    const points = [{ x: 150, y: 40 }, { x: 250, y: 260 }];
    expect(cableRoute(from, to, points)).toEqual([{ x: 100, y: 100 }, { x: 116, y: 100 }, ...points, { x: 284, y: 200 }, { x: 300, y: 200 }]);
    // the ends follow the elements, the points stay
    expect(cableRoute({ ...from, y: 120 }, to, points).slice(2, 4)).toEqual(points);
  });

  it("makes a point when the middle of a stretch is dragged, keeping the corners it already had", () => {
    const handles = cableHandles(from, to);
    expect(handles.filter(handle => handle.kind === "point")).toHaveLength(2);
    const add = handles.find(handle => handle.kind === "add" && handle.index === 1)!;
    expect(add).toMatchObject({ x: 200, y: 150 });
    expect(dragCable(from, to, undefined, add, { x: 243, y: 156 })).toEqual([{ x: 200, y: 100 }, { x: 240, y: 160 }, { x: 200, y: 200 }]);
  });

  it("moves a point, removes one and goes back to running by itself with none left", () => {
    const points = [{ x: 150, y: 40 }, { x: 250, y: 260 }];
    expect(dragCable(from, to, points, { kind: "point", index: 1 }, { x: 266, y: 251 })).toEqual([{ x: 150, y: 40 }, { x: 270, y: 250 }]);
    expect(dragCable(from, to, points, { kind: "point", index: 9 }, { x: 0, y: 0 })).toEqual(points);
    expect(points).toEqual([{ x: 150, y: 40 }, { x: 250, y: 260 }]);   // the given list is not changed
    expect(removeCablePoint(from, to, points, 0)).toEqual([{ x: 250, y: 260 }]);
    expect(removeCablePoint(from, to, [{ x: 1, y: 2 }], 0)).toBeUndefined();
  });

  it("keeps no more points than it can hold, and offers no new one then", () => {
    const full = Array.from({ length: CABLE_MAX_POINTS }, (_item, index) => ({ x: index * 100, y: 0 }));
    expect(cableHandles(from, to, full).some(handle => handle.kind === "add")).toBe(false);
    expect(dragCable(from, to, full, { kind: "add", index: 0 }, { x: 5, y: 5 })).toHaveLength(CABLE_MAX_POINTS);
    expect(cleanPoints([...full, { x: 1, y: 1 }])).toHaveLength(CABLE_MAX_POINTS);
  });

  it("takes from a file only what is a point", () => {
    expect(cleanPoints("no")).toBeUndefined();
    expect(cleanPoints([null, { x: "1", y: 2 }, { x: Number.NaN, y: 0 }, { x: 2e6, y: 0 }])).toBeUndefined();
    expect(cleanPoints([{ x: 1.5, y: 2 }, { x: 1.5, y: 2 }, { x: 4, y: 5, extra: true }])).toEqual([{ x: 1.5, y: 2 }, { x: 4, y: 5 }]);
    expect(snapPoint({ x: 14, y: 2e7 })).toEqual({ x: 10, y: 100000 });
    expect(shiftPoints([{ x: 1, y: 2 }], 10, -2)).toEqual([{ x: 11, y: 0 }]);
  });
});

describe("a cable on the screen", () => {
  const press = async (target: Element, type: string) => { await act(async () => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 })); }); };

  it("is picked by a wide invisible line and shows its words", async () => {
    const onPick = vi.fn();
    const view = await mount(createElement("svg", null, createElement(CableLine, { route: cableRoute(from, to), colour: "#fff", chosen: true, text: "RS485", testId: "cable-a", onPick })));
    expect(view.host.textContent).toContain("RS485");
    await press(view.host.querySelector('[data-editor="pick"]')!, "pointerdown");
    expect(onPick).toHaveBeenCalledTimes(1);
    await view.unmount();
  });

  it("gives its handles to be grabbed, and a double click on a point removes it", async () => {
    const onGrab = vi.fn(), onRemove = vi.fn();
    const view = await mount(createElement("svg", null, createElement(CableHandles, { handles: cableHandles(from, to), colour: "#fff", testId: "wire-1", titles: { point: "move", add: "add" }, onGrab, onRemove })));
    await press(view.host.querySelector('[data-testid="wire-1-point-0"]')!, "pointerdown");
    expect(onGrab.mock.calls[0][1]).toMatchObject({ kind: "point", index: 0 });
    await press(view.host.querySelector('[data-testid="wire-1-point-1"]')!, "dblclick");
    await press(view.host.querySelector('[data-testid="wire-1-add-0"]')!, "dblclick");
    expect(onRemove.mock.calls).toEqual([[1]]);
    await view.unmount();
  });
});
