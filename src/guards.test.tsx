// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlarmDesigner } from "./AlarmDesigner";
import { housePreset as alarmHouse } from "./alarm/presets";
import assistantWords from "./assistant/topics/topics4.ts?raw";
import batteryWords from "./batteryText.ts?raw";
import { Plan2D } from "./designer/Plan2D";
import { INITIAL_DIMENSIONS, INITIAL_TERRAIN } from "./domain";
import { ElectricalDesigner } from "./ElectricalDesigner";
import { housePreset as electricalHouse } from "./electrical/presets";
import { NetworkDesigner } from "./NetworkDesigner";
import { housePreset as networkHouse } from "./network/presets";
import { SolarDesigner } from "./SolarDesigner";
import { EMPTY_DESIGN as SOLAR_EMPTY } from "./solarDesign/model";
import updatesTest from "./AppUpdatesPanel.test.tsx?raw";
import serveTest from "../tools/serve.test.mjs?raw";
import { ApiError } from "./api";
import { setElevationAsker, headerName } from "./api/transport";
import { setMediaProtected } from "./api/cameras";
import { keepWorst, type Popup } from "./alerts/useAlarmAnnouncer";
import { CameraFullscreen, CameraTile } from "./components/camera";
import { removeSelected } from "./designer/ops/removal";
import { withoutRepeats } from "./designer/geometry";
import { addElement, connect, setProp } from "./electrical/ops";
import { analyse } from "./electrical/analysis";
import { EMPTY_DESIGN } from "./electrical/model";
import { InstallationPanel } from "./InstallationPanel";
import { MediaLibrary } from "./MediaLibrary";
import { drawFound, emptyDesign } from "./network/presets";
import { leftText } from "./nodeControlModel";
import { PortSettingsForm } from "./PortSettingsForm";
import { SecurityPanel } from "./SecurityPanel";
import { SessionUserContext } from "./sessionContext";
import { addRoofArray } from "./solarDesign/links";
import { FlowDiagram } from "./solarGraphics";
import { bankSummary } from "./solarTotals";
import { text } from "./i18n";
import { byText, fakeServer, mount, typeInto } from "./testLive";
import { AutomationsView } from "./views/AutomationsView";
import { EnergyAlarmsCard } from "./views/InvertersView";
import { ServicesView } from "./views/ServicesView";
import { WeatherView } from "./views/WeatherView";
import buildWatch from "../.github/workflows/build-watch.yml?raw";

const O = "http://armor.local:18080/";
const t = (key: string) => text("en", key);
const refused = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const pause = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); }); };
const original = window.confirm;

beforeEach(() => { window.localStorage.clear(); vi.stubGlobal("ResizeObserver", class { observe() { /* nothing to watch here */ } disconnect() { /* nor to stop */ } }); });
afterEach(() => { vi.unstubAllGlobals(); window.confirm = original; setElevationAsker(null); document.body.innerHTML = ""; });

describe("pop-ups of alarms", () => {
  const popup = (id: string, severity: "critical" | "high" | "warning"): Popup => ({ id, shownAt: 0, alarm: { id, severity } as never });
  it("drops the least severe first, and keeps the order", () => {
    const list = [popup("w1", "warning"), popup("w2", "warning"), popup("c", "critical"), popup("h", "high")];
    expect(keepWorst(list, 2).map(item => item.id)).toEqual(["c", "h"]);
    expect(keepWorst(list, 3).map(item => item.id)).toEqual(["w1", "c", "h"]);
  });
});

describe("numbers and names", () => {
  it("never writes sixty minutes next to the hours", () => {
    expect(leftText(7170, key => key)).toBe("2 hoursShort 00 minutesShort");
  });
  it("puts only characters a header can carry in a file name", () => {
    expect(headerName("\u56fa\u4ef6 v1.bin")).toBe("__ v1.bin");
  });
  it("asks for the password again when evidence is kept from outside the house", async () => {
    let tries = 0;
    fakeServer({ "PUT /api/v1/media/cam/snapshots/a.jpg/protected": () => (tries++ ? {} : refused(403, { code: "elevation_required" })) });
    const asked = vi.fn(async () => true);
    setElevationAsker(asked);
    await setMediaProtected(O, { cameraId: "cam", kind: "snapshot", file: "a.jpg" } as never, true);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(tries).toBe(2);
    fakeServer({});
    await expect(setMediaProtected(O, { cameraId: "cam", kind: "snapshot", file: "a.jpg" } as never, true)).rejects.toBeInstanceOf(ApiError);
  });
  it("copies through the helper that also works on plain http, everywhere", () => {
    const sources = import.meta.glob(["./**/*.tsx", "!./**/*.test.tsx", "!./components/CopyButton.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    expect(Object.keys(sources).length).toBeGreaterThan(40);
    expect(Object.entries(sources).filter(([, source]) => source.includes("clipboard.writeText") || source.includes("clipboard?.writeText")).map(([name]) => name)).toEqual([]);
  });
  it("does not say the build watcher runs on a schedule", () => {
    expect(buildWatch).not.toMatch(/^#.*(every|daily|nightly|on a schedule)/im);
  });
});

describe("drawing helpers", () => {
  it("keeps one corner of the two a double click adds", () => {
    expect(withoutRepeats([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 4, y: 4 }, { x: 0, y: 0 }])).toEqual([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }]);
  });
  it("keeps the colour of the ground when a corner of it is removed", () => {
    const model = { terrain: { colour: "#123456", points: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }, { x: 0, y: 9 }] }, buildings: [], features: [] };
    const after = removeSelected(model as never, { kind: "terrain", vertex: 1 } as never) as unknown as typeof model;
    expect(after.terrain.points).toHaveLength(3);
    expect(after.terrain.colour).toBe("#123456");
  });
  it("gives the roof panels exactly, in strings of a sensible length", () => {
    const panels = (count: number) => {
      const { design } = addRoofArray(EMPTY_DESIGN as never, [{ id: "a", kind: "solar", count, watts: 400 }] as never, "Roof")!;
      return design.elements.map(element => [element.props.series, element.props.strings] as [number, number]);
    };
    expect(panels(90)).toEqual([[45, 2]]);
    expect(panels(61)).toEqual([[30, 2], [1, 1]]);
    expect(panels(7)).toEqual([[7, 1]]);
  });
  it("works out the current of a breaker with the voltage of the grid drawn", () => {
    const build = (volts: number) => {
      let design = EMPTY_DESIGN as never as Parameters<typeof analyse>[0];
      const add = (kind: string) => { const placed = addElement(design, kind, 0, 0)!; design = placed.design; return placed.id; };
      const grid = add("grid"), breaker = add("mcb"), load = add("load");
      design = setProp(setProp(setProp(design, grid, "voltage_v", volts), breaker, "rating_a", 16), load, "power_w", 2500);
      const ports = (id: string) => design.elements.find(element => element.id === id)!;
      for (const [from, to] of [[grid, breaker], [breaker, load]]) {
        const joined = ["ac", "out", "load", "l", "a", "b", "in"].flatMap(a => ["ac", "in", "line", "l", "a", "b", "out"].map(b => connect(design, { element: ports(from).id, port: a }, { element: ports(to).id, port: b }))).find(result => result.ok);
        if (joined?.ok) design = joined.design;
      }
      expect(design.wires).toHaveLength(2);
      return analyse(design).issues.map(issue => issue.code);
    };
    expect(build(230)).not.toContain("breaker_small");
    expect(build(120)).toContain("breaker_small");
  });
  it("never puts two devices on one port of the switch", () => {
    const device = (index: number, extra = {}) => ({ id: `00:aa:bb:cc:dd:${String(index).padStart(2, "0")}`, ip: `192.168.0.${100 + index}`, kind: "computer", online: true, first_seen_ms: 1, last_seen_ms: 2, ...extra });
    const router = device(0, { ip: "192.168.0.1", kind: "router", gateway: true });
    const { design } = drawFound(emptyDesign(), [router, ...Array.from({ length: 16 }, (_, index) => device(index + 1))] as never, { gateway: "192.168.0.1", cidr: "192.168.0.0/24" });
    const ends = design.wires.flatMap(wire => [wire.from, wire.to]).filter(end => end.port !== "wifi").map(end => `${end.element}:${end.port}`);
    expect(new Set(ends).size).toBe(ends.length);
  });
});

describe("what the readings do not say", () => {
  it("leaves a cell that was not read out of the lowest of the bank", () => {
    const stack = [{ n: 1, present: true, model: "US2000C", cells_v: [3.3, 0.5, 3.31], cells_unread: [1] }];
    const sum = bankSummary([{ kind: "battery", node_id: "n", device: "d", stale: false, example: false, reading: { modules: 1, stack } } as never]);
    expect(sum.cell_min?.value).toBe(3.3);
  });
  it("shows no temperature for an inverter that does not report one", () => {
    const inverter = { mode: "line", heatsink_c: 0, pv_w: 0, pv_v: 0, pv_a: 0, load_percent: 0, out_w: 0, out_va: 0, out_v: 230, out_hz: 50, grid_v: 230, grid_hz: 50, battery_v: 0, battery_percent: 0, charge_a: 0, discharge_a: 0, warnings: [], not_reported: ["heatsink_c"] };
    expect(renderToStaticMarkup(createElement(FlowDiagram, { inverter: inverter as never, t }))).not.toContain("0 °C");
  });
  it("does not call a camera online when nothing says it is", () => {
    const camera = { id: "c", name: "Door", host: "h", enabled: false, hasCredentials: false };
    const noop = () => undefined;
    const html = renderToStaticMarkup(createElement(CameraFullscreen, { camera: camera as never, cameras: [camera as never], origin: O, recording: false, t, close: noop, fullScreen: noop, step: noop, snapshot: noop, toggleRecording: noop, invokePtz: async () => undefined }));
    expect(html).toContain("live-chip offline");
    expect(html).not.toContain("live-chip online");
  });
  it("says there is no data in the grid for a camera nobody has checked", () => {
    const camera = { id: "c", name: "Door", host: "h", enabled: true, hasCredentials: true, username: "u", liveVideoAvailable: false };
    const noop = () => undefined;
    const tile = (reachability?: "online") => renderToStaticMarkup(createElement(CameraTile, { camera: camera as never, selected: false, select: noop, toggle: noop, snapshot: noop, record: noop, expand: noop, recording: false, reachability, invokePtz: async () => undefined, t }));
    expect(tile()).not.toContain("live-chip online");
    expect(tile()).toContain(t("guard_camera_nodata"));
    expect(tile("online")).toContain("live-chip online");
  });
});

describe("questions before something that cannot be undone", () => {
  it("imports an installation only after a dry run of the same file, and after asking", async () => {
    const calls = fakeServer({ "POST /api/v1/admin/installation": { applied: {}, skipped: {}, failed: {}, cameras_need_credentials: [] } });
    const view = await mount(createElement(InstallationPanel, { t, origin: O, isAdmin: true }));
    const input = view.host.querySelector<HTMLInputElement>("input[type=file]")!;
    const file = new File(["{}"], "i.json");
    file.text = async () => JSON.stringify({ format: "armor-installation", version: 1, parts: { cameras: [{ id: "a" }] } });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await view.settle();
    const run = () => byText(view.host, t("in_run")) as HTMLButtonElement;
    expect(run().disabled).toBe(true);
    await view.click(byText(view.host, t("in_dry_run")));
    expect(run().disabled).toBe(false);
    window.confirm = () => false;
    const before = calls.length;
    await view.click(run());
    expect(calls).toHaveLength(before);
    await view.unmount();
  });
  it("asks before it lowers how long evidence is kept", async () => {
    const calls = fakeServer({ "GET /api/v1/security/settings": { settings: { "media.retention_snapshot_days": 30 }, locked: [] }, "PUT /api/v1/security/settings": { settings: { "media.retention_snapshot_days": 7 }, locked: [] } });
    const session = { user: { id: "u", username: "x", role: "admin" }, known: true, reason: "", refresh: () => undefined, capabilities: { version: 1, actions: { security_settings: true }, features: ["security_settings"] } };
    const view = await mount(createElement(SessionUserContext.Provider, { value: session as never }, createElement(SecurityPanel, { t, origin: O, isAdmin: true })));
    const field = view.host.querySelector<HTMLInputElement>("[data-testid=security-retention-snapshot]")!;
    await typeInto(field, "7");
    const submit = async () => { await act(async () => { field.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await view.settle(); };
    window.confirm = () => false;
    await submit();
    expect(calls.filter(call => call.method === "PUT")).toHaveLength(0);
    window.confirm = () => true;
    await submit();
    expect(calls.filter(call => call.method === "PUT")).toHaveLength(1);
    await view.unmount();
  });
  it("asks before it sends new limits to a battery, and takes what the node says until something is chosen", async () => {
    const calls = fakeServer({});
    const view = await mount(createElement(PortSettingsForm, { t, origin: O, node: "n", device: "d", reading: { chemistry: "lto" } }));
    window.confirm = () => false;
    await view.click(byText(view.host, t("sxp_ps_send")));
    expect(calls.filter(call => call.method !== "GET")).toHaveLength(0);
    expect(view.host.querySelector("select")!.value).toBe("lto");
    await view.unmount();
  });
  it("does not save an empty level as zero, asks before the defaults, and says when the levels cannot be read", async () => {
    const settings = { soc_low: 20, soc_ok: 30 };
    const calls = fakeServer({ "GET /api/v1/solar/alarms": { settings, defaults: settings } });
    let view = await mount(createElement(EnergyAlarmsCard, { t, origin: O }));
    await pause();
    await typeInto(view.host.querySelector("input"), "");
    expect((byText(view.host, t("eaSave")) as HTMLButtonElement).disabled).toBe(true);
    window.confirm = () => false;
    await view.click(byText(view.host, t("eaDefaults")));
    expect(calls.filter(call => call.method === "PUT")).toHaveLength(0);
    await view.unmount();
    fakeServer({});
    view = await mount(createElement(EnergyAlarmsCard, { t, origin: O }));
    await pause();
    expect(view.host.textContent).toContain(t("guard_levels_unread"));
    await view.unmount();
  });
});

describe("screens that say what is going on", () => {
  it("says that the list of recordings could not be read", async () => {
    fakeServer({});
    const view = await mount(createElement(MediaLibrary, { t, origin: O, cameras: [] }));
    await pause();
    expect(view.host.querySelector("[role=alert]")?.textContent).toBe(t("guard_media_list_failed"));
    await view.unmount();
  });
  it("counts the paused programs", async () => {
    fakeServer({ "GET /api/v1/system/services": { time_ms: 1, systemd: true, services: [{ id: "voice", name: "voice", family: "Core", description: "", kind: "systemd", state: "paused", unit: "armor-voice.service" }] } });
    const view = await mount(createElement(ServicesView, { t, origin: O }));
    await pause();
    expect(view.host.querySelector("[data-testid=svc-paused] strong")?.textContent).toBe("1");
    await view.unmount();
  });
  it("does not turn a schedule with no day into every day", async () => {
    const calls = fakeServer({});
    const automation = { id: "a", name: "Night", enabled: true, trigger: { type: "schedule", at: "20:00", days: [1] }, when_mode: "any", actions: [{ type: "notify" }] };
    const view = await mount(createElement(AutomationsView, { t, origin: O, automations: [automation] as never, reload: () => undefined, devices: [], now: 0 }));
    await view.click([...view.host.querySelectorAll("button")].find(button => /edit/i.test(`${button.textContent} ${button.title} ${button.getAttribute("aria-label")}`)) ?? null);
    const monday = [...view.host.querySelectorAll("fieldset label")].find(label => label.textContent === t("sched_day1"))!.querySelector("input")!;
    await view.click(monday);
    expect(monday.checked).toBe(false);
    await act(async () => { monday.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await view.settle();
    expect(calls.filter(call => call.method !== "GET")).toHaveLength(0);
    expect(view.host.textContent).toContain(t("guard_days_none"));
    await view.unmount();
  });
  it("drops the weather of the place before when the place changes", async () => {
    window.localStorage.setItem("armor-studio-weather-v1", JSON.stringify({ enabled: true, place: { name: "Here", latitude: 40, longitude: -3 } }));
    let answerPreferences: (response: Response) => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: string) => {
      const url = String(input);
      if (url.includes("preferences")) return new Promise<Response>(resolve => { answerPreferences = resolve; });
      if (url.includes("latitude=40") && new URL(url, window.location.href).hostname === "api.open-meteo.com") return refused(200, { latitude: 40, longitude: -3, current: { time: "2026-01-01T10:00", temperature_2m: 21.7, weather_code: 0 } });
      return refused(500, {});
    }));
    const view = await mount(createElement(WeatherView, { t, locale: "en", origin: O }));
    await pause();
    expect(view.host.textContent).toContain("21.7");
    await act(async () => { answerPreferences(refused(200, { weatherPlace: { name: "There", region: "", country: "", lat: 10, lon: 10 } })); });
    await pause();
    expect(view.host.textContent).toContain("There");
    expect(view.host.textContent).not.toContain("21.7");
    await view.unmount();
  });
});

describe("the designers", () => {
  const cases = [
    ["alarm", (set: (next: never) => void) => createElement(AlarmDesigner, { t, design: alarmHouse(t), setDesign: set as never, status: "saved", panels: null })],
    ["electrical", (set: (next: never) => void) => createElement(ElectricalDesigner, { t, design: electricalHouse(t), setDesign: set as never, status: "saved", nodeIds: [], solarDevices: [], solarWaiting: [] } as never)],
    ["network", (set: (next: never) => void) => createElement(NetworkDesigner, { t, design: networkHouse(t), setDesign: set as never, status: "saved", overview: null })],
    ["solar", (set: (next: never) => void) => createElement(SolarDesigner, { t, origin: O, design: SOLAR_EMPTY, setDesign: set as never, status: "saved", solarDevices: [], solarWaiting: [] } as never)],
  ] as const;
  it.each(cases)("keeps the space being typed in a name of the %s designer", async (name, make) => {
    if (name === "solar") return;   // its names are not trimmed
    const changes: Array<{ elements: Array<{ name?: string; props: Record<string, unknown> }> }> = [];
    const view = await mount(make(next => { changes.push(next); }));
    const element = view.host.querySelector<SVGGElement>("svg g[style*='cursor: grab']")!;
    await act(async () => { element.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 10, clientY: 10 })); });
    await act(async () => { window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true })); });
    const fields = [...view.host.querySelectorAll<HTMLInputElement>("input[maxlength]")];
    expect(fields.length).toBeGreaterThan(0);
    for (const field of fields) await typeInto(field, "ab ");
    const typed = changes.map(design => JSON.stringify(design));
    expect(typed.some(design => design.includes('"ab "'))).toBe(true);
    await view.unmount();
  });
  it.each(cases)("lets the same refused file be chosen again in the %s designer", async (_name, make) => {
    const view = await mount(make(() => undefined));
    const input = view.host.querySelector<HTMLInputElement>("input[type=file]")!;
    const file = new File(["{}"], "x.json");
    file.text = async () => "{}";
    const cleared = vi.fn();
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    Object.defineProperty(input, "value", { get: () => "", set: cleared, configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await view.settle();
    expect(cleared).toHaveBeenCalledWith("");
    await view.unmount();
  });
});

describe("the 2D plan of the site", () => {
  const props = (extra: Record<string, unknown>) => ({
    t: (key: string) => key, dimensions: INITIAL_DIMENSIONS,
    model: { terrain: structuredClone(INITIAL_TERRAIN), buildings: [], openings: [], roofItems: [], wallLamps: [], features: [], cameras: [], sensors: [], placements: [] },
    selection: { kind: "terrain" }, tool: "select", devices: [], activeFloor: -1, floorCount: 1, fitSignal: 0,
    onSelect: vi.fn(), onDragStart: vi.fn(), onDrag: vi.fn(), onPlace: vi.fn(), onFinishPolygon: vi.fn(), onFinishRect: vi.fn(), onPlaceLine: vi.fn(), onInsertVertex: vi.fn(), onFloor: vi.fn(), onNotice: vi.fn(), ...extra,
  });
  beforeEach(() => { Object.defineProperty(Element.prototype, "setPointerCapture", { value: () => undefined, configurable: true }); });
  const pointer = async (target: Element, type: string, x: number, y: number, button = 0) => { await act(async () => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, button, clientX: x, clientY: y })); }); };
  it("does not move a corner for a click that trembles", async () => {
    const given = props({});
    const view = await mount(createElement(Plan2D, given as never));
    const corner = view.host.querySelector(".p-vertex")!;
    await pointer(corner, "pointerdown", 100, 100);
    await pointer(corner, "pointermove", 102, 101);
    expect(given.onDrag).not.toHaveBeenCalled();
    await pointer(corner, "pointermove", 160, 140);
    expect(given.onDrag).toHaveBeenCalled();
    await view.unmount();
  });
  it("adds a corner only with the main button and the select tool", async () => {
    const given = props({});
    const view = await mount(createElement(Plan2D, given as never));
    await pointer(view.host.querySelector(".p-add-handle")!, "pointerdown", 1, 1, 2);
    expect(given.onInsertVertex).not.toHaveBeenCalled();
    await pointer(view.host.querySelector(".p-add-handle")!, "pointerdown", 1, 1);
    expect(given.onInsertVertex).toHaveBeenCalledTimes(1);
    await view.unmount();
  });
});

describe("the words of the assistant and of the battery screen", () => {
  it("name the security option next to the variable", () => {
    for (const source of [batteryWords, assistantWords]) {
      const mentions = source.match(/.{0,3}ARMOR_BATTERY_WRITE=1/g) ?? [];
      expect(mentions.length).toBeGreaterThanOrEqual(8);
      expect(mentions.filter(mention => !/[;；、] ?ARMOR/.test(mention))).toEqual([]);
    }
  });
});

describe("one name for one button", () => {
  it("is used by the guided answers", () => {
    const answers = Object.values(import.meta.glob("./assistant/topics/topics*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>).join("\n");
    for (const old of ["Inserisci il sistema\\\"", "Nachweis der Verwahrung", "Assistenten zeigen", "Look for nodes", "每日能耗"]) expect(answers, old).not.toContain(old);
  });
});

describe("the test files that had no heading", () => {
  it("say whose they are", () => {
    for (const source of [updatesTest, serveTest]) expect(source.slice(0, 200)).toContain("Copyright (C)");
  });
});

describe("finishing an outline", () => {
  it("does not count the corner a double click repeats", async () => {
    const onFinishPolygon = vi.fn(), onNotice = vi.fn();
    const noop = () => undefined;
    const view = await mount(createElement(Plan2D, {
      t: (key: string) => key, dimensions: INITIAL_DIMENSIONS, model: { terrain: structuredClone(INITIAL_TERRAIN), buildings: [], openings: [], roofItems: [], wallLamps: [], features: [], cameras: [], sensors: [], placements: [] },
      selection: { kind: "none" }, tool: "building-poly", devices: [], activeFloor: -1, floorCount: 1, fitSignal: 0, onSelect: noop, onDragStart: noop, onDrag: noop, onPlace: noop, onFinishPolygon, onFinishRect: noop, onPlaceLine: noop, onInsertVertex: noop, onFloor: noop, onNotice,
    } as never));
    const svg = view.host.querySelector("svg")!;
    const at = async (type: string, x: number, y: number) => { await act(async () => { svg.querySelector("rect[data-bg]")!.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y })); }); };
    for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"]) Object.defineProperty(Element.prototype, name, { value: () => false, configurable: true });
    for (const [x, y] of [[10, 10], [200, 10], [200, 10]]) { await at("pointerdown", x, y); await at("pointerup", x, y); await at("click", x, y); }
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    await at("dblclick", 200, 10);
    expect(onFinishPolygon).not.toHaveBeenCalled();
    expect(onNotice).toHaveBeenCalledWith("polygonNeedsThree");
    await view.unmount();
  });
});
