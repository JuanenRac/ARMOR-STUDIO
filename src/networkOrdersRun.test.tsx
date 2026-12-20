// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
/** A manual order to a network node and what becomes of it: sent, waited for, done, expired, refused, a server that stops answering, and an order given again. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, readNetworkOrder, sendNetworkOrder, type NetworkOrderView } from "./api";
import { useNetworkOrders } from "./networkOrders";
import { mount, type Mounted } from "./testLive";

vi.mock("./api", async original => ({ ...(await original<typeof import("./api")>()), readNetworkOrder: vi.fn(), sendNetworkOrder: vi.fn() }));

const send = vi.mocked(sendNetworkOrder), read = vi.mocked(readNetworkOrder);
const view = (id: string, status: string) => ({ id, status }) as unknown as NetworkOrderView;
const done = vi.fn();
let handle: ReturnType<typeof useNetworkOrders>;
let mounted: Mounted | undefined;

function Probe() { handle = useNetworkOrders("http://server.test", done); return null; }

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const give = async () => { await act(async () => { handle.give("ping:one", { type: "ping", device_id: "one" }); }); };
const state = () => handle.states["ping:one"];

beforeEach(async () => {
  send.mockReset(); read.mockReset(); done.mockReset();
  mounted = await mount(<Probe />);
  vi.useFakeTimers();
});
afterEach(async () => { vi.useRealTimers(); await mounted?.unmount(); mounted = undefined; });

describe("an order to the node", () => {
  it("is waited for until it is done, and then says so once", async () => {
    send.mockResolvedValue(view("a", "queued"));
    read.mockResolvedValueOnce(view("a", "queued")).mockResolvedValueOnce(view("a", "done"));
    await give();
    expect(state().status).toBe("waiting");
    await wait(1500);
    expect(state().status).toBe("waiting");
    await wait(1500);
    expect(state()).toMatchObject({ status: "done", order: { id: "a" } });
    await wait(60_000);
    expect([done.mock.calls.length, read.mock.calls.length]).toEqual([1, 2]);
  });

  it("fails when the server says it expired", async () => {
    send.mockResolvedValue(view("a", "queued"));
    read.mockResolvedValue(view("a", "expired"));
    await give();
    await wait(1500);
    expect(state()).toMatchObject({ status: "failed", error: "expired" });
    expect(done).not.toHaveBeenCalled();
  });

  it("keeps looking through cuts and gives up after a minute of looks", async () => {
    send.mockResolvedValue(view("a", "queued"));
    read.mockRejectedValue(new TypeError("the network is gone"));
    await give();
    await wait(1500 * 60);
    expect(state().status).toBe("waiting");
    await wait(1500);
    expect(state()).toMatchObject({ status: "failed", error: "expired" });
    await wait(60_000);
    expect(read).toHaveBeenCalledTimes(61);
  });

  it("says why it was refused, or nothing particular when the server never answered", async () => {
    send.mockRejectedValueOnce(new ApiError(409, "node_stale")).mockRejectedValueOnce(new TypeError("unreachable"));
    await give();
    expect(state()).toMatchObject({ status: "failed", error: "node_stale" });
    await give();
    expect(state()).toMatchObject({ status: "failed", error: "generic" });
    expect(read).not.toHaveBeenCalled();
  });

  it("given again, is not overwritten by the answer about the earlier one, even one already on its way", async () => {
    let answerOld: (order: NetworkOrderView) => void = () => {};
    send.mockResolvedValueOnce(view("old", "queued")).mockResolvedValueOnce(view("new", "queued"));
    read.mockImplementationOnce(() => new Promise(resolve => { answerOld = resolve; })).mockResolvedValue(view("new", "queued"));
    await give();
    await wait(1500);
    await give();
    await act(async () => { answerOld(view("old", "done")); });
    expect(state()).toMatchObject({ status: "waiting", order: { id: "new" } });
    expect(done).not.toHaveBeenCalled();
    await wait(1500);
    expect(read).toHaveBeenLastCalledWith("http://server.test", "new");
  });

  it("given twice before the first was accepted, follows only the second", async () => {
    let acceptFirst: (order: NetworkOrderView) => void = () => {};
    send.mockImplementationOnce(() => new Promise(resolve => { acceptFirst = resolve; })).mockResolvedValueOnce(view("new", "queued"));
    read.mockResolvedValue(view("new", "queued"));
    await give();
    await give();
    await act(async () => { acceptFirst(view("old", "queued")); });
    await wait(1500);
    expect(state()).toMatchObject({ status: "waiting", order: { id: "new" } });
    expect(read.mock.calls.map(call => call[1])).toEqual(["new"]);
  });

  it("stops looking when the screen is closed", async () => {
    send.mockResolvedValue(view("a", "queued"));
    await give();
    await mounted?.unmount();
    mounted = undefined;
    await wait(60_000);
    expect(read).not.toHaveBeenCalled();
  });
});
