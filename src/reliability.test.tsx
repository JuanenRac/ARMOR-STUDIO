// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
// What the console must do when it does not know, when an order is refused and when what it holds is old.
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RelaysCard } from "./AdminRelays";
import { AlarmPopups } from "./alerts/AlarmPopups";
import { ApiError } from "./api/transport";
import { CountLinesEditor } from "./CountLinesEditor";
import { DetectionZonesEditor } from "./DetectionZonesEditor";
import { IgnoreZonesEditor } from "./IgnoreZonesEditor";
import { HistoryView } from "./HistoryView";
import { InstallationPanel } from "./InstallationPanel";
import { RemoteAccessSetup } from "./RemoteAccessSetup";
import { TotpHost } from "./askTotp";
import { errorText } from "./apiErrorText";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { NumberDraft } from "./components/NumberDraft";
import { FEATURE_DEFAULTS } from "./designer/ops";
import { FeatureBody, NEW_FEATURE_KINDS } from "./designer/FeatureMeshes";
import { locales, text } from "./i18n";
import { usePolled } from "./hooks";
import { CellMultiples } from "./solarCellMultiples";
import { checkLive } from "./solarVerify";
import { SOLAR_THRESHOLDS } from "./solarThresholds";
import { AlarmsView } from "./views/AlarmsView";
import { ArmProfilesEditor } from "./views/ArmProfilesEditor";
import { AutomationsView } from "./views/AutomationsView";
import { DevicesView } from "./views/DevicesView";
import alarmDesigner from "./AlarmDesigner.tsx?raw";
import electricalDesigner from "./ElectricalDesigner.tsx?raw";
import networkDesigner from "./NetworkDesigner.tsx?raw";
import inspector from "./designer/Inspector.tsx?raw";
import appSource from "./App.tsx?raw";
import mainSource from "./main.tsx?raw";
import { RESERVED } from "./armProfilesModel";
import { BatteryMaintenance } from "./BatteryMaintenance";
import { OverviewView } from "./views/OverviewView";
import { AlarmPanelsView } from "./views/AlarmPanelsView";
import { RadarView } from "./views/RadarView";
import { INITIAL_DIMENSIONS, INITIAL_TERRAIN } from "./domain";
import { byText, fakeServer, mount, typeInto } from "./testLive";
import { renderToStaticMarkup } from "react-dom/server";
import type { SiteFeature } from "./domain";

const O = "http://armor.local:18080/";
const t = (key: string) => text("en", key);
const no = () => new Response(JSON.stringify({ error: "broken" }), { status: 500, headers: { "Content-Type": "application/json" } });
const refuse = (status: number, code: string) => () => new Response(JSON.stringify({ error: code, code }), { status, headers: { "Content-Type": "application/json" } });
const noop = () => undefined;

vi.mock("./download", () => ({ downloadText: () => undefined }));
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); document.body.innerHTML = ""; });
beforeEach(() => { vi.spyOn(window, "confirm").mockReturnValue(true); });

describe("the switches of the broker", () => {
  it("close the switch of the battery whose button was pressed, on the first press", async () => {
    fakeServer({ "GET /api/v1/admin/mqtt/relays": { enabled: true, installed: true, battery_write: ["solar-1"], alarm_state_relay: false, approval: "totp" } });
    const view = await mount(createElement(RelaysCard, { origin: O, t }));
    await view.click(byText(view.host, t("adm_relays_close")));
    expect(view.host.querySelector("[data-testid=relays-pending]")?.textContent).toContain("solar-1");
    expect(view.host.textContent).not.toContain(t("adm_err_invalid_node_id"));
    await view.unmount();
  });
});

describe("the editors of a camera and the zone sensors", () => {
  const editors = [["detection zones", DetectionZonesEditor], ["counting lines", CountLinesEditor], ["ignore zones", IgnoreZonesEditor]] as const;
  it.each(editors)("offer no save for %s that could not be read, and read them again when asked", async (_name, Editor) => {
    const calls = fakeServer({ "GET /api/v1/cameras/c1/detection-zones": no, "GET /api/v1/cameras/c1/count-lines": no, "GET /api/v1/cameras/c1/ignore-zones": no });
    const view = await mount(createElement(Editor, { origin: O, t, cameraId: "c1", isAdmin: true }));
    await view.settle();
    expect(view.host.querySelector("[data-testid=read-failed]")).not.toBeNull();
    expect(view.host.querySelector("button.primary")).toBeNull();
    const before = calls.length;
    await view.click(byText(view.host, t("rs_retry")));
    expect(calls.length).toBeGreaterThan(before);
    await view.unmount();
  });
});

describe("numbers of a design", () => {
  it("are not forced to the limit on every key", async () => {
    const committed: number[] = [];
    const view = await mount(createElement(NumberDraft, { value: 20, min: 5, max: 100, onCommit: (value: number) => committed.push(value) }));
    const input = view.host.querySelector("input")!;
    await typeInto(input, "1");
    expect(committed).toEqual([]);
    expect(input.value).toBe("1");
    await typeInto(input, "12");
    expect(committed).toEqual([12]);
    await typeInto(input, "500");
    await act(async () => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    expect(committed).toEqual([12, 100]);
    await view.unmount();
  });
  it("are typed through that field in every designer", () => {
    for (const source of [alarmDesigner, electricalDesigner, networkDesigner, inspector]) expect(source).toContain("<NumberDraft ");
  });
});

describe("the 3D view of the site", () => {
  it("builds a body for every kind of object that can be placed", () => {
    const scene = ["road", "path", "entrance", "solar", "canopy", "pillar", "lamp", "mast"];
    const kinds = Object.keys(FEATURE_DEFAULTS) as SiteFeature["kind"][];
    expect(kinds.filter(kind => !NEW_FEATURE_KINDS.has(kind)).sort()).toEqual([...scene].sort());
    for (const kind of NEW_FEATURE_KINDS) {
      const feature = { id: "f", kind, x: 0, y: 0, z: 0, width: 2, depth: 2, height: 3, rotation: 0, slope: 0 } as SiteFeature;
      expect(renderToStaticMarkup(createElement(FeatureBody, { feature, glow: { emissive: "#000000", emissiveIntensity: 0 } })), kind).toContain("mesh");
    }
  });
});

describe("the cell limits of the node's port", () => {
  const limits = { low_alarm_v: 1.8, low_warn_v: 2, high_warn_v: 2.7, high_alarm_v: 2.8 };
  const module = { n: 1, present: true, cells_v: [2.4, 2.4] };
  it("decide whether a cell still reads badly, instead of the LFP rule of thumb", () => {
    const levels = { cell_spread_mv: 100, health_low_percent: 60 } as Parameters<typeof checkLive>[2];
    const target = { kind: "live", module: 1, cell: 1, code: "cell_under" } as Parameters<typeof checkLive>[0];
    expect(SOLAR_THRESHOLDS.lfpCellLowV).toBeGreaterThan(2.4);
    expect(checkLive(target, module, levels, true, limits)?.bad).toBe(false);
  });
  it("colour the small charts of the cells", () => {
    const html = renderToStaticMarkup(createElement(CellMultiples, { t, samples: [], cells: [2.4], from: 0, to: 1, thresholds: [], lfp: true, limits }));
    expect(html).not.toContain("faulty");
  });
});

describe("the phrases of the public connection", () => {
  it("are each in their own language", () => {
    for (const key of ["pub_asn", "pub_version", "pub_localtime", "pub_same_since"]) {
      expect(text("es", key), key).not.toBe(text("de", key));
      expect(text("zh", key), key).not.toMatch(/[A-Za-z]{4,}/);
      for (const locale of ["es", "de", "fr", "it", "pt"] as const) expect(text(locale, key), `${locale} ${key}`).not.toMatch(/[぀-ヿ一-鿿]/);
    }
  });
});

describe("the alarms when they are not known", () => {
  const props = { t, origin: O, reload: noop, devices: [], cameraNames: {}, mode: "armed" as const, toggleMode: noop, now: 0, isAdmin: true };
  it("never say that all is clear without having read them", async () => {
    const view = await mount(createElement(AlarmsView, { ...props, alarms: null, failed: true }));
    expect(view.host.textContent).not.toContain(t("allClear"));
    expect(view.host.textContent).toContain(t("al_unread"));
    await view.unmount();
  });
  it("say when what they show is old", async () => {
    const view = await mount(createElement(AlarmsView, { ...props, alarms: { active: [], recent: [] }, failed: true, readAt: Date.now() }));
    expect(view.host.querySelector("[data-testid=alarms-stale]")).not.toBeNull();
    expect(view.host.textContent).not.toContain(t("allClearHelp"));
    await view.unmount();
  });
  it("keep the pop-up, with the reason, when the acknowledgement is refused", async () => {
    const dismissed: string[] = [];
    const alarm = { id: "a1", key: "k", source: { type: "node" as const, id: "n" }, severity: "critical" as const, code: "node_down", raised_at: "2026-01-02T10:00:00Z" };
    const view = await mount(createElement(AlarmPopups, { popups: [{ id: "a1", alarm, shownAt: 0 }], open: noop, dismiss: (id: string) => dismissed.push(id), dismissAll: noop, acknowledge: () => Promise.reject(new ApiError(403, "forbidden")), t }));
    await view.click(view.host.querySelector(".alarm-popup-ack"));
    expect(dismissed).toEqual([]);
    expect(view.host.querySelector("[role=alert] .notice, .alarm-popup .notice")?.textContent).toContain(t("api_code_forbidden"));
    await view.unmount();
  });
});

describe("what is read again and again", () => {
  it("is never shown for another key while the new answer is on its way", async () => {
    const pending: Array<(value: string) => void> = [];
    let shown: string | null = "";
    const Probe = ({ which }: { which: string }) => { shown = usePolled(() => new Promise<string>(resolve => pending.push(resolve)), 60_000, which).data; return null; };
    const { createRoot } = await import("react-dom/client");
    const root = createRoot(document.createElement("div"));
    await act(async () => { root.render(createElement(Probe, { which: "battery-1" })); });
    await act(async () => { pending[0]!("of battery 1"); });
    expect(shown).toBe("of battery 1");
    await act(async () => { root.render(createElement(Probe, { which: "battery-2" })); });
    expect(shown).toBeNull();
    await act(async () => { root.unmount(); });
  });
});

describe("the export offered before a deletion", () => {
  it("asks for everything that will be erased, not for what the screen shows", async () => {
    const urls: string[] = [];
    fakeServer({ "GET /api/v1/history": { events: [], next_before: null }, "GET /api/v1/history/summary": { total: 0, oldest_at: null, newest_at: null, by_type: {}, last_24h: { events: 0, high_alerts: 0, node_incidents: 0, camera_incidents: 0 } } });
    const fake = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => { urls.push(url); return fake(url, init); }));
    const view = await mount(createElement(HistoryView, { origin: O, t }));
    await typeInto(view.host.querySelector<HTMLInputElement>("input[type=search]"), "radar");
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
    await view.click([...view.host.querySelectorAll("button")].find(button => button.textContent?.startsWith(t("clearHistory"))) ?? null);
    await view.click(byText(view.host, t("deleteAllScope")));
    urls.length = 0;
    await view.click(byText(view.host, t("exportFirst")));
    const asked = urls.find(url => url.includes("/api/v1/history?"))!;
    expect(asked).toContain("all=1");
    expect(asked).not.toContain("q=");
    await view.unmount();
  });
});

describe("the arming modes being edited", () => {
  const modes = (revision: number, name: string) => ({ revision, updated_at: "t", updated_by: "a", max: 8, profiles: RESERVED.map((id, index) => ({ id, name: index ? id : name, base: id as "away" | "stay" })) });
  it("are not written over by a new reading, and are saved against the revision they were taken from", async () => {
    const calls = fakeServer({ "PUT /api/v1/alarm/profiles": no });
    const { createRoot } = await import("react-dom/client");
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    const draw = (current: ReturnType<typeof modes>) => act(async () => { root.render(createElement(ArmProfilesEditor, { t, origin: O, current, zones: [], onSaved: noop, onConflict: noop })); });
    await draw(modes(1, "Away"));
    await act(async () => { (byText(host, t("apm_editor")) as HTMLButtonElement).click(); });
    await typeInto(host.querySelector<HTMLInputElement>(".apm-fields input"), "Holidays");
    await draw(modes(1, "Away"));
    expect(host.querySelector<HTMLInputElement>(".apm-fields input")!.value).toBe("Holidays");
    await draw(modes(2, "Somebody else"));
    expect(host.querySelector<HTMLInputElement>(".apm-fields input")!.value).toBe("Holidays");
    expect(host.textContent).toContain(t("apm_changed_elsewhere"));
    await act(async () => { (byText(host, t("apm_save")) as HTMLButtonElement).click(); });
    const sent = calls.find(call => call.method === "PUT")!.body as { revision: number };
    expect(sent.revision).toBe(1);
    await act(async () => { root.unmount(); });
  });
});

describe("editing a device", () => {
  const device = {
    id: "siren-1", name: "Siren", kind: "siren", category: "actuator", protocol: "wifi", location: "", expected_interval_s: 0, risk: "low", state: {}, online: true, last_seen: null, created_at: "2026-01-01T00:00:00Z", can_command: true,
    source: { type: "mqtt", topic: "own/siren/state" }, commands: { mqtt: { topic: "own/siren/set", on: "GO" }, http: { on: true, off: false, toggle: false } },
  };
  const edit = async () => {
    const calls = fakeServer({ "PATCH /api/v1/devices/siren-1": device });
    const view = await mount(createElement(DevicesView, { t, origin: O, devices: [device] as never, reload: noop, placedIds: new Set<string>(), onPlace: noop, now: 0 }));
    await view.click(byText(view.host, t("editUser")));
    return { calls, view };
  };
  const save = (view: Awaited<ReturnType<typeof mount>>) => view.click(byText(view.host, t("saveDevice")));
  it("keeps its connection when only its name changes, even after looking at the advanced settings", async () => {
    const { calls, view } = await edit();
    await view.click([...view.host.querySelectorAll("button")].find(button => button.textContent?.startsWith(t("advanced"))) ?? null);
    await typeInto(view.host.querySelector<HTMLInputElement>(".device-form input"), "Big siren");
    await save(view);
    const sent = calls.find(call => call.method === "PATCH")!.body as Record<string, unknown>;
    expect(sent.name).toBe("Big siren");
    expect(sent).not.toHaveProperty("commands");
    expect(sent).not.toHaveProperty("source");
    await view.unmount();
  });
  it("sends only the state topic when that is what changed, and shows the one the server has", async () => {
    const { calls, view } = await edit();
    await view.click([...view.host.querySelectorAll("button")].find(button => button.textContent?.startsWith(t("advanced"))) ?? null);
    const topic = [...view.host.querySelectorAll<HTMLInputElement>(".advanced input")][0]!;
    expect(topic.value).toBe("own/siren/state");
    await typeInto(topic, "own/siren/other");
    await save(view);
    const sent = calls.find(call => call.method === "PATCH")!.body as Record<string, unknown>;
    expect(sent.source).toMatchObject({ topic: "own/siren/other" });
    expect(sent).not.toHaveProperty("commands");
    await view.unmount();
  });
});

describe("an order the server refuses", () => {
  it("says that only an administrator may, for an automation that switches a circuit", async () => {
    fakeServer({ "POST /api/v1/automations/x/run": refuse(403, "admin_required") });
    const automation = { id: "x", name: "Lights", enabled: true, trigger: { type: "mode" as const, mode: "armed" as const }, when_mode: "any" as const, actions: [{ type: "notify" as const }] };
    const view = await mount(createElement(AutomationsView, { t, origin: O, automations: [automation] as never, reload: noop, devices: [], now: 0 }));
    const run = [...view.host.querySelectorAll("button")].find(button => /run/i.test(button.textContent ?? ""));
    await view.click(run ?? null);
    await view.settle();
    expect(view.host.textContent).toContain(t("api_code_admin_required"));
    await view.unmount();
  });
  it("says that the camera changed while it was searched", () => {
    for (const locale of locales) expect(errorText(key => text(locale, key), new ApiError(409, "camera_changed"), "srv_err_")).toBe(text(locale, "api_code_camera_changed"));
    expect(text("en", "api_code_camera_changed")).not.toBe("api_code_camera_changed");
  });
});

describe("lines of the audit trail that could not be read", () => {
  it("are told when the incident file is downloaded", async () => {
    fakeServer({ "GET /api/v1/admin/incident": { audit_unreadable: 3 } });
    const view = await mount(createElement(InstallationPanel, { t: (key: string) => text("en", key), origin: O, isAdmin: true }));
    const [from, to] = [...view.host.querySelectorAll<HTMLInputElement>("input[type=datetime-local]")];
    await typeInto(from!, "2026-01-01T10:00");
    await typeInto(to!, "2026-01-01T11:00");
    await view.click(byText(view.host, t("in_inc_button")));
    expect(view.host.textContent).toContain(t("audit_unreadable").replace("{0}", "3"));
    await view.unmount();
  });
});

describe("remote access", () => {
  it("asks for the code of the authenticator to show a peer and to stop the dynamic name", async () => {
    const needsCode = () => new Response(JSON.stringify({ error: "totp_required", code: "totp_required" }), { status: 403, headers: { "Content-Type": "application/json" } });
    fakeServer({
      "GET /api/v1/admin/remote": { wireguard: { tool: true, script: true, configured: true, running: true, qr: false, endpoint: "home:51820", peers: [{ name: "phone", address: "10.0.0.2" }] }, ddns: { script: true, configured: true, name: "a.example" } },
      "GET /api/v1/admin/remote/wireguard/peers/phone": needsCode, "POST /api/v1/admin/remote/ddns/remove": needsCode,
    });
    const view = await mount(createElement("div", null, createElement(RemoteAccessSetup, { t, origin: O } as never), createElement(TotpHost)));
    await view.settle();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await view.click(byText(view.host, t("rem_ddns_stop")));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(view.host.querySelector("[data-testid=totp-code]")).toBeNull();
    confirm.mockReturnValue(true);
    for (const label of [t("rem_vpn_show"), t("rem_ddns_stop")]) {
      await view.click(byText(view.host, label));
      expect(view.host.querySelector("[data-testid=totp-code]"), label).not.toBeNull();
      await view.click(byText(view.host, t("cancelAction")));
    }
    await view.unmount();
  });
});

describe("a menu that fails to draw", () => {
  it("says so and leaves the rest of the page", async () => {
    vi.spyOn(console, "error").mockImplementation(noop);
    const Broken = () => { throw new Error("boom"); };
    const view = await mount(createElement("div", null, createElement(ErrorBoundary, { t, children: createElement(Broken) }), createElement("p", null, "the rest")));
    expect(view.host.querySelector("[data-testid=error-boundary]")?.textContent).toContain(t("eb_menu"));
    expect(view.host.textContent).toContain("the rest");
    await view.unmount();
    for (const source of [appSource, mainSource]) expect(source).toContain("<ErrorBoundary ");
  });
});

describe("a battery operation opened from the history", () => {
  it("asks for the serial number again before executing", async () => {
    const operation = { id: "op1", node: "solar-1", port: 1, op: "set_clock", stage: "armed", params: {}, actor: "ana", updated_at: "2026-01-02T10:00:00Z", canonical: "set_clock", risk: "low" };
    const calls = fakeServer({
      "GET /api/v1/solar/battery-ops/catalog": { enabled: true, catalog: { version: 1, ops: [], models: [], limit_groups: [], protections: [], expert_blocked: [], limits: {}, refusals: [] } },
      "GET /api/v1/solar/battery-ops": { enabled: true, operations: [operation] }, "GET /api/v1/solar": { devices: [] },
      "GET /api/v1/solar/battery-ops/op1": operation, "POST /api/v1/solar/battery-ops/op1/execute": operation,
    });
    const view = await mount(createElement(BatteryMaintenance, { t, origin: O, isAdmin: true }));
    await view.click(byText(view.host, t("bm_open")));
    const execute = () => byText(view.host, t("bm_execute")) as HTMLButtonElement;
    expect(execute().disabled).toBe(true);
    await typeInto(view.host.querySelector<HTMLInputElement>("[data-testid=serial-reopened]"), "ABC1234567");
    await view.click(execute());
    expect(calls.find(call => call.path.endsWith("/execute"))!.body).toEqual({ serial: "ABC1234567" });
    await view.unmount();
  });
});

describe("the home screen and the zone sensors when a reading fails", () => {
  it("do not say that all is clear", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    fakeServer({});
    const model = { terrain: INITIAL_TERRAIN, buildings: [], openings: [], roofItems: [], wallLamps: [], features: [], cameras: [], sensors: [], placements: [] };
    const view = await mount(createElement(OverviewView, { t, origin: O, mode: "armed", toggleMode: noop, demo: false, nodes: [], cameras: [], reachability: {}, devices: [], alarms: null, model, dimensions: INITIAL_DIMENSIONS, setView: noop, onDevice: noop, now: 0 }));
    expect(view.host.textContent).not.toContain(t("allClear"));
    expect(view.host.textContent).not.toContain(t("nothingToAttend"));
    expect(view.host.textContent).toContain(t("al_unread"));
    await view.unmount();
  });
  it("offer no save for zone sensors that could not be read", async () => {
    fakeServer({});
    const node = { node_id: "alarm-1", stale: false, last_seen: "2026-01-02T10:00:00Z", state: { zones: [], open_zones: [], events: [], phase: "disarmed" } };
    const view = await mount(createElement(AlarmPanelsView, { t, origin: O, nodes: { nodes: [node], totals: { nodes: 1, stale: 0, armed: 0, sounding: 0 } } as never, unreachable: false, isAdmin: false, now: 0 }));
    await view.settle();
    expect(view.host.querySelector("[data-testid=read-failed]")).not.toBeNull();
    await view.unmount();
  });
});

describe("the radar map when the server stops answering", () => {
  it("says that what it holds is old", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    fakeServer({ "GET /api/v1/status": no });
    const model = { terrain: INITIAL_TERRAIN, buildings: [], openings: [], roofItems: [], wallLamps: [], features: [], cameras: [], sensors: [], placements: [] };
    const { createRoot } = await import("react-dom/client");
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(RadarView, { t, origin: O, nodes: [], model: model as never, dimensions: INITIAL_DIMENSIONS, forget: noop, openZones: noop, setSensors: noop })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(host.querySelector("[data-testid=radar-stale]")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(host.querySelector("[data-testid=radar-stale]")).not.toBeNull();
    await act(async () => { root.unmount(); });
  });
});
