// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement, useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlarmDesigner } from "./AlarmDesigner";
import { ElectricalDesigner } from "./ElectricalDesigner";
import { NetworkDesigner } from "./NetworkDesigner";
import { wireEnds as alarmEnds } from "./alarm/model";
import { housePreset as alarmHouse } from "./alarm/presets";
import { cableHandles } from "./cable/geometry";
import type { WireEnds } from "./cable/wire";
import { wireEnds as electricalEnds } from "./electrical/model";
import { housePreset as electricalHouse } from "./electrical/presets";
import { text } from "./i18n";
import { wireEnds as networkEnds } from "./network/model";
import { housePreset as networkHouse } from "./network/presets";
import { mount } from "./testLive";

const t = (key: string) => text("en", key);
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; });

type Drawn = { wires: Array<{ id: string; points?: unknown[] }> };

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

type Ends = (design: never, wire: never) => WireEnds | undefined;

/** A wire with a stretch long enough to take a new point: the first ones of a house join ports too close together for that. */
const roomy = (design: Drawn, ends: Ends): string => design.wires.find(wire => {
  const found = ends(design as never, wire as never);
  return found && cableHandles(found.from, found.to).some(handle => handle.kind === "add");
})!.id;

const designers: Array<[string, unknown, () => Drawn, Record<string, unknown>, Ends]> = [
  ["electrical", ElectricalDesigner, () => electricalHouse(t), { nodeIds: [], solarDevices: [] }, electricalEnds],
  ["alarm", AlarmDesigner, () => alarmHouse(t), { panels: null }, alarmEnds],
  ["network", NetworkDesigner, () => networkHouse(t), { overview: null }, networkEnds],
];

describe.each(designers)("the cables of the %s designer", (name, Designer, house, props, ends) => {
  it("get a point by dragging, lose it with Delete and go back to the automatic route", async () => {
    const { view, latest } = await open(Designer, house(), props);
    const id = roomy(latest.design, ends);
    const points = () => latest.design.wires.find(wire => wire.id === id)?.points;
    const picker = view.host.querySelector(`[data-testid="${name}-${id}"] [data-editor="pick"]`)!;
    await send(picker, pointer("pointerdown"));
    const add = view.host.querySelector(`[data-testid^="wire-handle-${id}-add-"]`)!;
    expect(add).not.toBeNull();
    // drawn after the wide invisible line that picks the wire: under it, the pointer would never reach it
    expect(picker.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const svg = view.host.querySelector("svg.ed-svg")!;
    const drag = async () => {
      await send(view.host.querySelector(`[data-testid^="wire-handle-${id}-add-"]`)!, pointer("pointerdown"));
      await send(svg, pointer("pointermove", 120, 90));
      await send(svg, pointer("pointerup", 120, 90));
    };
    await drag();
    const made = points()!.length;
    expect(made).toBeGreaterThanOrEqual(1);
    await send(window, new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    expect(latest.design.wires.some(wire => wire.id === id)).toBe(true);   // the point went, not the cable
    expect(points()?.length ?? 0).toBe(made - 1);
    await drag();
    await send(view.host.querySelector('[data-action="auto-route"]')!, pointer("click"));
    expect(points()).toBeUndefined();
    await send(window, new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    expect(latest.design.wires.some(wire => wire.id === id)).toBe(false);
    await view.unmount();
  });
});
