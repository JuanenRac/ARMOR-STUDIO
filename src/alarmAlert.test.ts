// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import { newCriticalAlarms } from "./alarmAlert";
import type { Alarm } from "./api";

const alarm = (id: string, severity: Alarm["severity"], acknowledged = false) => ({ id, key: id, source: { type: "device", id }, severity, code: "smoke", raised_at: "x", ...(acknowledged ? { acknowledged_at: "y" } : {}) }) as Alarm;

describe("newCriticalAlarms", () => {
  it("does not announce what was there when the console opened", () => {
    const first = newCriticalAlarms(null, [alarm("a", "critical")]);
    expect(first.fresh).toEqual([]);
    expect(newCriticalAlarms(first.known, [alarm("a", "critical")]).fresh).toEqual([]);
  });
  it("announces a new critical alarm, once, and not a warning or an acknowledged one", () => {
    const known = new Set(["a"]);
    const step = newCriticalAlarms(known, [alarm("a", "critical"), alarm("b", "critical"), alarm("c", "warning"), alarm("d", "critical", true)]);
    expect(step.fresh.map(item => item.id)).toEqual(["b"]);
    expect(newCriticalAlarms(step.known, [alarm("a", "critical"), alarm("b", "critical")]).fresh).toEqual([]);
  });
  it("tells an empty set that already looked from the first look, and learns an empty list", () => {
    expect(newCriticalAlarms(new Set(), [alarm("a", "critical")]).fresh.map(item => item.id)).toEqual(["a"]);
    expect(newCriticalAlarms(null, [])).toEqual({ fresh: [], known: new Set() });
    expect(newCriticalAlarms(new Set(["a"]), []).known.size).toBe(0);
  });
  it("forgets an alarm that went away, so that it is announced again when it comes back, and counts a repeated id once", () => {
    const gone = newCriticalAlarms(new Set(["a"]), []);
    expect(newCriticalAlarms(gone.known, [alarm("a", "critical")]).fresh.map(item => item.id)).toEqual(["a"]);
    expect(newCriticalAlarms(new Set(), [alarm("a", "critical"), alarm("a", "critical")]).known.size).toBe(1);
  });
});
