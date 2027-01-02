// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
/** What the console does with the answers that are not a success: a drawing somebody saved first, a save that fails, an upload that asks for the password again or is refused. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, firmwareUpload, readElectrical, saveElectrical, saveSolarDesign } from "./api";
import { setElevationAsker } from "./api/transport";
import { uploadUpdateBundle } from "./api/updateBundle";
import { alarmAdapter } from "./alarm/useAlarmDesignSync";
import { electricalAdapter } from "./electrical/useElectricalSync";
import { networkAdapter } from "./network/useNetworkSync";
import { solarAdapter } from "./solarDesign/useSolarSync";

const origin = "http://server.test";
const answer = (status: number, body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const server = (...answers: Response[]) => {
  const fetch = vi.fn();
  for (const item of answers) fetch.mockResolvedValueOnce(item);
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
afterEach(() => { vi.unstubAllGlobals(); setElevationAsker(null); });

const drawings = [["electrical", "electrical", electricalAdapter], ["network", "network", networkAdapter], ["alarm", "alarm_design", alarmAdapter], ["solar", "solar_design", solarAdapter]] as const;

describe.each(drawings)("the %s drawing on the server", (_kind, field, adapter) => {
  it("is read under its own name", async () => {
    server(answer(200, { revision: 3, [field]: { kept: true } }));
    expect(await adapter.read(origin)).toEqual({ revision: 3, doc: { kept: true } });
  });

  it("is saved with the revision it was made from, and one saved by somebody else first is given back", async () => {
    const fetch = server(answer(200, { revision: 4 }), answer(409, { current: { revision: 9, [field]: { theirs: true } } }));
    expect(await adapter.save(origin, 3, { mine: true })).toMatchObject({ revision: 4 });
    expect(JSON.parse(fetch.mock.calls[0][1].body as string)).toMatchObject({ revision: 3, [field]: { mine: true } });
    expect(await adapter.save(origin, 3, { mine: true })).toEqual({ conflict: { revision: 9, doc: { theirs: true } } });
  });

  it("that cannot be saved is an error, never a quiet success", async () => {
    server(answer(500, "<html>the proxy</html>"));
    await expect(adapter.save(origin, 3, {})).rejects.toBeInstanceOf(ApiError);
  });
});

describe("a save and a read that fail", () => {
  it("keep the status, and a cut connection is passed on as it is", async () => {
    server(answer(403, {}));
    await expect(saveElectrical(origin, 1, {})).rejects.toMatchObject({ status: 403, code: "electrical_save_failed" });
    server(answer(401, {}));
    await expect(readElectrical(origin)).rejects.toMatchObject({ status: 401, code: "forbidden" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    await expect(saveSolarDesign(origin, 1, {})).rejects.toBeInstanceOf(TypeError);
  });
});

describe("the upload of an update file", () => {
  const file = new Blob(["update"]);
  const needsProof = () => answer(403, { code: "elevation_required" });

  it("asks for the password once and sends the file again", async () => {
    const asked = vi.fn().mockResolvedValue(true);
    setElevationAsker(asked);
    const fetch = server(needsProof(), answer(200, { plan_id: "p1" }));
    expect(await uploadUpdateBundle(origin, file)).toEqual({ plan_id: "p1" });
    expect([asked.mock.calls.length, fetch.mock.calls.length]).toEqual([1, 2]);
  });

  it("is not sent a third time, and not again when the person gives up", async () => {
    const asked = vi.fn().mockResolvedValue(true);
    setElevationAsker(asked);
    const twice = server(needsProof(), needsProof());
    await expect(uploadUpdateBundle(origin, file)).rejects.toMatchObject({ code: "elevation_required" });
    expect([asked.mock.calls.length, twice.mock.calls.length]).toEqual([1, 2]);
    setElevationAsker(vi.fn().mockResolvedValue(false));
    const once = server(needsProof());
    await expect(uploadUpdateBundle(origin, file)).rejects.toMatchObject({ status: 403 });
    expect(once).toHaveBeenCalledTimes(1);
  });
});

describe("the upload of a firmware image", () => {
  const image = new File(["firmware"], "node.bin");
  const headers = (fetch: ReturnType<typeof server>) => new Headers(fetch.mock.calls[0][1].headers);

  it("carries a signature only when the file given is one", async () => {
    const signature = "ab".repeat(64);
    let fetch = server(answer(201, { id: "u1" }));
    await firmwareUpload(origin, image, new File([`${signature}\n`], "node.bin.sig2"));
    expect(headers(fetch).get("X-Firmware-Signature")).toBe(signature);
    expect(headers(fetch).get("X-Firmware-Name")).toBe("node.bin");
    fetch = server(answer(201, { id: "u1" }));
    await expect(firmwareUpload(origin, image, new File(["not a signature"], "node.bin.sig2"))).rejects.toMatchObject({ code: "bad_signature_file" });
    expect(fetch).not.toHaveBeenCalled();
    await firmwareUpload(origin, new File(["x"], "\u56fa\u4ef6.bin"));
    expect(headers(fetch).get("X-Firmware-Name")).toBe("__.bin");
  });

  it("says the code of the refusal, or nothing particular for an answer that is not from the server", async () => {
    server(answer(413, { error: "too_large" }));
    await expect(firmwareUpload(origin, image)).rejects.toMatchObject({ status: 413, code: "too_large" });
    server(answer(502, "<html>bad gateway</html>"));
    await expect(firmwareUpload(origin, image)).rejects.toMatchObject({ status: 502, code: "generic" });
    server(answer(400, { error: "Something went wrong at /var/lib" }));
    await expect(firmwareUpload(origin, image)).rejects.toMatchObject({ code: "generic" });
  });
});
