// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlarmDesigner } from "./AlarmDesigner";
import { ElectricalDesigner } from "./ElectricalDesigner";
import { NetworkDesigner } from "./NetworkDesigner";
import { wireHandle as alarmHandle } from "./alarm/model";
import { housePreset as alarmHouse } from "./alarm/presets";
import { wireHandle as electricalHandle } from "./electrical/model";
import { housePreset as electricalHouse } from "./electrical/presets";
import { text } from "./i18n";
import { wireHandle as networkHandle } from "./network/model";
import { housePreset as networkHouse } from "./network/presets";
import { mount } from "./testLive";

const t = (key: string) => text("en", key);
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; });

/** Chooses the first wire that has a handle and checks the handle is drawn over the wide invisible line that picks the wire: drawn under it, the pointer never reaches it. */
async function handleOnTop(element: Parameters<typeof mount>[0], index: number) {
  const view = await mount(element);
  const picker = view.host.querySelectorAll('path[stroke="transparent"][stroke-width="14"]')[index];
  expect(picker).toBeDefined();
  await act(async () => { picker.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 })); });
  const handle = view.host.querySelector('[data-testid^="wire-handle-"]')!;
  expect(handle).not.toBeNull();
  const hit = handle.parentElement!.querySelector(':scope > path[stroke="transparent"]')!;
  expect(hit.compareDocumentPosition(handle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await view.unmount();
}

describe("the handle of a chosen wire can be grabbed", () => {
  it("in the electrical designer", async () => {
    const design = electricalHouse(t), index = design.wires.findIndex(wire => electricalHandle(design, wire));
    expect(index).toBeGreaterThanOrEqual(0);
    await handleOnTop(createElement(ElectricalDesigner, { t, design, setDesign: () => undefined, status: "saved", nodeIds: [], solarDevices: [] } as never), index);
  });

  it("in the alarm designer", async () => {
    const design = alarmHouse(t), index = design.wires.findIndex(wire => alarmHandle(design, wire));
    expect(index).toBeGreaterThanOrEqual(0);
    await handleOnTop(createElement(AlarmDesigner, { t, design, setDesign: () => undefined, status: "saved", panels: null }), index);
  });

  it("in the network designer", async () => {
    const design = networkHouse(t), index = design.wires.findIndex(wire => networkHandle(design, wire));
    expect(index).toBeGreaterThanOrEqual(0);
    await handleOnTop(createElement(NetworkDesigner, { t, design, setDesign: () => undefined, status: "saved", overview: null }), index);
  });
});
