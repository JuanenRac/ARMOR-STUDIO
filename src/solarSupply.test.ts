import { describe, expect, it } from "vitest";
import type { SolarInverterReading } from "./solarModel";
import { hasAcSide, houseSupply, pvFields, type HouseSupply } from "./solarSupply";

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
