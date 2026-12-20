// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// The line that says why nothing arrives from an inverter's Wi-Fi dongle.
import { describe, expect, it } from "vitest";
import { dongleLine } from "./SolarNodes";
import type { DongleStatus } from "./api/solar";

const t = (key: string): string => key;
const base: DongleStatus = { state: "listening", reason: "", listen: "192.168.0.10:8899", dongles: [{ address: "192.168.0.134", device: "inverter", connected: false, ready: false }] };

describe("dongleLine", () => {
  it("says the reader is off, and why it does not listen", () => {
    expect(dongleLine(t, { state: "off", reason: "", dongles: [] })).toBe("dongleOff");
    expect(dongleLine(t, { state: "not_listening", reason: "no_file", dongles: [] })).toBe("dongleNoFile");
    expect(dongleLine(t, { state: "not_listening", reason: "file_refused", dongles: [] })).toBe("dongleFileBad");
    expect(dongleLine(t, { state: "not_listening", reason: "file_not_json", dongles: [] })).toBe("dongleFileBad");
    expect(dongleLine(t, { state: "not_listening", reason: "cannot_listen", dongles: [] })).toBe("dongleCannotListen");
  });
  it("says it listens and waits, then which dongle is connected", () => {
    expect(dongleLine(t, base)).toBe("dongleListening 192.168.0.10:8899. dongleWaiting");
    const connected = { ...base, dongles: [{ address: "192.168.0.134", device: "inverter", connected: true, ready: true, heard_s_ago: 3 }] };
    expect(dongleLine(t, connected)).toBe("dongleListening 192.168.0.10:8899. dongleConnected inverter (192.168.0.134)");
    const answering = { ...base, dongles: [{ address: "192.168.0.134", device: "inverter", connected: true, ready: false }] };
    expect(dongleLine(t, answering)).toContain("(192.168.0.134…)");
  });
});
