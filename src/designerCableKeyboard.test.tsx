// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement, useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlarmDesigner } from "./AlarmDesigner";
import { ElectricalDesigner } from "./ElectricalDesigner";
import { NetworkDesigner } from "./NetworkDesigner";
import { SolarDesigner } from "./SolarDesigner";
import { wireEnds as alarmEnds } from "./alarm/model";
import { housePreset as alarmHouse } from "./alarm/presets";
import { cableHandles } from "./cable/geometry";
import type { WireEnds } from "./cable/wire";
import { wireEnds as electricalEnds } from "./electrical/model";
import { housePreset as electricalHouse } from "./electrical/presets";
import { text } from "./i18n";
import { wireEnds as networkEnds } from "./network/model";
import { housePreset as networkHouse } from "./network/presets";
import { wireEnds as solarEnds } from "./solarDesign/model";
import { examplePreset as solarExample } from "./solarDesign/presets";
import { mount } from "./testLive";

const t = (key: string) => text("en", key);
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; });

type Point = { x: number; y: number };
type Drawn = { elements: Array<{ id: string; x: number }>; wires: Array<{ id: string; points?: Point[] }> };
type Ends = (design: never, wire: never) => WireEnds | undefined;

/** The designer with its design held as the page holds it; `latest` is what it holds now. */
async function open(Designer: unknown, first: Drawn, props: Record<string, unknown>) {
  const latest = { design: first };
  function Held() {
    const [design, setDesign] = useState(first);
    useEffect(() => { latest.design = design; }, [design]);
    return createElement(Designer as never, { t, design, setDesign, status: "saved", ...props } as never);
  }
  const view = await mount(createElement(Held));
  return { view, latest };
}

const send = async (target: Element | Window, event: Event) => { await act(async () => { target.dispatchEvent(event); }); };
const pointer = (type: string, x = 0, y = 0) => new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
const key = (name: string, shiftKey = false) => new KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true });

/** A wire with a stretch long enough to take a new point. */
const roomy = (design: Drawn, ends: Ends): string => design.wires.find(wire => {
  const found = ends(design as never, wire as never);
  return found && cableHandles(found.from, found.to).some(handle => handle.kind === "add");
})!.id;

const designers: Array<[string, unknown, () => Drawn, Record<string, unknown>, Ends, string]> = [
  ["electrical", ElectricalDesigner, () => electricalHouse(t), { nodeIds: [], solarDevices: [] }, electricalEnds, "wire-handle"],
  ["alarm", AlarmDesigner, () => alarmHouse(t), { panels: null }, alarmEnds, "wire-handle"],
  ["network", NetworkDesigner, () => networkHouse(t), { overview: null }, networkEnds, "wire-handle"],
  ["solar", SolarDesigner, () => solarExample(t), { solarDevices: [], solarWaiting: [] }, solarEnds, "solar-handle"],
];

describe.each(designers)("the %s designer from the keyboard", (name, Designer, house, props, ends, handleId) => {
  const start = async () => {
    const opened = await open(Designer, house(), props);
    const id = roomy(opened.latest.design, ends);
    const points = () => opened.latest.design.wires.find(wire => wire.id === id)?.points;
    const picker = opened.view.host.querySelector(`[data-testid="${name}-${id}"] [data-editor="pick"]`)!;
    const handle = (rest: string) => opened.view.host.querySelector(`[data-testid^="${handleId}-${id}-${rest}"]`)!;
    return { ...opened, id, points, picker, handle };
  };

  it("chooses a cable with Enter, makes a point, moves it with the arrows and removes it with Delete", async () => {
    const { view, latest, id, points, picker, handle } = await start();
    expect(picker.getAttribute("tabindex")).toBe("0");
    expect(picker.getAttribute("aria-label")).toContain("→");
    await send(picker, key("Enter"));
    const add = handle("add-");
    expect(add.getAttribute("aria-label")).toBeTruthy();
    await send(add, key("Enter"));
    const made = points()!.length;
    expect(made).toBeGreaterThanOrEqual(1);
    const focused = document.activeElement as Element;
    const index = Number(focused.getAttribute("data-point"));
    expect(Number.isInteger(index) && focused.hasAttribute("data-point")).toBe(true);
    const before = points()![index]!;
    await send(focused, key("ArrowDown", true));
    expect(points()!.some(point => point.x === before.x && point.y === before.y + 40)).toBe(true);
    const count = points()!.length;
    await send(handle(`point-${index}`), key("Delete"));
    expect(latest.design.wires.some(wire => wire.id === id)).toBe(true);   // the point went, not the cable
    expect(points()?.length ?? 0).toBeLessThan(count);
    await view.unmount();
  });

  it("puts a cable back when Escape is pressed in the middle of a drag, and removes a point with a double click", async () => {
    const { view, points, picker, handle } = await start();
    await send(picker, pointer("pointerdown"));
    const svg = view.host.querySelector("svg.ed-svg")!;
    await send(handle("add-"), pointer("pointerdown"));
    await send(svg, pointer("pointermove", 120, 90));
    expect(points()).toBeDefined();
    await send(window, key("Escape"));
    await send(svg, pointer("pointerup", 120, 90));
    expect(points()).toBeUndefined();
    await send(handle("add-"), pointer("pointerdown"));
    await send(svg, pointer("pointermove", 120, 90));
    await send(svg, pointer("pointerup", 120, 90));
    const made = points()!.length;
    await send(handle("point-0"), pointer("dblclick"));
    expect(points()?.length ?? 0).toBe(made - 1);
    await view.unmount();
  });

  it("says which tool is on", async () => {
    const { view } = await start();
    const tools = () => [...view.host.querySelectorAll(".ed-toolbar .ed-group button[aria-pressed]")].slice(0, 2).map(button => button.getAttribute("aria-pressed"));
    expect(tools()).toEqual(["true", "false"]);
    await send(window, key("w"));
    expect(tools()).toEqual(["false", "true"]);
    await view.unmount();
  });

  it("chooses an element with Enter, so that the arrows move it", async () => {
    const { view, latest } = await start();
    const first = latest.design.elements[0]!;
    const element = view.host.querySelector('svg.ed-svg g[transform^="translate"][role="button"]')!;
    expect(element.getAttribute("aria-label")).toBeTruthy();
    expect(element.hasAttribute("aria-current")).toBe(false);
    await send(element, key("Enter"));
    expect(element.getAttribute("aria-current")).toBe("true");
    await send(element, key("ArrowRight"));
    expect(latest.design.elements.find(item => item.id === first.id)!.x).toBeGreaterThan(first.x);
    await view.unmount();
  });
});
