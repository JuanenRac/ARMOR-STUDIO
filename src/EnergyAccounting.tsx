/**
 * The energy accounting of the batteries and inverters menus: choose what (a module, a stack, an inverter, a grid meter or a total), the range and the step, and see what it took and gave
 * as stacked bars and tables, against the period before, and save it as CSV. Every figure says where it comes from and how much of the time readings covered.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useState } from "react";
import { readEnergyCsv, readEnergyHistory, readEnergySubjects, readEnergyTopology, type EnergyQuestion } from "./api";
import type { EnergyHistoryAnswer } from "./api/contract/armor-rest";
import { downloadText } from "./download";
import {
  changePct, ENERGY_BARS, ENERGY_EXTRAS, ENERGY_FIELDS, ENERGY_RANGES, formatEnergyValue, layoutBars, periodLabel, stepsFor, subjectChoices,
  type EnergyKind, type EnergyRange, type EnergyStep,
} from "./energyAccountingModel";
import { usePolled } from "./hooks";

type Translate = (key: string) => string;
type Props = { t: Translate; origin: string; kind: "inverter" | "battery" };

export function EnergyAccounting({ t, origin, kind }: Props) {
  const [open, setOpen] = useState(false);
  return <section className="solar-card energy-accounting">
    <div className="solar-card-head"><h3>{t("ehx_title")}</h3>
      <div className="solar-ranges"><button type="button" className={open ? "active" : ""} aria-expanded={open} onClick={() => setOpen(value => !value)}>{t(open ? "ehx_hide" : "ehx_show")}</button></div>
    </div>
    <p className="muted small">{t("ehx_help")}</p>
    {open && <EnergyPanel t={t} origin={origin} kind={kind} />}
  </section>;
}

function EnergyPanel({ t, origin, kind }: Props) {
  const subjects = usePolled(() => readEnergySubjects(origin), 60_000, origin);
  // an older server has no installation to declare: the sources are still offered
  const installation = usePolled(() => readEnergyTopology(origin), 60_000, origin);
  const [chosen, setChosen] = useState("");
  const [range, setRange] = useState<EnergyRange>("24h");
  const [step, setStep] = useState<EnergyStep>("1h");
  const [compare, setCompare] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const choices = subjectChoices(kind, subjects.data?.subjects ?? [], installation.data?.topology);
  const choice = choices.find(item => item.value === chosen) ?? choices[0];
  const span = ENERGY_RANGES.find(item => item.id === range)!.ms;
  const question = (): EnergyQuestion => ({ kind: choice!.kind, subject: choice!.subject, step, from: Date.now() - span, compare });
  const history = usePolled(() => (choice ? readEnergyHistory(origin, question()) : Promise.resolve(null)), 60_000, `${origin}/${choice?.value}/${range}/${step}/${compare}`);
  const answer = history.data;
  const save = () => {
    setSaveFailed(false);
    readEnergyCsv(origin, question()).then(text => downloadText(`energy-${choice!.kind}-${choice!.subject.replace(/\//g, "-").replace("@", "")}-${step}.csv`, text, "text/csv"), () => setSaveFailed(true));
  };

  if (subjects.failed && !subjects.data) return <p className="solar-notice">{t("ehx_unavailable")}</p>;
  if (!subjects.data) return <p className="muted small">{t("ehx_loading")}</p>;
  if (!choice) return <p className="solar-notice">{t("ehx_empty")}</p>;
  return <>
    <div className="energy-choices">
      <label>{t("ehx_what")}<select value={choice.value} onChange={event => setChosen(event.target.value)}>
        {choices.map(item => <option key={item.value} value={item.value}>
          {item.subject === "total" ? t(`ehx_total_${item.kind}`) : item.subject === "@unassigned" ? t("ehx_unassigned")
            : item.subject.startsWith("@") ? `${t(item.kind === "battery" ? "ehx_group" : "ehx_machine")} ${item.name}` : `${item.kind === "grid" ? `${t("ehx_meter")} ` : ""}${item.name ? `${item.name} · ` : ""}${item.subject}`}
        </option>)}
      </select></label>
      <label>{t("ehx_range")}<select value={range} onChange={event => { const next = event.target.value as EnergyRange; setRange(next); setStep(ENERGY_RANGES.find(item => item.id === next)!.step); }}>
        {ENERGY_RANGES.map(item => <option key={item.id} value={item.id}>{t(`ehx_range_${item.id}`)}</option>)}
      </select></label>
      <label>{t("ehx_step")}<select value={step} onChange={event => setStep(event.target.value as EnergyStep)}>
        {stepsFor(range).map(item => <option key={item} value={item}>{t(`ehx_step_${item}`)}</option>)}
      </select></label>
      <label className="energy-check"><input type="checkbox" checked={compare} onChange={event => setCompare(event.target.checked)} />{t("ehx_compare")}</label>
      <button type="button" onClick={save}>{t("ehx_csv")}</button>
    </div>
    {saveFailed && <p className="solar-notice bad" role="alert">{t("ehx_csv_failed")}</p>}
    {history.failed && <p className="solar-notice bad" role="alert">{t("ehx_failed")}</p>}
    {answer && <EnergyResult t={t} answer={answer} />}
  </>;
}

export function EnergyResult({ t, answer }: { t: Translate; answer: EnergyHistoryAnswer }) {
  const kind: EnergyKind = answer.kind;
  const fields = ENERGY_FIELDS[kind].filter(([key]) => key in answer.totals);
  const extras = ENERGY_EXTRAS.filter(([key]) => typeof answer.extras[key] === "number");
  const layout = layoutBars(kind, answer.buckets, 600, 180);
  const bars = [...ENERGY_BARS[kind].up, ...ENERGY_BARS[kind].down];
  const energies = fields.filter(([, unit]) => unit === "Wh");
  return <>
    <p className={`solar-notice ${answer.partial ? "bad" : ""}`}>
      {t("ehx_coverage").replace("{0}", String(answer.coverage_pct))} {answer.partial ? t("ehx_partial") : ""} {periodLabel(answer.from, "1h")} – {periodLabel(answer.to, "1h")}
    </p>
    <svg className="energy-bars" viewBox="0 0 600 180" role="img" aria-label={t("ehx_chart")} preserveAspectRatio="none">
      <line x1="0" x2="600" y1={layout.zero} y2={layout.zero} stroke="#6b8792" strokeWidth="1" />
      {layout.bars.map(bar => <g key={bar.bucket.start} opacity={bar.bucket.partial ? 0.45 : 1}>
        <title>{`${periodLabel(bar.bucket.start, answer.step)} · ${bar.segments.map(item => `${t(`ehx_f_${item.key}`)}: ${formatEnergyValue(item.value, "Wh")}`).join(" · ") || "–"} · ${bar.bucket.coverage_pct} %`}</title>
        {bar.segments.map(item => <rect key={item.key} x={bar.x} y={item.y} width={bar.width} height={item.height} fill={item.colour} />)}
      </g>)}
    </svg>
    <p className="energy-legend small">{bars.map(([key, colour]) => <span key={key}><i style={{ background: colour }} />{t(`ehx_f_${key}`)}</span>)}</p>
    {kind === "inverter" && <p className="muted small">{t("ehx_grid_note")}</p>}
    <table className="energy-table">
      <thead><tr><th>{t("ehx_figure")}</th><th>{t("ehx_value")}</th>{answer.previous && <><th>{t("ehx_before")}</th><th>{t("ehx_change")}</th></>}<th>{t("ehx_basis")}</th></tr></thead>
      <tbody>
        {fields.map(([key, unit]) => {
          const change = changePct(answer.totals[key], answer.previous?.totals[key]);
          return <tr key={key}><th scope="row">{t(`ehx_f_${key}`)}</th><td>{formatEnergyValue(answer.totals[key], unit)}</td>
            {answer.previous && <><td>{formatEnergyValue(answer.previous.totals[key], unit)}</td><td>{change === null ? "–" : `${change > 0 ? "+" : ""}${change} %`}</td></>}
            <td className="muted">{answer.basis[key] ? t(`ehx_basis_${answer.basis[key]}`) : ""}</td></tr>;
        })}
        {extras.map(([key, unit]) => <tr key={key}><th scope="row">{t(`ehx_f_${key}`)}</th><td>{formatEnergyValue(answer.extras[key], unit)}</td>
          {answer.previous && <><td /><td /></>}<td className="muted">{t("ehx_basis_estimated")}</td></tr>)}
      </tbody>
    </table>
    <details className="energy-periods">
      <summary>{t("ehx_periods")}</summary>
      <table className="energy-table">
        <thead><tr><th>{t("ehx_period")}</th>{energies.map(([key]) => <th key={key}>{t(`ehx_f_${key}`)}</th>)}<th>{t("ehx_covered")}</th></tr></thead>
        <tbody>{answer.buckets.map(bucket => <tr key={bucket.start} className={bucket.partial ? "energy-partial" : ""}>
          <th scope="row">{periodLabel(bucket.start, answer.step)}</th>
          {energies.map(([key, unit]) => <td key={key}>{formatEnergyValue(bucket.values[key], unit)}</td>)}
          <td>{bucket.coverage_pct} %{bucket.sources < bucket.sources_expected ? ` (${bucket.sources}/${bucket.sources_expected})` : ""}</td>
        </tr>)}</tbody>
      </table>
    </details>
  </>;
}
