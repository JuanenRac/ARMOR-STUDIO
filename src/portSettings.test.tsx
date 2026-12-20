// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import { CHEMISTRY_LIMITS, limitsInOrder } from "./api/portSettings";
import { limitsOf } from "./PortSettingsForm";

describe("the settings of a battery port", () => {
  it("starts from what the battery says, or the usual limits of its chemistry", () => {
    expect(limitsOf({})).toEqual(CHEMISTRY_LIMITS.lfp);
    expect(limitsOf({ chemistry: "lto" })).toEqual(CHEMISTRY_LIMITS.lto);
    expect(limitsOf({ cell_limits: { low_alarm_v: 2.85, low_warn_v: 3, high_warn_v: 3.5, high_alarm_v: 3.6 } }).low_alarm_mv).toBe(2850);
  });
  it("refuses limits out of order", () => {
    for (const limits of Object.values(CHEMISTRY_LIMITS)) expect(limitsInOrder(limits)).toBe(true);
    expect(limitsInOrder({ ...CHEMISTRY_LIMITS.lfp, low_warn_mv: 3600 })).toBe(false);
    expect(limitsInOrder({ ...CHEMISTRY_LIMITS.lfp, high_alarm_mv: 9000 })).toBe(false);
  });
});
