// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import type { SolarInverterReading } from "./solarModel";
import { figure, gridLine, hasAcSide, houseSupply, outputLine, pvFields, type HouseSupply } from "./solarSupply";
import { flowsOf } from "./solarModel";

const base = { mode: "line", grid_v: 231, grid_hz: 50, out_v: 230, out_hz: 50, load_on: true, pv_v: 150, pv_a: 4, pv_w: 600, battery_a: 2 } as unknown as SolarInverterReading;
const reading = (over: Partial<SolarInverterReading>): SolarInverterReading => ({ ...base, ...over });

describe("where the house is fed from", () => {
  const cases: [string, Partial<SolarInverterReading>, HouseSupply][] = [
    ["a fault tells nothing", { mode: "fault" }, "unknown"],
    ["an unknown mode tells nothing", { mode: "unknown" }, "unknown"],
    ["standby is off", { mode: "standby" }, "off"],
    ["a unit that is starting is off", { mode: "power_on" }, "off"],
    ["the load switched off is off", { load_on: false }, "off"],
    ["no AC side tells nothing", { grid_v: 0, grid_hz: 0, out_v: 0, out_hz: 0 }, "unknown"],
    ["line mode is the grid", {}, "grid"],
    ["no output voltage is off", { mode: "battery", out_v: 12 }, "off"],
    ["panels and no discharge", { mode: "battery" }, "solar"],
    ["panels and discharge", { mode: "battery", battery_a: -8 }, "solar_battery"],
    ["no panels", { mode: "power_saving", pv_w: 0, battery_a: -8 }, "battery"],
  ];
  for (const [name, over, wanted] of cases) it(name, () => expect(houseSupply(reading(over), false)).toBe(wanted));
  it("an old reading tells nothing", () => expect(houseSupply(base, true)).toBe("unknown"));
  it("sees an AC side from any of the four figures", () => expect(hasAcSide({ grid_v: 0, grid_hz: 0, out_v: 230, out_hz: 0 })).toBe(true));
});

describe("the panel fields", () => {
  it("is one field with all the power when there is no second voltage", () => expect(pvFields(base)).toEqual([{ field: 1, volts: 150, amps: 4, watts: 600 }]));
  it("takes the second field out of the total", () =>
    expect(pvFields(reading({ pv2_v: 130, pv2_a: 1.5, pv2_w: 200 }))).toEqual([{ field: 1, volts: 150, amps: 4, watts: 400 }, { field: 2, volts: 130, amps: 1.5, watts: 200 }]));
  it("never gives the first field a negative power", () => expect(pvFields(reading({ pv_w: 100, pv2_v: 130, pv2_w: 200 }))[0].watts).toBe(0));
});

describe("the view of the system: what is measured, what is estimated and what is not reported", () => {
  it("takes a third field out of the total", () =>
    expect(pvFields(reading({ pv2_v: 130, pv2_w: 200, pv3_v: 120, pv3_a: 1, pv3_w: 100 })).map(field => field.watts)).toEqual([300, 200, 100]));
  it("shows -- for a number the equipment does not have", () => {
    const gridTie = reading({ battery_v: 0, not_reported: ["battery_v", "out_v"] });
    expect(figure(gridTie, "battery_v", 2, "V")).toBe("--");
    expect(figure(gridTie, "grid_v", 1, "V")).toBe("231.0 V");
    expect(outputLine(gridTie)).toBe("-- · -- · -- · 50.0 Hz");
  });
  it("says the grid power is estimated only when the inverter does not measure it", () => {
    expect(gridLine(reading({ grid_a: 4.2, grid_w: -950 }), 500, "estimated")).toBe("231.0 V · 4.2 A · -950 W · 50.0 Hz");
    expect(gridLine(base, 500, "estimated")).toBe("231.0 V · -- · 500 W (estimated) · 50.0 Hz");
    expect(gridLine(base, null, "estimated")).toBe("231.0 V · -- · -- · 50.0 Hz");
  });
  it("draws the measured grid power, feeding the grid as an export", () => {
    const flows = flowsOf(reading({ grid_w: -800, out_w: 300, battery_v: 52, battery_a: 0, ac_charging: false, pv_charging: true, warnings: [] }));
    expect(flows.gridEstimated).toBe(false);
    expect(flows.gridExport).toBe(true);
    expect(flows.gridW).toBe(800);
    expect(flowsOf(reading({ out_w: 900, battery_v: 52, battery_a: 0 })).gridEstimated).toBe(true);
  });
  it("leaves a battery that is not reported out of the flows", () =>
    expect(flowsOf(reading({ battery_v: 0, battery_a: 0, battery_w: undefined, not_reported: ["battery_v", "battery_a"], out_w: 100 })).batteryW).toBe(0));
});
