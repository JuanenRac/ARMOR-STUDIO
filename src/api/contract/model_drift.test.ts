/**
 * The types the screens of Studio really read are written by hand; the shared contract generates its own. This test holds one against the other: every field the two have in common must
 * accept every value the contract allows, so a new word in a list of the contract, or a field whose kind changes, stops the type check until the screen knows it.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { describe, expect, it } from "vitest";
import type { NodeHealth, SolarBattery, SolarInverter } from "./armor-contracts";
import type { SolarBatteryReading, SolarInverterReading } from "../../solarModel";
import type { NodeHealthReport } from "../nodeHealth";

/** The names of the shared fields where the screen's type does not take what the contract allows (never when all of them do). */
type Drift<Contract, Screen> = { [K in keyof Contract & keyof Screen]-?: Contract[K] extends Screen[K] ? never : K }[keyof Contract & keyof Screen];

/** Only compiles when there is no such field; the type check names the ones there are. */
const noDrift = <Fields extends never>(): Fields[] => [];

describe("the types of the screens against the shared contract", () => {
  it("reads everything an inverter, a battery and the health of a node may say", () => {
    expect([
      ...noDrift<Drift<SolarInverter, SolarInverterReading>>(),
      ...noDrift<Drift<SolarBattery, SolarBatteryReading>>(),
      ...noDrift<Drift<NodeHealth, NodeHealthReport>>(),
    ]).toEqual([]);
  });
});
