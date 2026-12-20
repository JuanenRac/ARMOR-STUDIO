/**
 * The Estimate tab of the Solar Designer: the battery bank, the declared consumption and its load, what the panels are expected to make, how long the bank lasts and what would cover
 * the consumption, what a year of the panels would be worth and how the estimate is calibrated, with every assumption in view and editable. The sun hours are the ones of the weather of
 * the site where they can be read, and the screen says which are used. It is an estimate, said as such at the top; the arithmetic is in simulate.ts.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useRef, useState } from "react";
import { readEnergyHistory } from "../api";
import { calibrationFromRecord, calibrationFromTyped, type Calibration } from "./calibrate";
import { numberProp, type Design } from "./model";
import { setProp } from "./ops";
import { ASSUMPTION_KEYS, ASSUMPTIONS, estimate, resetAssumptions, setAssumption, sourceOf, type AssumptionKey, type Finding } from "./simulate";
import { useSiteSun } from "./siteSun";

type Props = {
  t: (key: string) => string;
  /** The server: the place of the weather and the recorded energy are asked of it; without it the shipped sun hours are used. */
  origin?: string;
  design: Design;
  /** A change of the drawing (an assumption, or the power or hours of a load); `key` joins quick repeats into one undo step. */
  commit: (next: Design, key?: string) => void;
  /** Choose an element in the drawing. */
  pick: (id: string) => void;
};

const format = (template: string, args: ReadonlyArray<string | number>): string => template.replace(/\{(\d+)\}/g, (_match, index: string) => String(args[Number(index)] ?? ""));
const round = (value: number, digits = 1): number => Math.round(value * 10 ** digits) / 10 ** digits;
const kwh = (wh: number): string => `${(wh / 1000).toFixed(Math.abs(wh) >= 100000 ? 0 : 2)} kWh`;
const watts = (value: number): string => `${Math.round(value)} W`;
const peakPower = (value: number | null): string => (value === null ? "–" : `${(value / 1000).toFixed(2)} kWp`);

const DAY_MS = 86_400_000;

export function EstimatePanel({ t, origin, design, commit, pick }: Props) {
  const weather = useSiteSun(origin);
  const site = weather.status === "ok" ? weather.sun : undefined;
  const result = estimate(design, site);
  const latest = useRef(design);
  latest.current = design;
  const [measured, setMeasured] = useState("");
  const [calibrationNote, setCalibrationNote] = useState("");
  const [reading, setReading] = useState(false);
  const sourceText = (key: AssumptionKey): string => {
    const source = sourceOf(design, key, site);
    return source === "site" && weather.status === "ok" ? format(t("soles_src_site"), [weather.place, weather.firstYear, weather.lastYear]) : t(`soles_src_${source}`);
  };
  const calibrate = (found: Calibration) => {
    if (!found.ok) { setCalibrationNote(t(`soles_cal_${found.reason}`)); return; }
    setCalibrationNote(format(t(found.days ? "soles_cal_done_record" : "soles_cal_done_typed"), [found.percent, found.days]));
    commit(setAssumption(latest.current, "calibration", found.percent));
  };
  const fromRecord = async () => {
    if (origin === undefined) return;
    setReading(true);
    try {
      const answer = await readEnergyHistory(origin, { kind: "inverter", subject: "total", step: "24h", from: Date.now() - 365 * DAY_MS });
      calibrate(calibrationFromRecord(latest.current, answer.buckets, site));
    } catch { setCalibrationNote(t("soles_cal_no_record")); }
    setReading(false);
  };
  const days = (value: number | null): string => (value === null ? "–" : format(t("soles_days"), [round(value), Math.round(value * 24)]));
  const rows = (list: ReadonlyArray<readonly [string, string]>) => <dl>{list.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
  const finding = (item: Finding): string => format(t(`soles_f_${item.code}`), item.args);
  return <div className="ed-form sd-estimate">
    <p className="sd-warning" role="note">{t("soles_warning")}</p>
    {result.findings.length > 0 && <ul className="sd-findings">{result.findings.map(item => <li key={item.code} data-finding={item.code}>{finding(item)}</li>)}</ul>}

    <section className="sd-block" data-block="bank">
      <h4>{t("soles_bank")}</h4>
      {result.banks.map(item => <button type="button" key={item.id} className="sd-item" onClick={() => pick(item.id)}>{format(t("soles_bank_line"), [item.name, item.series, item.parallel])} · {item.volts} V · {item.ah} Ah · {kwh(item.usableWh)}</button>)}
      {rows([
        [t("soles_nominal"), kwh(result.bank.nominalWh)], [t("soles_usable"), kwh(result.bank.usableWh)],
        [t("soles_voltage"), result.bank.volts === null ? (result.banks.length ? t("soles_mixed") : "–") : `${result.bank.volts} V`], [t("soles_capacity"), result.bank.ah === null ? "–" : `${result.bank.ah} Ah`],
      ])}
    </section>

    <section className="sd-block" data-block="loads">
      <h4>{t("soles_consumption")}</h4>
      {!result.loads.length && <p className="ed-note">{t("soles_no_loads")}</p>}
      {result.loads.map(item => {
        const element = design.elements.find(found => found.id === item.id)!;
        return <fieldset key={item.id} className="sd-load">
          <button type="button" className="sd-item" onClick={() => pick(item.id)}>{item.name}</button>
          {(["power_w", "hours_day"] as const).map(key => <label key={key}>{t(`sold_p_${key}`)}<input type="number" name={`${item.id}:${key}`} min={0} max={key === "hours_day" ? 24 : 500000} step={key === "hours_day" ? 0.1 : 1} value={numberProp(element, key)}
            onChange={event => { const next = Number(event.target.value); if (event.target.value !== "" && Number.isFinite(next)) commit(setProp(design, item.id, key, next), `prop:${item.id}:${key}`); }} /></label>)}
          <p className="ed-note">{format(t("soles_load_day"), [Math.round(item.dayWh)])}</p>
        </fieldset>;
      })}
      {rows([
        [t("soles_day_ac"), kwh(result.load.acDayWh)], [t("soles_day_dc"), kwh(result.load.dcDayWh)], [t("soles_from_battery"), kwh(result.load.fromBatteryDayWh)],
        [t("soles_connected"), watts(result.load.connectedW)], [t("soles_peak"), watts(result.load.expectedPeakW)], [t("soles_inverters"), watts(result.load.inverterW)],
        [t("soles_amps"), result.load.peakAmps === null ? "–" : `${round(result.load.peakAmps)} A`], [t("soles_crate"), result.load.cRate === null ? "–" : `${round(result.load.cRate, 2)} C`],
      ])}
    </section>

    <section className="sd-block" data-block="production">
      <h4>{t("soles_production")}</h4>
      {rows([
        [t("soles_pv_peak"), peakPower(result.pv.peakW)], [t("soles_pv_average"), kwh(result.pv.dayWh)], [t("soles_pv_low"), kwh(result.pv.lowDayWh)],
        [t("soles_balance_average"), kwh(result.balance.averageWh)], [t("soles_balance_low"), kwh(result.balance.lowWh)],
      ])}
      {(["sun_hours", "sun_hours_low"] as const).map(key => <p className="ed-note" key={key} data-sun={key} data-source={sourceOf(design, key, site)}>{t(`soles_a_${key}`)}: {result.assumptions[key]} h · {sourceText(key)}</p>)}
      {(weather.status === "loading" || weather.status === "no_place" || weather.status === "error") && <p className="ed-note" data-weather={weather.status}>{t(`soles_sun_${weather.status}`)}</p>}
      {site && <p className="ed-note">{t("soles_sun_note")}</p>}
      {site && (sourceOf(design, "sun_hours", site) === "design" || sourceOf(design, "sun_hours_low", site) === "design") && <button type="button" data-action="use-site-sun"
        onClick={() => commit(setAssumption(setAssumption(design, "sun_hours", undefined), "sun_hours_low", undefined))}>{t("soles_sun_use_site")}</button>}
    </section>

    <section className="sd-block" data-block="autonomy">
      <h4>{t("soles_autonomy")}</h4>
      {rows([
        [t("soles_no_sun"), days(result.autonomy.noSunDays)], [t("soles_low_sun"), result.autonomy.coveredInLow ? t("soles_covered") : days(result.autonomy.lowSunDays)], [t("soles_recharge"), days(result.autonomy.rechargeDays)],
      ])}
    </section>

    <section className="sd-block" data-block="needed">
      <h4>{t("soles_needed")}</h4>
      {rows([
        [format(t("soles_needed_bank"), [result.assumptions.autonomy_days]), kwh(result.needed.bankWh)], [t("soles_needed_average"), peakPower(result.needed.pvAverageW)], [t("soles_needed_low"), peakPower(result.needed.pvLowW)],
      ])}
    </section>

    <section className="sd-block" data-block="savings">
      <h4>{t("soles_savings")}</h4>
      {result.savings ? <>
        {rows([[t("soles_savings_year"), `${Math.round(result.savings.yearEur)} €`], [t("soles_savings_covered"), kwh(result.savings.coveredKwh * 1000)], [t("soles_savings_surplus"), kwh(result.savings.surplusKwh * 1000)]])}
        <p className="ed-note">{t(result.savings.monthly ? "soles_savings_monthly" : "soles_savings_average")}</p>
      </> : <p className="ed-note">{t("soles_savings_none")}</p>}
      <p className="ed-note">{t("soles_savings_note")}</p>
    </section>

    <section className="sd-block" data-block="calibration">
      <h4>{t("soles_cal")}</h4>
      <p className="ed-note">{t("soles_cal_note")}</p>
      <label>{t("soles_cal_measured")}<input type="number" name="measured_day_kwh" min={0} max={10000} step={0.1} value={measured} onChange={event => setMeasured(event.target.value)} /></label>
      <button type="button" data-action="calibrate-typed" disabled={!(Number(measured) > 0)} onClick={() => calibrate(calibrationFromTyped(design, Number(measured), site))}>{t("soles_cal_apply")}</button>
      {origin !== undefined && <button type="button" data-action="calibrate-record" disabled={reading} onClick={() => void fromRecord()}>{t(reading ? "soles_cal_reading" : "soles_cal_recorded")}</button>}
      {calibrationNote && <p className="ed-note" role="status">{calibrationNote}</p>}
    </section>

    <section className="sd-block" data-block="assumptions">
      <h4>{t("soles_assumptions")}</h4>
      {ASSUMPTION_KEYS.map(key => <label key={key}>{t(`soles_a_${key}`)} ({ASSUMPTIONS[key].unit})<input type="number" name={key} min={ASSUMPTIONS[key].min} max={ASSUMPTIONS[key].max} step={ASSUMPTIONS[key].step} value={result.assumptions[key]}
        onChange={event => { const next = Number(event.target.value); if (event.target.value !== "" && Number.isFinite(next)) commit(setAssumption(design, key, next), `assume:${key}`); }} /></label>)}
      <button type="button" data-action="reset-assumptions" disabled={!design.assumptions} onClick={() => commit(resetAssumptions(design))}>{t("soles_reset")}</button>
    </section>
  </div>;
}
