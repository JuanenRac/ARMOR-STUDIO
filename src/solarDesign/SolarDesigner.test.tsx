// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DESIGNER_VIEWS, DesignerSwitch } from "../components/DesignerSwitch";
import { locales, text, type Locale } from "../i18n";
import type { SolarDeviceView } from "../solarModel";
import { SolarDesigner } from "../SolarDesigner";
import { mount, pokeAll, type Mounted } from "../testLive";
import { analyse } from "./analysis";
import { EMPTY_DESIGN, KINDS, type Design } from "./model";
import { addElement, addFrame, connect, setBinding, setProp, setWirePoints } from "./ops";
import { examplePreset } from "./presets";
import { parseSolarDoc, buildSolarDoc } from "./sync";

const t = (key: string) => text("en", key);
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const reading = (kind: "inverter" | "battery"): SolarDeviceView => ({
  node_id: "solar-1", device: kind, kind, received_at: "2000-01-01T10:00:00.000Z", stale: false,
  reading: kind === "inverter"
    ? { kind, node_id: "solar-1", device: kind, timestamp_ms: 1, mode: "line", grid_v: 231, grid_hz: 50, out_v: 230, out_hz: 50, out_va: 1000, out_w: 900, load_percent: 20, battery_v: 52, battery_a: 5, battery_percent: 80, pv_v: 320, pv_a: 5, pv_w: 1600, heatsink_c: 40, ac_charging: false, pv_charging: true, load_on: true, warnings: [] }
    : { kind, node_id: "solar-1", device: kind, timestamp_ms: 1, modules: 1, soc_percent: 76, voltage_v: 51.3, energy_kwh: 3.6, stack: [{ n: 1, present: true }] },
});

/** The designer with its drawing held as the application holds it. */
function Harness({ start, onChange, extra = {} }: { start: Design; onChange: (design: Design) => void; extra?: Record<string, unknown> }) {
  const [design, setDesign] = useState(start);
  return createElement(SolarDesigner, { t, design, setDesign: (next: Design) => { setDesign(next); onChange(next); }, status: "saved", solarDevices: [], solarWaiting: [], ...extra });
}

async function open(start: Design, extra: Record<string, unknown> = {}) {
  const seen: { design: Design } = { design: start };
  const view = await mount(createElement(Harness, { start, onChange: design => { seen.design = design; }, extra }));
  const at = (id: string) => view.host.querySelector(`[data-testid="${id}"]`)!;
  const fire = async (target: Element | Window, type: string, x = 0, y = 0) => { await act(async () => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y })); }); };
  const press = async (key: string, init: KeyboardEventInit = {}) => { await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init })); }); };
  const svg = () => view.host.querySelector("svg.ed-svg")!;
  const drag = async (target: Element, from: [number, number], to: [number, number]) => { await fire(target, "pointerdown", ...from); await fire(svg(), "pointermove", ...to); await fire(svg(), "pointerup", ...to); };
  return { view: view as Mounted, seen, at, fire, press, svg, drag };
}

const cabled = (): Design => {
  let design = addElement(addElement(EMPTY_DESIGN, "pv-array", 0, 0)!.design, "mppt", 400, 200)!.design;
  const joined = connect(design, { element: "pv-array-01", port: "pv" }, { element: "mppt-01", port: "pv" });
  if (joined.ok) design = joined.design;
  return design;
};

describe("the example of the Solar Designer", () => {
  it("is a complete installation with nothing wrong in it, and comes back from its own file", () => {
    const design = examplePreset(t);
    expect(analyse(design).issues.filter(issue => issue.level !== "info")).toEqual([]);
    expect(design.elements.filter(element => element.kind === "inverter-hybrid")).toHaveLength(2);
    expect(design.wires.length).toBeGreaterThanOrEqual(18);
    expect(parseSolarDoc(JSON.parse(JSON.stringify(buildSolarDoc(design))))).toEqual(design);
    expect(analyse(design).totals).toMatchObject({ panels: 16, inverters: 2, batteries: 2 });
  });
});

describe("the Solar Designer", () => {
  const render = (language: Locale, design = examplePreset(key => text(language, key))) =>
    renderToStaticMarkup(createElement(SolarDesigner, { t: (key: string) => text(language, key), design, setDesign: () => undefined, status: "saved", solarDevices: [], solarWaiting: [] }));

  it("is worded in the eight languages, with no phrase left as its raw key", () => {
    for (const language of locales) {
      const html = render(language);
      expect(html, language).not.toMatch(/\bsold_[A-Za-z0-9_-]+\b/);
      expect(html, language).not.toContain("solarDesignerTitle");
    }
    expect(render("es")).toContain("Diseñador solar");
    expect(render("pt")).toContain("Desenhador solar");
    expect(render("en", EMPTY_DESIGN)).toContain("Load the example");
  });

  it("opens the properties of every kind of element, each worded", async () => {
    let design: Design = EMPTY_DESIGN;
    KINDS.forEach((def, index) => { design = addElement(design, def.kind, (index % 6) * 200, Math.floor(index / 6) * 220)!.design; });
    const page = await open(design);
    for (const element of design.elements) {
      await page.fire(page.at(`solar-${element.id}`), "pointerdown");
      await page.fire(page.svg(), "pointerup");
      expect(page.view.host.querySelector(".ed-side")!.textContent, element.kind).not.toMatch(/sold_/);
      expect(page.view.host.querySelectorAll(".ed-side input, .ed-side select").length, element.kind).toBeGreaterThanOrEqual(3);
    }
    await page.view.unmount();
  });

  it("lists what the checks found, in words, and takes the person to it", async () => {
    let design = addElement(addElement(EMPTY_DESIGN, "inverter-hybrid", 0, 0)!.design, "inverter-hybrid", 300, 0)!.design;
    design = setProp(design, "inverter-hybrid-01", "parallel_group", "A");
    const page = await open(design);
    await page.view.click(page.view.host.querySelector(".ed-badge"));
    const issues = [...page.view.host.querySelectorAll(".ed-issue")];
    expect(issues.length).toBeGreaterThanOrEqual(3);
    expect(issues.map(item => item.textContent).join(" ")).toContain("parallel cable");
    await page.view.click(issues[0]);
    expect(page.view.host.querySelector(".ed-side h4")!.textContent).toContain("Hybrid inverter");
    await page.view.unmount();
  });

  it("routes a cable through the points dragged out of it, undoes, redoes and goes back to the automatic route", async () => {
    const page = await open(cabled());
    await page.fire(page.at("solar-wire-01").querySelector('[data-editor="pick"]')!, "pointerdown");
    const handle = page.at("solar-handle-wire-01-add-0");
    // the handles are drawn above the elements and the ports, so they can be reached
    expect(page.view.host.querySelector('[data-editor="ports"]')!.compareDocumentPosition(handle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await page.drag(handle, [100, 100], [140, 300]);
    const points = page.seen.design.wires[0].points!;
    expect(points.length).toBeGreaterThanOrEqual(2);
    await page.view.click(page.view.host.querySelector('[data-action="undo"]'));
    expect(page.seen.design.wires[0].points).toBeUndefined();
    await page.view.click(page.view.host.querySelector('[data-action="redo"]'));
    expect(page.seen.design.wires[0].points).toEqual(points);
    // moving an element keeps the points where they were put
    await page.drag(page.at("solar-mppt-01"), [10, 10], [110, 70]);
    expect(page.seen.design.elements[1]).toMatchObject({ x: 500, y: 260 });
    expect(page.seen.design.wires[0].points).toEqual(points);
    // choose the cable again: move a point, remove one with a double click, then all of them
    await page.fire(page.at("solar-wire-01").querySelector('[data-editor="pick"]')!, "pointerdown");
    await page.drag(page.at("solar-handle-wire-01-point-0"), [0, 0], [60, 40]);
    expect(page.seen.design.wires[0].points![0]).not.toEqual(points[0]);
    const count = page.seen.design.wires[0].points!.length;
    await page.fire(page.at("solar-handle-wire-01-point-0"), "dblclick");
    expect(page.seen.design.wires[0].points?.length ?? 0).toBe(count - 1);
    await page.view.click(page.view.host.querySelector('[data-action="auto-route"]'));
    expect(page.seen.design.wires[0].points).toBeUndefined();
    await page.view.unmount();
  });

  it("removes with the Delete key the point being worked on, and then the cable", async () => {
    const page = await open(setWirePoints(cabled(), "wire-01", [{ x: 200, y: 100 }, { x: 250, y: 150 }]));
    await page.fire(page.at("solar-wire-01").querySelector('[data-editor="pick"]')!, "pointerdown");
    await page.fire(page.at("solar-handle-wire-01-point-1"), "pointerdown");
    await page.fire(page.svg(), "pointerup");
    await page.press("Delete");
    expect(page.seen.design.wires[0].points).toEqual([{ x: 200, y: 100 }]);
    await page.press("Delete");
    expect(page.seen.design.wires).toEqual([]);
    await page.press("z", { ctrlKey: true });
    expect(page.seen.design.wires).toHaveLength(1);
    await page.press("y", { ctrlKey: true });
    expect(page.seen.design.wires).toHaveLength(0);
    await page.view.unmount();
  });

  it("joins two ports, refuses two that do not go together, and places what is picked from the palette", async () => {
    const page = await open(addElement(addElement(EMPTY_DESIGN, "pv-array", 0, 0)!.design, "mppt", 400, 200)!.design);
    await page.fire(page.at("port-pv-array-01/pv"), "pointerdown");
    await page.fire(page.at("port-mppt-01/bat"), "pointerdown");
    expect(page.view.host.querySelector(".ed-notice")!.textContent).toContain("different lines");
    await page.fire(page.at("port-mppt-01/pv"), "pointerdown");
    expect(page.seen.design.wires).toHaveLength(1);
    await page.view.click(page.view.host.querySelector('[data-kind="battery-rack"]'));
    await page.fire(page.svg(), "pointerdown", 700, 500);
    expect(page.seen.design.elements.map(element => element.kind)).toContain("battery-rack");
    await page.press("d", { ctrlKey: true });
    await page.press("ArrowRight");
    expect(page.seen.design.elements.filter(element => element.kind === "battery-rack")).toHaveLength(2);
    await page.view.unmount();
  });

  it("shows live what an element is tied to, with its alarms, and goes to its menus and to the other designers", async () => {
    let design = addElement(addElement(addElement(addElement(EMPTY_DESIGN, "inverter-hybrid", 0, 0)!.design, "battery-rack", 300, 0)!.design, "solar-node", 0, 300)!.design, "solar-screen", 300, 300)!.design;
    design = setBinding(setBinding(design, "inverter-hybrid-01", { solar: "solar-1/inverter" }), "battery-rack-01", { solar: "solar-1/battery" });
    design = setProp(setProp(design, "solar-node-01", "node_id", "solar-1"), "solar-screen-01", "node_id", "screen-1");
    const gone = vi.fn();
    const page = await open(design, {
      solarDevices: [reading("inverter"), reading("battery")], open: gone,
      health: [{ node_id: "solar-1", family: "solar", stale: false, firmware: "9.9.9" }],
      alarms: [{ source: { type: "solar", id: "solar-1/battery" }, code: "solar_offline" }],
      others: { electrical: { elements: [{ id: "node-01", kind: "node", name: "Board", x: 0, y: 0, props: { node_id: "solar-1" } }], wires: [], frames: [] } },
    });
    expect(page.view.host.textContent).toContain("1.60 kW");
    expect(page.view.host.textContent).toContain("76 %");
    const pick = async (id: string) => { await page.fire(page.at(`solar-${id}`), "pointerdown"); await page.fire(page.svg(), "pointerup"); return page.view.host.querySelector(".ed-side")!; };
    let side = await pick("battery-rack-01");
    expect(side.textContent).toContain("Open alarms: 1");
    await page.view.click(side.querySelector('[data-goto="batteries"]'));
    expect(gone).toHaveBeenLastCalledWith("batteries", "solar-1/battery");
    await page.view.click(side.querySelector('[data-goto="electricalDesigner"]'));
    expect(gone).toHaveBeenLastCalledWith("electricalDesigner");
    side = await pick("inverter-hybrid-01");
    await page.view.click(side.querySelector('[data-goto="inverters"]'));
    expect(gone).toHaveBeenLastCalledWith("inverters", "solar-1/inverter");
    side = await pick("solar-node-01");
    expect(side.textContent).toContain("Firmware 9.9.9");
    expect(side.textContent).toContain("Equipment it reads: 2");
    await page.view.click(side.querySelector('[data-goto="alarms"]'));
    expect(gone).toHaveBeenLastCalledWith("alarms", undefined);
    side = await pick("solar-screen-01");
    expect(side.textContent).toContain("The node has not reported");
    await page.view.click(side.querySelector('[data-goto="hmi"]'));
    expect(gone).toHaveBeenLastCalledWith("hmi", undefined);
    await page.view.unmount();
  });

  it("draws the equipment the server knows and the panels of the roofs", async () => {
    const page = await open(EMPTY_DESIGN, {
      solarDevices: [reading("inverter")],
      roofItems: [{ id: "a", kind: "solar", buildingId: "b", x: 0, y: 0, width: 1, depth: 1, height: 0.1, rotation: 0, tilt: 0, count: 4, watts: 400 }],
    });
    await page.view.click(page.view.host.querySelector('[data-action="draw-known"]'));
    expect(page.seen.design.elements.map(element => element.kind)).toEqual(["solar-node", "inverter-hybrid"]);
    await page.fire(page.svg(), "pointerdown", 900, 700);
    await page.fire(page.svg(), "pointerup", 900, 700);
    await page.view.click(page.view.host.querySelector('[data-action="draw-roof"]'));
    expect(page.seen.design.elements.at(-1)).toMatchObject({ kind: "pv-array", props: { series: 4, module_wp: 400 } });
    await page.view.unmount();
  });

  it("uses every control without breaking, with a cable chosen and with a frame", async () => {
    const framed = addFrame(cabled(), -40, -40, 200, 160)!.design;
    const page = await open(framed, { openVersions: () => undefined });
    expect(await pokeAll(page.view.host)).toBeGreaterThan(20);
    await page.view.unmount();
    const other = await open(framed);
    await other.fire(other.at("solar-wire-01").querySelector('[data-editor="pick"]')!, "pointerdown");
    expect(await pokeAll(other.view.host.querySelector<HTMLElement>(".ed-side")!)).toBeGreaterThan(2);
    await other.view.unmount();
  });
});

describe("the Estimate tab inside the designer", () => {
  it("opens beside the properties and takes the person to the element chosen there", async () => {
    const page = await open(examplePreset(t));
    await page.view.click(page.view.host.querySelector('[data-tab="estimate"]'));
    const side = page.view.host.querySelector(".ed-side")!;
    expect(side.textContent).toContain("It is not a measurement");
    await page.view.click(side.querySelector('[data-block="bank"] .sd-item'));
    expect(page.view.host.querySelector(".ed-side h4")!.textContent).toContain("Rack LiFePO4 battery");
    await page.view.unmount();
  });
});

describe("the strip over the designers", () => {
  it("names the five designers, marks the one shown and goes to another", async () => {
    const gone = vi.fn();
    const view = await mount(createElement(DesignerSwitch, { current: "solarDesigner", open: gone, t }));
    expect(view.host.querySelectorAll("button")).toHaveLength(DESIGNER_VIEWS.length);
    expect(view.host.querySelector('[aria-current="page"]')!.textContent).toBe("Solar Designer");
    await view.click(view.host.querySelector('[data-view="electricalDesigner"]'));
    expect(gone).toHaveBeenCalledWith("electricalDesigner");
    await view.unmount();
  });
});
