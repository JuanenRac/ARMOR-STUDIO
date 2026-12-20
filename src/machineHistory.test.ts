// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import { MACHINE_HISTORY_KEEP, appendMachineSample, cardsToDraw, emptyMachineHistory } from "./machineHistory";

const card = (name: string, rx: number | null, tx: number | null, up = true) => ({ name, up, rx_bps: rx, tx_bps: tx, rx_bytes: 1, tx_bytes: 1 });
const disk = (device: string, mount: string, used: number, total: number) => ({ device, mount, kind: "sd" as const, fs: "ext4", used, total });
const sample = (at_ms: number, network: ReturnType<typeof card>[], disks: ReturnType<typeof disk>[] = []) => ({ at_ms, network, disks });

describe("the history of the machine kept by the window", () => {
  it("starts empty and records the traffic of each card and the use of each disk exactly as the server said it", () => {
    let history = appendMachineSample(emptyMachineHistory(), sample(1000, [card("eth0", null, null)], [disk("/dev/mmcblk0p2", "/", 12, 32)]));
    history = appendMachineSample(history, sample(3000, [card("eth0", 1200, 800)], [disk("/dev/mmcblk0p2", "/", 16, 32)]));
    expect(history.times).toEqual([1000, 3000]);
    expect(history.cards.eth0).toEqual({ rx: [null, 1200], tx: [null, 800] });
    expect(history.disks["/dev/mmcblk0p2"]).toEqual([37.5, 50]);
    expect(history.mounts["/dev/mmcblk0p2"]).toBe("/");
  });

  it("ignores a sample it already has or an older one, and does not change what it was given", () => {
    const first = appendMachineSample(emptyMachineHistory(), sample(5000, [card("eth0", 1, 1)]));
    expect(appendMachineSample(first, sample(5000, [card("eth0", 9, 9)]))).toBe(first);
    expect(appendMachineSample(first, sample(4000, [card("eth0", 9, 9)]))).toBe(first);
    const second = appendMachineSample(first, sample(7000, [card("eth0", 2, 2)]));
    expect(first.times).toEqual([5000]);
    expect(second.times).toEqual([5000, 7000]);
  });

  it("leaves a gap for a card or a disk a sample does not list, and a card that appears later has gaps before it", () => {
    let history = appendMachineSample(emptyMachineHistory(), sample(1000, [card("eth0", 10, 10)], [disk("/dev/sda1", "/mnt/usb", 1, 4)]));
    history = appendMachineSample(history, sample(3000, [card("eth0", 20, 20), card("wlan0", 5, 6)], []));
    expect(history.cards.wlan0).toEqual({ rx: [null, 5], tx: [null, 6] });
    expect(history.disks["/dev/sda1"]).toEqual([25, null]);
  });

  it("keeps only the window and forgets a card that has no value left in it", () => {
    let history = appendMachineSample(emptyMachineHistory(), sample(0, [card("usb0", 7, 7)]));
    for (let i = 1; i <= MACHINE_HISTORY_KEEP + 5; i += 1) history = appendMachineSample(history, sample(i * 2000, [card("eth0", i, i)]));
    expect(history.times.length).toBe(MACHINE_HISTORY_KEEP);
    expect(history.cards.eth0.rx.length).toBe(MACHINE_HISTORY_KEEP);
    expect(history.cards.eth0.rx[MACHINE_HISTORY_KEEP - 1]).toBe(MACHINE_HISTORY_KEEP + 5);
    expect(history.cards.usb0).toBeUndefined();
    const short = appendMachineSample(appendMachineSample(emptyMachineHistory(), sample(1, [card("eth0", 1, 1)])), sample(2, [card("eth0", 2, 2)]), 1);
    expect(short.times).toEqual([2]);
  });

  it("never invents a use for a disk without a size or a use beyond its size", () => {
    const history = appendMachineSample(emptyMachineHistory(), sample(1, [], [disk("/dev/a", "/a", 5, 0), disk("/dev/b", "/b", 50, 10)]));
    expect(history.disks["/dev/a"]).toBeUndefined();
    expect(history.disks["/dev/b"]).toEqual([100]);
  });

  it("chooses the cards to draw: those that are up first, then by name, at most the limit, and a card that is down only if it carried traffic", () => {
    let history = emptyMachineHistory();
    history = appendMachineSample(history, sample(1, [card("wlan0", 1, 1), card("eth0", 1, 1), card("eth1", 0, 0, false), card("usb0", 5, 5, false)]));
    expect(cardsToDraw(history, new Set(["wlan0", "eth0"]))).toEqual(["eth0", "wlan0", "usb0"]);
    expect(cardsToDraw(history, new Set(["wlan0", "eth0"]), 2)).toEqual(["eth0", "wlan0"]);
  });
});
