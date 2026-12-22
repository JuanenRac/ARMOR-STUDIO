// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { ApiError } from "./transport";

const O = "http://armor.local:8080/";
let calls: Array<{ url: string; init: RequestInit }> = [];
let answer: () => Response;

beforeEach(() => {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => { calls.push({ url, init }); return answer(); }));
});
afterEach(() => vi.unstubAllGlobals());

describe("the diagnostic files a node hands over", () => {
  it("keeps the text as it came, with its file name and type, and does not trim a final line break", async () => {
    answer = () => new Response('{"detail":"package"}\n', { status: 200 });
    expect(await api.downloadDiagnosticPackage(O, "n-1")).toEqual({ filename: "armor-diagnostics-n-1.json", text: '{"detail":"package"}\n', mime: "application/json" });
    answer = () => new Response("line one\nline two\n", { status: 200 });
    expect(await api.downloadDiagnosticLog(O, "n-1")).toEqual({ filename: "armor-log-n-1.txt", text: "line one\nline two\n", mime: "text/plain" });
  });
  it("asks for the right type, with the session, and joins the origin without a double slash", async () => {
    answer = () => new Response("x", { status: 200 });
    await api.downloadDiagnosticPackage(O, "n");
    await api.downloadDiagnosticLog(O, "n");
    expect(calls.map(call => call.url)).toEqual(["http://armor.local:8080/api/v1/nodes/n/diagnostics/package?download=1", "http://armor.local:8080/api/v1/nodes/n/diagnostics/log?download=1"]);
    expect(calls.map(call => new Headers(call.init.headers).get("Accept"))).toEqual(["application/json", "text/plain"]);
    expect(calls.every(call => call.init.credentials === "include")).toBe(true);
  });
  it("accepts an empty file", async () => {
    answer = () => new Response("", { status: 200 });
    expect((await api.downloadDiagnosticLog(O, "n")).text).toBe("");
  });
  it("says there is no package or log on a 404, and generic on every other failure", async () => {
    answer = () => new Response("{}", { status: 404 });
    await expect(api.downloadDiagnosticPackage(O, "n")).rejects.toMatchObject({ status: 404, code: "no_package" });
    await expect(api.downloadDiagnosticLog(O, "n")).rejects.toMatchObject({ status: 404, code: "no_log" });
    for (const status of [400, 401, 403, 500, 503]) {
      answer = () => new Response("{}", { status });
      await expect(api.downloadDiagnosticPackage(O, "n")).rejects.toMatchObject({ status, code: "generic" });
      await expect(api.downloadDiagnosticLog(O, "n")).rejects.toBeInstanceOf(ApiError);
    }
  });
  it("lets a call that never got an answer fail as it is", async () => {
    answer = () => { throw new TypeError("network down"); };
    await expect(api.downloadDiagnosticLog(O, "n")).rejects.toThrow("network down");
  });
});

describe("the energy history as a file", () => {
  const question = { kind: "grid" as const, subject: "meter 1", step: "1h" as const, from: 0 };
  it("asks for the CSV with the format set, a zero start kept and no compare unless it is asked", async () => {
    answer = () => new Response("a,b\n1,2\n", { status: 200 });
    expect(await api.readEnergyCsv(O, question)).toBe("a,b\n1,2\n");
    expect(calls[0].url).toBe("http://armor.local:8080/api/v1/energy/history?kind=grid&subject=meter+1&step=1h&from=0&format=csv");
    expect(new Headers(calls[0].init.headers).get("Accept")).toBe("text/csv");
    await api.readEnergyCsv(O, { ...question, compare: false });
    expect(calls[1].url).toBe(calls[0].url);
    await api.readEnergyCsv(O, { ...question, compare: true });
    expect(calls[2].url).toBe("http://armor.local:8080/api/v1/energy/history?kind=grid&subject=meter+1&step=1h&from=0&compare=1&format=csv");
  });
  it("keeps a negative or fractional start as the number it is written", async () => {
    answer = () => new Response("", { status: 200 });
    await api.readEnergyCsv(O, { ...question, from: -1 });
    await api.readEnergyCsv(O, { ...question, from: 1.5 });
    expect(calls.map(call => new URL(call.url).searchParams.get("from"))).toEqual(["-1", "1.5"]);
  });
  it("reads the code of a refusal of the CSV and of the export, 403 being forbidden", async () => {
    answer = () => new Response(JSON.stringify({ code: "too_much" }), { status: 413 });
    await expect(api.readEnergyCsv(O, question)).rejects.toMatchObject({ status: 413, code: "too_much" });
    await expect(api.readEnergyExport(O)).rejects.toMatchObject({ status: 413, code: "too_much" });
    answer = () => new Response("<html>", { status: 403 });
    await expect(api.readEnergyExport(O)).rejects.toMatchObject({ code: "forbidden" });
    answer = () => new Response("<html>", { status: 500 });
    await expect(api.readEnergyCsv(O, question)).rejects.toMatchObject({ code: "generic" });
  });
  it("gives the export as the bytes it came with", async () => {
    answer = () => new Response(new Uint8Array([0x1f, 0x8b, 0, 255]), { status: 200 });
    const blob = await api.readEnergyExport(O);
    expect(blob.size).toBe(4);
    expect(new Headers(calls[0].init.headers).get("Accept")).toBe("application/gzip");
  });
});
