// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// Every order the maintenance agent may ask a one-time code for must be able to carry it, and every screen that gives it must ask for it when the agent does.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { changeAutoUpdates, changeStaging, ddnsSetup, runConsole, startUpdates, systemAction, vpnSetup } from "./api";
import { MAINT_TOTP_HEADER, withTotp } from "./api/withTotp";

const O = "http://armor.local:18080/";
const code = { [MAINT_TOTP_HEADER]: "123456" };
afterEach(() => { vi.unstubAllGlobals(); });

describe("the code of the authenticator", () => {
  it.each([
    ["system upgrade", () => systemAction(O, "upgrade", "full", code)],
    ["system reboot", () => systemAction(O, "reboot", undefined, code)],
    ["automatic updates", () => changeAutoUpdates(O, { enabled: true }, code)],
    ["staged server", () => changeStaging(O, true, code)],
    ["console", () => runConsole(O, "uptime", "/root", 60, code)],
    ["VPN set-up", () => vpnSetup(O, { endpoint: "home.example.org" }, code)],
    ["dynamic DNS set-up", () => ddnsSetup(O, { provider: "duckdns", domain: "example" }, code)],
    ["forced update", () => startUpdates(O, ["server"], true, code)],
  ])("is sent with: %s", async (_name, call) => {
    const sent: Headers[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: RequestInit) => { sent.push(new Headers(init?.headers)); return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }); }));
    await call();
    expect(sent.at(-1)?.get(MAINT_TOTP_HEADER)).toBe("123456");
  });

  it("is asked for when the agent wants it", async () => {
    let tries = 0;
    vi.stubGlobal("fetch", vi.fn(async () => (tries++ === 0 ? new Response(JSON.stringify({ error: "totp_required" }), { status: 401, headers: { "Content-Type": "application/json" } }) : new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }))));
    await withTotp(headers => systemAction(O, "reboot", undefined, headers), async () => "123456");
    expect(tries).toBe(2);
  });
});

describe("the screens", () => {
  it.each([["UpdatesPanel", ["startUpdates", "systemAction", "rollbackUpdate"]], ["AutoUpdatesCard", ["changeAutoUpdates"]], ["StagingCard", ["changeStaging"]], ["ConsolePanel", ["runConsole"]], ["RemoteAccessSetup", ["vpnSetup", "ddnsSetup"]]] as const)("%s asks for the code", (screen, orders) => {
    const source = readFileSync(`src/${screen}.tsx`, "utf8");
    for (const order of orders) expect(source).toContain(`withTotp(headers => ${order}(`);
  });
});
