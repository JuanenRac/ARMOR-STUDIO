// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BatteryServicePanel, serviceError } from "./BatteryServicePanel";
import { ApiError, type ServiceBoard, type ServiceSessionLive } from "./api";
import { CASE_PATH, QUESTION_ANSWERS, SERVICE_CASES, STEP_TARGETS } from "./batteryServiceModel";
import { batteryServiceCatalogues } from "./batteryServiceText";
import { batteryMoveCatalogues } from "./batteryMoveText";
import { locales, requiredUiKeys, text } from "./i18n";

// The camera is not there in a test: the scanner is a button that hands the panel the text of the sticker held in `scan.text`.
const scan = vi.hoisted(() => ({ text: "" }));
vi.mock("./QrScanner", async () => {
  const { createElement: h } = await import("react");
  return { QrScanner: (props: { onText: (text: string) => boolean; testId?: string }) => h("button", { type: "button", "data-testid": `${props.testId}-feed`, onClick: () => { props.onText(scan.text); } }, "feed") };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const O = "http://armor.local:8080";
const t = (key: string) => text("en", key);
const SESSION = "0123456789abcdef";
const session = (over: Partial<ServiceSessionLive> = {}): ServiceSessionLive => ({
  node: "solar-1", device: "battery-1", session_id: SESSION, case: "short", phase: "preparing", group_data: "reading", elapsed_s: 0, expected_s: 3600, overdue: false, question: "none", by: "ana", at_ms: 1_700_000_000_000, position: 4, battery: { serial: "PPT4", brand: "pylontech" }, ...over,
});
const stack = Array.from({ length: 8 }, (_, index) => ({ n: index + 1, present: true, serial: `PPT${index + 1}`, voltage_v: 51.2 }));
const overview = { devices: [{ node_id: "solar-1", device: "battery-1", kind: "battery", received_at: "", stale: false, reading: { kind: "battery", node_id: "solar-1", device: "battery-1", manufacturer: "Pylontech", modules: 8, stack } }], waiting: [], totals: {}, catalog: {} };

let host: HTMLDivElement;
let root: Root;
const posts: Array<Record<string, unknown>> = [];
let board: ServiceBoard;
let book: unknown[];
let refuse = "";

beforeEach(() => {
  posts.length = 0; refuse = ""; scan.text = "";
  board = { enabled: true, sessions: [], orders: [] };
  book = [];
  vi.stubGlobal("confirm", () => true);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (init.method === "POST" && url.endsWith("/api/v1/solar/service")) {
      if (refuse) return json({ error: "no", code: refuse }, 403);
      const body = JSON.parse(init.body as string) as Record<string, unknown>;
      posts.push(body);
      return json({ id: "1", node: body.node, device: body.device, op: body.op, session_id: SESSION, state: "waiting", at_ms: 1, by: "ana" }, 202);
    }
    if (url.endsWith("/api/v1/solar/service")) return json(board);
    if (url.endsWith("/api/v1/solar/batteries")) return json({ batteries: book });
    if (url.endsWith("/api/v1/solar")) return json(overview);
    return json({}, 404);
  }));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

const settle = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
const show = async (isAdmin = true, canOperate = false) => { act(() => root.unmount()); root = createRoot(host); await act(async () => { root.render(createElement(BatteryServicePanel, { t, origin: O, isAdmin, canOperate })); }); await settle(); await settle(); };
const find = <T extends Element>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`);
const click = async (id: string) => { await act(async () => { find<HTMLElement>(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await settle(); };
const choose = async (id: string, value: string) => {
  const element = find<HTMLSelectElement | HTMLInputElement>(id)!;
  const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value); element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
};

describe("the service mode panel", () => {
  it("shows nothing to somebody who is not an administrator", async () => {
    await show(false);
    expect(host.textContent).toBe("");
  });

  it("lets an operator open the stops that bring the same battery back or add one, not retire one", async () => {
    await show(false, true);
    expect([...find<HTMLSelectElement>("service-case")!.options].map(option => option.value)).toEqual(["short", "add"]);
    board = { enabled: true, sessions: [session({ phase: "awaiting_answer", question: "overdue", overdue: true })], orders: [] };
    await show(false, true);
    expect(find("service-answer-keep_waiting")).not.toBeNull();
    expect(find("service-answer-leave_retired")).toBeNull();
  });

  it("offers an administrator the cases, the moving out of a battery among them, and the choice of leaving a battery retired", async () => {
    await show();
    expect([...find<HTMLSelectElement>("service-case")!.options].map(option => option.value)).toEqual(["short", "long", "swap", "add", "move_out"]);
    board = { enabled: true, sessions: [session({ phase: "awaiting_answer", question: "overdue", overdue: true, overdue_s: 600, reconciled: true })], orders: [] };
    await show();
    expect(find("service-answer-leave_retired")).not.toBeNull();
    expect(find("service-overdue")?.textContent).toContain("10 min");
    expect(find("service-reconciled")).not.toBeNull();
  });

  it("says it is off, and offers nothing to start, when the server has it off", async () => {
    board = { enabled: false, sessions: [], orders: [] };
    await show();
    expect(find("service-off")?.textContent).toContain("Battery service mode");
    expect(find("service-start")).toBeNull();
  });

  it("opens a session for the battery chosen from the list, with the warnings of what taking it out does", async () => {
    await show();
    expect(find("service-none-open")).not.toBeNull();
    await choose("service-module", "4");
    const preview = find("service-preview")!.textContent!;
    expect(preview).toContain("communication chain");
    expect(preview).toContain("Positions 4 to 8 (5 modules)");
    await click("service-open");
    expect(posts).toEqual([{ node: "solar-1", device: "battery-1", op: "start", case: "short", expected_minutes: 60, origin: "studio", battery: { serial: "PPT4", brand: "pylontech" }, position: 4 }]);
    expect(find("service-note")?.textContent).toContain("Order sent");
  });

  it("keeps the battery and the place asked for at the start when the list of the server does not carry them, and lets go when the session is over", async () => {
    await show();
    await choose("service-module", "4");
    await click("service-open");
    board = { enabled: true, sessions: [session({ position: undefined, battery: undefined })], orders: [] };
    const refresh = async () => { await act(async () => { [...host.querySelectorAll("button")].find(button => button.textContent === "Refresh service mode")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await settle(); };
    await refresh();
    expect(find("service-warnings")?.textContent).toContain("Positions 4 to 8 (5 modules)");
    board = { enabled: true, sessions: [session({ phase: "closed", outcome: "reinstated", position: undefined, battery: undefined })], orders: [] };
    await refresh();
    board = { enabled: true, sessions: [session({ session_id: "fedcba9876543210", position: undefined, battery: undefined })], orders: [] };
    await refresh();
    expect(find("service-warnings")?.textContent ?? "").not.toContain("Positions 4 to 8");   // another session of the same group does not inherit it
  });

  it("does not open a session until a battery is chosen, except when one is added", async () => {
    await show();
    expect(find<HTMLButtonElement>("service-open")!.disabled).toBe(true);
    await choose("service-case", "add");
    expect(find<HTMLButtonElement>("service-open")!.disabled).toBe(false);
    await click("service-open");
    expect(posts[0]).toEqual({ node: "solar-1", device: "battery-1", op: "start", case: "add", expected_minutes: 60, origin: "studio" });
  });

  it("chooses the group and the place by the sticker of the slot, and the module by the sticker of the battery", async () => {
    await show();
    scan.text = "ARMOR-SLOT:solar-1:battery-1:6";
    await click("service-scan-start");
    await click("service-start-scanner-feed");
    expect(find<HTMLSelectElement>("service-module")!.value).toBe("6");
    scan.text = "ARMOR-BAT:pylontech:ppt2";
    await click("service-scan-start");
    await click("service-start-scanner-feed");
    expect(find<HTMLSelectElement>("service-module")!.value).toBe("2");
  });

  it("refuses a sticker that is not of this group, or not a sticker of the system", async () => {
    await show();
    await click("service-scan-start");
    scan.text = "ARMOR-BAT:pylontech:OTHER";
    await click("service-start-scanner-feed");
    expect(host.textContent).toContain("not in the chosen group");
    scan.text = "hello";
    await click("service-start-scanner-feed");
    expect(host.textContent).toContain("not a battery or slot sticker");
    expect(find<HTMLSelectElement>("service-module")!.value).toBe("");
  });

  it("tells a long expected time that is too big and a missing serial number", async () => {
    await show();
    await choose("service-module", "3");
    await choose("service-minutes", "50000");
    expect(find<HTMLButtonElement>("service-open")!.disabled).toBe(true);
    await choose("service-minutes", "120");
    expect(find<HTMLButtonElement>("service-open")!.disabled).toBe(false);
  });

  it("walks a session: what to do in each phase, the steps it may take and no others, and the cancel asks first", async () => {
    board = { enabled: true, sessions: [session()], orders: [] };
    await show();
    const card = find("service-session-solar-1-battery-1")!;
    expect(card.textContent).toContain("Preparing");
    expect(find("service-warnings")?.textContent).toContain("Before you start");
    expect(find("service-instruction")?.textContent).toContain("switch the group off");
    expect([...card.querySelectorAll("[data-testid^='service-step-']")].map(item => item.getAttribute("data-testid"))).toEqual(["service-step-group_off"]);
    await click("service-step-group_off");
    expect(posts).toEqual([{ node: "solar-1", device: "battery-1", session_id: SESSION, op: "step", to: "group_off" }]);
    posts.length = 0;
    await click("service-cancel");
    expect(posts).toEqual([{ node: "solar-1", device: "battery-1", session_id: SESSION, op: "cancel", reason: "cancelled from Studio" }]);
  });

  it("does not cancel when the person says no", async () => {
    vi.stubGlobal("confirm", () => false);
    board = { enabled: true, sessions: [session()], orders: [] };
    await show();
    await click("service-cancel");
    expect(posts).toEqual([]);
  });

  it("takes the group out of the alarms for the person to read: no data is not a fault", async () => {
    board = { enabled: true, sessions: [session({ phase: "removed", group_data: "partial", blind_from: 4 })], orders: [] };
    await show();
    expect(find("service-nodata")?.textContent).toContain("before position 4");
    board = { enabled: true, sessions: [session({ phase: "group_off", group_data: "none" })], orders: [] };
    await show();
    expect(find("service-nodata")?.textContent).toContain("not a fault");
  });

  it("guides the change of the master, and checks the two stickers of the removal without blocking", async () => {
    const master = session({ phase: "removed", position: 1, battery: { serial: "PPT1", brand: "pylontech" }, master_involved: true });
    board = { enabled: true, sessions: [master], orders: [] };
    await show();
    expect(find("service-master-guide")?.querySelectorAll("li")).toHaveLength(4);
    expect(find("service-removal")).not.toBeNull();
    const buttons = [...find("service-removal")!.querySelectorAll("button")];
    scan.text = "ARMOR-SLOT:solar-1:battery-1:3";
    await act(async () => { buttons[0].dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await click("service-scanner-feed");
    expect(find("service-removal")?.textContent).toContain("another position");
    expect(find<HTMLButtonElement>("service-step-group_on")!.disabled).toBe(false);
  });

  it("asks for the time that passed, and the extra minutes add to it", async () => {
    board = { enabled: true, sessions: [session({ phase: "removed", overdue: true, question: "overdue", elapsed_s: 4000 })], orders: [] };
    await show();
    expect(find("service-overdue")).not.toBeNull();
    expect(find("service-question")?.textContent).toContain("Keep waiting");
    await click("service-answer-keep_waiting");
    expect(posts[0]).toEqual({ node: "solar-1", device: "battery-1", session_id: SESSION, op: "answer", answer: "keep_waiting" });
  });

  it("registers a new battery only after its sticker is read", async () => {
    board = { enabled: true, sessions: [session({ case: "swap", phase: "awaiting_answer", question: "serial_new" })], orders: [] };
    await show();
    expect(find<HTMLButtonElement>("service-answer-new_battery")!.disabled).toBe(true);
    await click("service-answer-new_battery");
    expect(posts).toEqual([]);
    await click("service-answer-check_cable");
    expect(posts.pop()).toMatchObject({ op: "answer", answer: "check_cable" });
    // a sticker of a slot, one of a battery already in the group, and then the new one
    const feed = async (value: string) => { scan.text = value; await click("service-new-scanner-feed"); };
    const open = async () => { await act(async () => { [...host.querySelectorAll("button")].find(button => button.textContent === "Read the sticker of the new battery")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
    await open();
    await feed("ARMOR-SLOT:solar-1:battery-1:4");
    expect(find<HTMLButtonElement>("service-answer-new_battery")!.disabled).toBe(true);
    await feed("ARMOR-BAT:pylontech:PPT3");
    expect(host.textContent).toContain("already in this group");
    expect(find<HTMLButtonElement>("service-answer-new_battery")!.disabled).toBe(true);
    await open();
    await feed("ARMOR-BAT:pylontech:NEW0042");
    expect(find("service-new-read")?.textContent).toContain("NEW0042");
    expect(find<HTMLButtonElement>("service-answer-new_battery")!.disabled).toBe(false);
    await click("service-answer-new_battery");
    expect(posts.pop()).toEqual({ node: "solar-1", device: "battery-1", session_id: SESSION, op: "answer", answer: "new_battery", serial: "NEW0042", serial_source: "qr" });
  });

  it("does not take a sticker whose serial cannot go in an order", async () => {
    board = { enabled: true, sessions: [session({ case: "add", phase: "awaiting_answer", question: "serial_new" })], orders: [] };
    await show();
    await act(async () => { [...host.querySelectorAll("button")].find(button => button.textContent === "Read the sticker of the new battery")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    scan.text = "ARMOR-BAT:pylontech:AB%3ACD";
    await click("service-new-scanner-feed");
    expect(host.textContent).toContain("does not fit what the system accepts");
    expect(find<HTMLButtonElement>("service-answer-new_battery")!.disabled).toBe(true);
  });

  it("compares the serial numbers it is told about and shows the difference of voltage", async () => {
    board = { enabled: true, sessions: [session({ phase: "awaiting_answer", question: "voltage_mismatch", voltage_delta_mv: 740, modules_expected: ["A", "B"], modules_seen: [{ n: 1, serial: "A" }, { n: 2, serial: "Z" }] })], orders: [] };
    await show();
    expect(host.textContent).toContain("740 mV");
    expect(find("service-serials")?.querySelectorAll("tr.bad")).toHaveLength(1);
    expect(find("service-answer-accept_voltage")).not.toBeNull();
  });

  it("closes in the checking phases only", async () => {
    board = { enabled: true, sessions: [session({ phase: "removed" })], orders: [] };
    await show();
    expect(find("service-close")).toBeNull();
    board = { enabled: true, sessions: [session({ phase: "verifying" })], orders: [] };
    await show();
    await click("service-close");
    expect(posts[0]).toEqual({ node: "solar-1", device: "battery-1", session_id: SESSION, op: "close" });
  });

  it("does not offer a group that already has an open session, and lists the ended ones", async () => {
    board = { enabled: true, sessions: [session(), session({ session_id: "fedcba9876543210", node: "solar-2", phase: "closed", outcome: "replaced" })], orders: [] };
    await show();
    expect(find("service-no-groups")).not.toBeNull();   // the only group has its session open
    expect(find("service-ended")?.textContent).toContain("replaced");
  });

  it("says what the server refused, in words", async () => {
    await show();
    await choose("service-case", "add");
    refuse = "service_disabled";
    await click("service-open");
    expect(find("service-note")?.textContent).toContain("not turned on");
    refuse = "something_new";
    await click("service-open");
    expect(find("service-note")?.textContent).toContain("something_new");
    expect(serviceError(t, new ApiError(409, "busy"))).toContain("open session");
  });

  it("says who has a busy group when the server names them, and keeps the plain words when it does not", () => {
    expect(serviceError(t, new ApiError(409, "busy", "ana"))).toContain("ana");
    expect(serviceError(t, new ApiError(409, "busy", "ana"))).not.toContain("{0}");
    expect(serviceError(t, new ApiError(409, "busy", undefined))).toContain("open session");
    expect(serviceError(t, new ApiError(409, "other", "ana"))).not.toContain("ana");
  });

  it("tells at the top, as an alert, that a move stopped half way", async () => {
    await show();
    expect(find("service-transit-alert")).toBeNull();
    book = [{ serial: "PPT5", brand: "pylontech", status: "in_transit", events: [{ kind: "installed", at_ms: 1 }] }];
    await show();
    expect(find("service-transit-alert")?.textContent).toContain("1 battery");
    expect(find("service-transit-alert")?.getAttribute("role")).toBe("alert");
    book = [];
    board = { enabled: true, sessions: [session({ case: "move_in", phase: "verifying", link_session_id: "aaaaaaaaaaaaaaaa", link_warning: "partner_cancelled" })], orders: [] };
    await show();
    expect(find("service-transit-alert")).not.toBeNull();
    expect(find("service-link-warning")?.getAttribute("role")).toBe("alert");
  });

  it("tells that the node did not answer the last order", async () => {
    board = { enabled: true, sessions: [], orders: [{ id: "1", node: "solar-1", device: "battery-1", op: "start", session_id: SESSION, state: "no_answer", at_ms: 1, by: "ana" }] };
    await show();
    expect(find("service-order-result")?.textContent).toContain("did not answer");
  });

  it("lists the book by serial number with its history, and searches it", async () => {
    book = [
      { serial: "PPT4", brand: "pylontech", status: "retired", node: "solar-1", device: "battery-1", position: 4, cycles: 812, events: [{ kind: "installed", at_ms: 1_700_000_000_000 }, { kind: "retired", at_ms: 1_700_100_000_000, by: "ana", reason: "worn" }] },
      { serial: "NEW1", brand: "pylontech", status: "installed", events: [{ kind: "installed", at_ms: 1_700_200_000_000 }] },
    ];
    await show();
    expect(find("service-book-PPT4")?.textContent).toContain("retired");
    expect(find("service-book-PPT4")?.textContent).toContain("812 cycles");
    expect(find("service-book-PPT4")?.textContent).toContain("worn");
    await choose("service-book-search", "new1");
    expect(find("service-book-PPT4")).toBeNull();
    expect(find("service-book-NEW1")).not.toBeNull();
  });

  it("names the module of a session by its serial as the list of the server says it, and a key the owner made up", async () => {
    board = { enabled: true, sessions: [{ ...session({ phase: "removed" }), battery: "SYN-7K2", synthetic: true, brand: "ant", position: 3 } as unknown as ServiceSessionLive], orders: [] };
    await show();
    expect(find("service-battery")?.textContent).toContain("SYN-7K2");
    expect(find("service-synthetic")?.textContent).toBe("key made up by the owner");
    board = { enabled: true, sessions: [{ ...session({ phase: "removed" }), battery: "PPT4" } as unknown as ServiceSessionLive], orders: [] };
    await show();
    expect(find("service-battery")?.textContent).toBe("PPT4");
    expect(find("service-synthetic")).toBeNull();
  });

  it("asks to check the cable when a serial is seen twice, tells which, and offers no other answer", async () => {
    board = { enabled: true, sessions: [session({ phase: "awaiting_answer", question: "serial_conflict", serial_conflict: ["PPT4", "PPT9"] })], orders: [] };
    await show();
    expect(find("service-question")?.textContent).toContain("appears twice");
    expect(find("service-conflict")?.textContent).toContain("PPT4, PPT9");
    expect([...host.querySelectorAll("[data-testid^=service-answer-]")].map(button => button.getAttribute("data-testid"))).toEqual(["service-answer-check_cable"]);
  });

  it("tells what is wrong with the two halves of a move", async () => {
    board = { enabled: true, sessions: [session({ case: "move_out", phase: "removed", link_warning: "partner_open" })], orders: [] };
    await show();
    expect(find("service-link-warning")?.textContent).toContain("still open");
    board = { enabled: true, sessions: [session({ case: "move_in", phase: "verifying", link_session_id: "aaaaaaaaaaaaaaaa", link_warning: "partner_cancelled" })], orders: [] };
    await show();
    expect(find("service-link-warning")?.textContent).toContain("was cancelled");
  });

  it("opens the taking out of a battery for a move, for an administrator only", async () => {
    await show();
    await choose("service-case", "move_out");
    await choose("service-module", "4");
    await click("service-open");
    expect(posts).toEqual([{ node: "solar-1", device: "battery-1", op: "start", case: "move_out", expected_minutes: 60, origin: "studio", battery: { serial: "PPT4", brand: "pylontech" }, position: 4 }]);
    await show(false, true);
    expect([...find<HTMLSelectElement>("service-case")!.options].map(option => option.value)).toEqual(["short", "add"]);
  });

  it("lists the batteries on the way and puts one into a group with a move in tied to the session that took it out", async () => {
    const OUT = "0011223344556677";
    book = [
      { serial: "PPT4", brand: "pylontech", status: "in_transit", events: [{ kind: "installed", at_ms: 1 }, { kind: "service_end", at_ms: 2, node: "solar-2", device: "battery-9", reason: "moved_out", session_id: OUT }] },
      { serial: "NEW1", brand: "pylontech", status: "installed", events: [] },
      { serial: "PPT5", brand: "pylontech", status: "in_transit", events: [{ kind: "installed", at_ms: 1 }] },
    ];
    await show();
    expect(find("service-move-PPT4")?.textContent).toContain("from solar-2 / battery-9");
    expect(find("service-move-NEW1")).toBeNull();
    expect(find("service-move-PPT5")).toBeNull();   // it does not say which session took it out: a move in cannot be tied to it
    expect(find<HTMLButtonElement>("service-move-in")!.disabled).toBe(true);   // its sticker has not been read
    await click("service-move-scan");
    scan.text = "ARMOR-BAT:pylontech:PPT9";
    await click("service-move-scanner-feed");
    expect(host.textContent).toContain("another battery");
    expect(find<HTMLButtonElement>("service-move-in")!.disabled).toBe(true);
    await click("service-move-scan");
    scan.text = "ARMOR-BAT:pylontech:ppt4";
    await click("service-move-scanner-feed");
    expect(find<HTMLButtonElement>("service-move-in")!.disabled).toBe(false);
    expect([...find<HTMLSelectElement>("service-move-address")!.options].map(option => option.value)).toEqual(["9", "10", "11", "12", "13", "14", "15", "16"]);
    await click("service-move-in");
    expect(posts).toEqual([{ node: "solar-1", device: "battery-1", op: "start", case: "move_in", link_session_id: OUT, expected_minutes: 60, origin: "studio", position: 9, battery: { serial: "PPT4", brand: "pylontech" } }]);
    await show(false, true);
    expect(find("service-move-in")).toBeNull();
    expect(find("service-moves")?.textContent).toContain("administrator");
  });

  it("marks a made-up key in the book and says where a moved battery came from", async () => {
    book = [{ serial: "SYN-7K2", synthetic: true, status: "installed", node: "solar-1", device: "battery-1", events: [{ kind: "moved", at_ms: 1_700_000_000_000, from_node: "solar-2", from_device: "battery-9" }] }];
    await show();
    expect(find("service-book-SYN-7K2")?.textContent).toContain("key made up by the owner");
    expect(find("service-book-SYN-7K2")?.textContent).toContain("from solar-2 / battery-9");
  });
});

describe("the words of the service mode", () => {
  const words = (locale: (typeof locales)[number]): Record<string, string> => ({ ...batteryServiceCatalogues[locale], ...batteryMoveCatalogues[locale] });
  const keys = (): string[] => {
    const list: string[] = [];
    for (const phase of ["preparing", "group_off", "removed", "rewired", "group_on", "verifying", "awaiting_answer", "closed", "cancelled"]) list.push(`bsv_phase_${phase}`);
    for (const phase of ["preparing", "group_off", "removed", "rewired", "group_on", "verifying", "awaiting_answer"]) list.push(`bsv_do_${phase}`);
    for (const name of SERVICE_CASES) list.push(`bsv_case_${name}`, `bsv_case_help_${name}`);
    for (const outcome of ["reinstated", "retired", "replaced", "added", "moved_out", "moved_in"]) list.push(`bsv_outcome_${outcome}`);
    for (const target of STEP_TARGETS) list.push(`bsv_step_${target}`);
    for (const [question, answers] of Object.entries(QUESTION_ANSWERS)) { list.push(`bsv_q_${question}`); for (const answer of answers) list.push(`bsv_a_${answer}`); }
    for (const warning of ["current_flowing", "master_removal", "chain_cut", "power_cycle_required", "bridge_possible", "voltage_check_needed"]) list.push(`bsv_warn_${warning}`);
    for (const problem of ["slot_other_group", "slot_other_position", "battery_other_serial", "battery_other_brand"]) list.push(`bsv_problem_${problem}`);
    for (const reason of ["no_scan", "not_battery", "already_in_group"]) list.push(`bsv_new_${reason}`);
    for (const kind of ["installed", "service_start", "service_end", "replaced_by", "replaces", "retired", "reinstated", "moved", "note"]) list.push(`bsv_event_${kind}`);
    for (const status of ["installed", "in_service", "in_transit", "retired"]) list.push(`bsv_status_${status}`);
    for (const code of ["generic", "service_disabled", "invalid_request", "unknown_device", "busy", "no_session", "wrong_phase", "rate_limited", "mqtt_unavailable", "elevation_required", "forbidden", "qr_required", "administrator_needed", "serial_conflict", "link_unknown", "link_mismatch", "link_open"]) list.push(`bsv_err_${code}`);
    for (const state of ["refused", "no_answer"]) list.push(`bsv_order_${state}`);
    for (let step = 1; step <= 4; step += 1) list.push(`bsv_master_${step}`);
    for (const warning of ["no_partner", "partner_open", "partner_cancelled"]) list.push(`bsv_link_${warning}`);
    list.push("bsv_synthetic", "bsv_conflict_serials", "bsv_moves_title", "bsv_moves_help", "bsv_moves_none", "bsv_move_from", "bsv_move_to", "bsv_move_address", "bsv_move_no_scan", "bsv_move_not_battery", "bsv_move_other_battery", "bsv_move_put_in", "bsv_move_admin_only", "bsv_event_from");
    list.push("bsv_err_busy_by", "bsv_transit_alert", "bsv_overdue_by", "bsv_reconciled", "sec_opt_batteryservice", "sec_opt_batteryservice_help", "sec_opt_batteryservice_warn");
    return list;
  };

  it("exist in the eight languages for every phrase the screen builds the name of", () => {
    expect(locales).toHaveLength(8);
    const missing: string[] = [];
    for (const locale of locales) for (const key of keys()) if ((words(locale)[key] ?? "").trim() === "") missing.push(`${locale}:${key}`);
    expect(missing).toEqual([]);
  });

  it("are all asked for by the screen or the options, and have the same {holes} in every language", () => {
    const english = words("en");
    expect(Object.keys(english).length).toBeGreaterThan(150);
    for (const key of Object.keys(english)) expect(requiredUiKeys, key).toContain(key);
    const holes = (value: string) => (value.match(/\{\d+\}/g) ?? []).sort().join(",");
    for (const locale of ["es", "de", "fr", "it", "ja", "zh", "pt"] as const) {
      const other = words(locale);
      expect(Object.keys(other).sort(), locale).toEqual(Object.keys(english).sort());
      for (const key of Object.keys(english)) expect(holes(other[key]), `${locale}:${key}`).toBe(holes(english[key]));
    }
  });

  it("name every phase of every case", () => {
    for (const name of SERVICE_CASES) for (const phase of CASE_PATH[name]) expect(t(`bsv_phase_${phase}`)).not.toBe(`bsv_phase_${phase}`);
  });
});
