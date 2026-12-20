/**
 * What a solar drawing can be expected to give: the energy of the battery bank, what the declared loads take, what the panels make, how long the bank lasts and what it would take to
 * cover the consumption. Every figure is an ESTIMATE from the numbers typed in the drawing and from assumptions a person can see and change (the shipped ones are in assumptions.json);
 * nothing here is measured, and nothing is read from or written to any equipment. Pure functions, apart from React.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import shipped from "./assumptions.json";
import { arrayPeakW, bankAh, bankVolts, numberProp, textProp, type Design, type Element } from "./model";

export type AssumptionKey = keyof typeof shipped;
export type AssumptionDef = { value: number; min: number; max: number; step: number; unit: string };
export const ASSUMPTIONS: Record<AssumptionKey, AssumptionDef> = shipped;
export const ASSUMPTION_KEYS = Object.keys(shipped) as AssumptionKey[];
export type Assumptions = Record<AssumptionKey, number>;

const within = (def: AssumptionDef, value: number): number => Math.min(def.max, Math.max(def.min, value));

/** The sun of the place of the installation, in peak sun hours a day: the year, its worst month and each month (January first). */
export type SiteSun = { average: number; low: number; months: number[] };
/** Where the value of an assumption comes from: typed in this drawing, the weather of the site, or the shipped file. */
export type AssumptionSource = "design" | "site" | "default";
const SITE_KEYS: Partial<Record<AssumptionKey, "average" | "low">> = { sun_hours: "average", sun_hours_low: "low" };
const own = (design: Design, key: AssumptionKey): number | undefined => {
  const value = design.assumptions?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
};

export function sourceOf(design: Design, key: AssumptionKey, site?: SiteSun): AssumptionSource {
  return own(design, key) !== undefined ? "design" : site && SITE_KEYS[key] ? "site" : "default";
}

/** The assumptions of a drawing: what the person changed, over the sun of the site where it is known, over the shipped values; all kept inside their limits. */
export function assumptionsOf(design: Design, site?: SiteSun): Assumptions {
  return Object.fromEntries(ASSUMPTION_KEYS.map(key => {
    const typed = own(design, key), fromSite = site && SITE_KEYS[key];
    return [key, typed !== undefined ? within(ASSUMPTIONS[key], typed) : fromSite ? within(ASSUMPTIONS[key], Math.round(site[fromSite] * 100) / 100) : ASSUMPTIONS[key].value];
  })) as Assumptions;
}

/** Changes one assumption of a drawing, or gives it back to the shipped value with `undefined`. */
export function setAssumption(design: Design, key: AssumptionKey, value: number | undefined): Design {
  const next = { ...design.assumptions };
  if (value === undefined || !Number.isFinite(value)) delete next[key]; else next[key] = within(ASSUMPTIONS[key], value);
  const { assumptions: _old, ...rest } = design;
  void _old;
  return Object.keys(next).length ? { ...rest, assumptions: next } : rest;
}

/** Gives every assumption back to the shipped values. */
export function resetAssumptions(design: Design): Design {
  const { assumptions: _old, ...rest } = design;
  void _old;
  return rest;
}

export type Chemistry = "lifepo4" | "nmc" | "lead";
export type BankEstimate = { id: string; name: string; chemistry: Chemistry; series: number; parallel: number; volts: number; ah: number; nominalWh: number; usableWh: number };
export type LoadEstimate = { id: string; name: string; ac: boolean; powerW: number; hours: number; dayWh: number };
export type FindingCode = "no_load" | "no_bank" | "no_pv" | "mixed_voltage" | "peak_over_inverter" | "c_rate_high" | "autonomy_short" | "deficit_average" | "deficit_low";
export type Finding = { code: FindingCode; args: number[] };

export type Estimate = {
  assumptions: Assumptions;
  banks: BankEstimate[];
  bank: { nominalWh: number; usableWh: number; volts: number | null; ah: number | null };
  loads: LoadEstimate[];
  load: { acDayWh: number; dcDayWh: number; fromBatteryDayWh: number; connectedW: number; expectedPeakW: number; inverterW: number; peakAmps: number | null; cRate: number | null };
  pv: { peakW: number; dayWh: number; lowDayWh: number };
  /** The panels' energy less what they would have to make to cover a day through the battery; negative is a shortfall. */
  balance: { averageWh: number; lowWh: number };
  /** Days the bank lasts: with no sun at all, and with the sun of the worst month (null: no consumption declared, or the panels cover it). */
  autonomy: { noSunDays: number | null; lowSunDays: number | null; coveredInLow: boolean; rechargeDays: number | null };
  /** What would cover the declared consumption: the nominal energy of the bank for the wanted days without sun, and the panel power. */
  needed: { bankWh: number; pvAverageW: number | null; pvLowW: number | null };
  /** What a year of the panels would be worth: consumption not bought and surplus sold; null without consumption or panels. `monthly`: month by month with the sun of the site. */
  savings: { yearEur: number; coveredKwh: number; surplusKwh: number; monthly: boolean } | null;
  findings: Finding[];
};

const chemistryOf = (element: Element): Chemistry => {
  if (element.kind === "battery-lead") return "lead";
  if (element.kind === "battery-rack") return "lifepo4";
  const own = textProp(element, "chemistry");
  return own === "nmc" ? "nmc" : own === "lifepo4" ? "lifepo4" : "lead";   // an unknown cell is taken as the one that may be emptied least
};
const sum = <T>(items: readonly T[], of: (item: T) => number): number => items.reduce((total, item) => total + of(item), 0);

const MONTH_DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function estimate(design: Design, site?: SiteSun): Estimate {
  const assumptions = assumptionsOf(design, site);
  const part = (percent: number): number => percent / 100;
  const dod: Record<Chemistry, number> = { lifepo4: part(assumptions.dod_lifepo4), nmc: part(assumptions.dod_nmc), lead: part(assumptions.dod_lead) };
  const nameOf = (element: Element) => element.name || element.id;

  const banks: BankEstimate[] = design.elements.filter(element => element.kind.startsWith("battery-")).map(element => {
    const chemistry = chemistryOf(element), volts = bankVolts(element), ah = bankAh(element), nominalWh = volts * ah;
    return { id: element.id, name: nameOf(element), chemistry, series: numberProp(element, "series", 1), parallel: numberProp(element, "parallel", 1), volts, ah, nominalWh, usableWh: nominalWh * dod[chemistry] };
  });
  const rated = banks.filter(item => item.nominalWh > 0);
  const nominalWh = sum(rated, item => item.nominalWh), usableWh = sum(rated, item => item.usableWh);
  // banks of voltages within the tolerance of one another count as one voltage (a 48 V and a 51.2 V LiFePO4 are the same system)
  const oneVoltage = rated.length > 0 && rated.every(item => Math.abs(item.volts - rated[0].volts) <= rated[0].volts * 0.15);
  const bank = { nominalWh, usableWh, volts: oneVoltage ? rated[0].volts : null, ah: oneVoltage ? sum(rated, item => item.ah) : null };

  const loads: LoadEstimate[] = design.elements.filter(element => element.kind === "load-ac" || element.kind === "load-dc").map(element => {
    const powerW = numberProp(element, "power_w"), hours = numberProp(element, "hours_day");
    return { id: element.id, name: nameOf(element), ac: element.kind === "load-ac", powerW, hours, dayWh: powerW * hours };
  });
  const inverterEfficiency = part(assumptions.inverter_efficiency);
  const acDayWh = sum(loads.filter(item => item.ac), item => item.dayWh), dcDayWh = sum(loads.filter(item => !item.ac), item => item.dayWh);
  const fromBatteryDayWh = acDayWh / inverterEfficiency + dcDayWh;
  const acW = sum(loads.filter(item => item.ac), item => item.powerW), dcW = sum(loads.filter(item => !item.ac), item => item.powerW);
  const expectedPeakW = (acW + dcW) * part(assumptions.simultaneity);
  const inverterW = sum(design.elements.filter(element => element.kind === "inverter-hybrid" || element.kind === "inverter-offgrid"), element => numberProp(element, "rated_w"));
  const peakAmps = bank.volts ? (acW / inverterEfficiency + dcW) * part(assumptions.simultaneity) / bank.volts : null;
  const cRate = peakAmps !== null && bank.ah ? peakAmps / bank.ah : null;

  const peakW = sum(design.elements.filter(element => element.kind === "pv-array"), arrayPeakW);
  const pvEfficiency = part(assumptions.pv_efficiency) * part(assumptions.calibration), chargeEfficiency = part(assumptions.charge_efficiency);
  const pv = { peakW, dayWh: peakW * assumptions.sun_hours * pvEfficiency, lowDayWh: peakW * assumptions.sun_hours_low * pvEfficiency };
  const needFromPvWh = fromBatteryDayWh / chargeEfficiency;
  const balance = { averageWh: pv.dayWh - needFromPvWh, lowWh: pv.lowDayWh - needFromPvWh };

  const consumes = fromBatteryDayWh > 0;
  const coveredInLow = consumes && balance.lowWh >= 0;
  const noSunDays = consumes && usableWh > 0 ? usableWh / fromBatteryDayWh : null;
  const lowSunDays = consumes && usableWh > 0 && !coveredInLow ? usableWh / (fromBatteryDayWh - pv.lowDayWh * chargeEfficiency) : null;
  const rechargeDays = usableWh > 0 && balance.averageWh > 0 ? usableWh / (balance.averageWh * chargeEfficiency) : null;

  const usedDod = nominalWh > 0 ? usableWh / nominalWh : dod.lifepo4;
  const perPanelWatt = (sunHours: number): number | null => (sunHours * pvEfficiency > 0 ? needFromPvWh / (sunHours * pvEfficiency) : null);
  const needed = { bankWh: fromBatteryDayWh * assumptions.autonomy_days / usedDod, pvAverageW: perPanelWatt(assumptions.sun_hours), pvLowW: perPanelWatt(assumptions.sun_hours_low) };

  // month by month only while the average sun is the one of the site: a figure typed in the drawing stands for the whole year
  const monthly = Boolean(site) && sourceOf(design, "sun_hours", site) === "site";
  const periods = monthly ? site!.months.map((sunHours, index) => ({ sunHours, days: MONTH_DAYS[index] })) : [{ sunHours: assumptions.sun_hours, days: 365 }];
  let savings: Estimate["savings"] = null;
  if (consumes && peakW > 0) {
    let coveredWh = 0, surplusWh = 0;
    for (const period of periods) {
      const madeWh = peakW * period.sunHours * pvEfficiency;
      coveredWh += (acDayWh + dcDayWh) * Math.min(1, madeWh / needFromPvWh) * period.days;
      surplusWh += Math.max(0, madeWh - needFromPvWh) * period.days;
    }
    savings = { yearEur: (coveredWh * assumptions.price_buy + surplusWh * assumptions.price_export) / 1000, coveredKwh: coveredWh / 1000, surplusKwh: surplusWh / 1000, monthly };
  }

  const findings: Finding[] = [];
  if (!consumes) findings.push({ code: "no_load", args: [] });
  if (!rated.length) findings.push({ code: "no_bank", args: [] });
  if (!peakW) findings.push({ code: "no_pv", args: [] });
  if (rated.length && !oneVoltage) findings.push({ code: "mixed_voltage", args: [] });
  if (inverterW > 0 && acW * part(assumptions.simultaneity) > inverterW) findings.push({ code: "peak_over_inverter", args: [Math.round(acW * part(assumptions.simultaneity)), inverterW] });
  if (cRate !== null && cRate > assumptions.c_rate_max) findings.push({ code: "c_rate_high", args: [Math.round(cRate * 100) / 100, assumptions.c_rate_max] });
  if (noSunDays !== null && noSunDays < assumptions.autonomy_days) findings.push({ code: "autonomy_short", args: [Math.round(noSunDays * 10) / 10, assumptions.autonomy_days] });
  if (consumes && peakW > 0 && balance.averageWh < 0) findings.push({ code: "deficit_average", args: [Math.round(-balance.averageWh / 100) / 10] });
  else if (consumes && peakW > 0 && balance.lowWh < 0) findings.push({ code: "deficit_low", args: [Math.round(-balance.lowWh / 100) / 10] });

  return {
    assumptions, banks, bank, loads,
    load: { acDayWh, dcDayWh, fromBatteryDayWh, connectedW: acW + dcW, expectedPeakW, inverterW, peakAmps, cRate },
    pv, balance, autonomy: { noSunDays, lowSunDays, coveredInLow, rechargeDays }, needed, savings, findings,
  };
}
