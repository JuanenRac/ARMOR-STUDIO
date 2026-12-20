/**
 * The installation of the energy accounting: which battery sources make up a group, which inverters work with it and by which paths each inverter is heard. The sources the server has
 * heard are given to their place by choosing it; what nobody owns stays "unassigned". A change takes effect from a full hour on and does not rewrite what was recorded. Below, what the
 * inverters say of their battery against the sum of their groups, and a copy of the whole energy history.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useState } from "react";
import { ApiError, readEnergyCheck, readEnergyExport, readEnergyTopology, saveEnergyTopology } from "./api";
import type { EnergyCheckAnswer, EnergyTopology, EnergyTopologyView } from "./api/contract/armor-rest";
import { downloadBlob } from "./download";
import { formatEnergyValue, periodLabel } from "./energyAccountingModel";
import { addGroup, addInverter, assign, makePrincipal, MAGNITUDES, placeOf, preferPath, removeGroup, removeInverter, toggleInverter, unassign, type Kind } from "./energyTopology";
import { usePolled } from "./hooks";

type Translate = (key: string) => string;

export function EnergyInstallation({ t, origin }: { t: Translate; origin: string }) {
  const [open, setOpen] = useState(false);
  return <section className="solar-card energy-installation">
    <div className="solar-card-head"><h3>{t("ehi_title")}</h3>
      <div className="solar-ranges"><button type="button" className={open ? "active" : ""} aria-expanded={open} onClick={() => setOpen(value => !value)}>{t(open ? "ehx_hide" : "ehx_show")}</button></div>
    </div>
    <p className="muted small">{t("ehi_help")}</p>
    {open && <InstallationPanel t={t} origin={origin} />}
  </section>;
}

function InstallationPanel({ t, origin }: { t: Translate; origin: string }) {
  const view = usePolled(() => readEnergyTopology(origin), 30_000, origin);
  const [draft, setDraft] = useState<{ revision: number; topology: EnergyTopology } | null>(null);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<EnergyCheckAnswer | null>(null);

  if (view.failed && !view.data) return <p className="solar-notice">{t("ehi_unavailable")}</p>;
  if (!view.data) return <p className="muted small">{t("ehx_loading")}</p>;
  const data = view.data;
  const topology = draft?.topology ?? data.topology;
  const change = (next: EnergyTopology) => { setSaved(false); setProblem(""); setDraft({ revision: draft?.revision ?? data.revision, topology: next }); };
  const failure = (error: unknown) => setProblem(t(error instanceof ApiError && error.code === "conflict" ? "ehi_conflict" : error instanceof ApiError && error.code === "invalid_topology" ? "ehi_invalid" : "ehi_failed"));
  const save = () => {
    setBusy(true); setProblem("");
    saveEnergyTopology(origin, draft!.revision, draft!.topology).then(() => { setDraft(null); setSaved(true); view.reload(); }, failure).finally(() => setBusy(false));
  };
  const compare = () => { setProblem(""); readEnergyCheck(origin).then(setCheck, failure); };
  const copy = () => { setProblem(""); readEnergyExport(origin).then(blob => downloadBlob(`energy-history-${new Date().toISOString().slice(0, 10)}.jsonl.gz`, blob), failure); };

  return <>
    <InstallationView t={t} data={data} topology={topology} change={change} />
    <div className="energy-choices">
      <button type="button" disabled={!draft || busy} onClick={save}>{t("ehi_save")}</button>
      <button type="button" disabled={!draft || busy} onClick={() => { setDraft(null); setProblem(""); }}>{t("ehi_discard")}</button>
      <button type="button" onClick={compare}>{t("ehi_check")}</button>
      <button type="button" onClick={copy}>{t("ehi_export")}</button>
    </div>
    {saved && <p className="solar-notice" role="status">{t("ehi_saved")}</p>}
    {problem && <p className="solar-notice bad" role="alert">{problem}</p>}
    {check && <CheckResult t={t} answer={check} />}
  </>;
}

export function InstallationView({ t, data, topology, change }: { t: Translate; data: EnergyTopologyView; topology: EnergyTopology; change: (next: EnergyTopology) => void }) {
  const [groupName, setGroupName] = useState("");
  const [inverterName, setInverterName] = useState("");
  const nameOf = (kind: Kind, source: string): string => {
    const found = data.sources.find(item => item.kind === kind && item.source === source);
    return found?.name ? `${found.name} · ${source}` : source;
  };
  // what is heard and in no place of what is being edited; a module is only offered while its whole stack is nobody's
  const loose = data.sources.filter(item => placeOf(topology, item.kind, item.source) === ""
    && !(item.kind === "battery" && item.source.split("/").length === 3 && placeOf(topology, "battery", item.source.split("/").slice(0, 2).join("/")) !== ""));
  return <>
    <p className="muted small">{data.effective_from ? t("ehi_since").replace("{0}", periodLabel(data.effective_from, "1h")) : t("ehi_none")}</p>
    {data.warnings.length > 0 && <ul className="energy-warnings small">
      {data.warnings.map(item => <li key={`${item.code} ${item.kind} ${item.source}`}>{t(`ehi_warn_${item.code}`)}: {nameOf(item.kind, item.source)}{item.was ? ` (${item.was})` : ""}</li>)}
    </ul>}

    <h4>{t("ehi_inverters")}</h4>
    {topology.inverters.map(machine => <fieldset key={machine.id} className="energy-place">
      <legend>{machine.name}</legend>
      <ul>{machine.paths.map((path, index) => <li key={path.source}>
        {nameOf("inverter", path.source)} <span className="muted small">{index === 0 ? t("ehi_principal") : t("ehi_backup")}</span>
        {index > 0 && <button type="button" onClick={() => change(makePrincipal(topology, machine.id, path.source))}>{t("ehi_make_principal")}</button>}
        <button type="button" onClick={() => change(unassign(topology, "inverter", path.source))}>{t("ehi_remove")}</button>
      </li>)}</ul>
      {machine.paths.length > 1 && <div className="energy-choices">{MAGNITUDES.map(magnitude => <label key={magnitude}>{t(`ehi_magnitude_${magnitude}`)}
        <select value={machine.prefer?.[magnitude] ?? ""} onChange={event => change(preferPath(topology, machine.id, magnitude, event.target.value))}>
          <option value="">{t("ehi_principal")}</option>
          {machine.paths.map(path => <option key={path.source} value={path.source}>{nameOf("inverter", path.source)}</option>)}
        </select></label>)}</div>}
      <button type="button" onClick={() => change(removeInverter(topology, machine.id))}>{t("ehi_delete_inverter")}</button>
    </fieldset>)}
    <div className="energy-choices">
      <label>{t("ehi_name")}<input value={inverterName} maxLength={60} onChange={event => setInverterName(event.target.value)} /></label>
      <button type="button" disabled={!inverterName.trim()} onClick={() => { change(addInverter(topology, inverterName)); setInverterName(""); }}>{t("ehi_add_inverter")}</button>
    </div>

    <h4>{t("ehi_groups")}</h4>
    {topology.groups.map(group => <fieldset key={group.id} className="energy-place">
      <legend>{group.name}</legend>
      <ul>{group.members.map(member => <li key={member.source}>
        {nameOf("battery", member.source)}{member.serial ? ` (${member.serial})` : ""}
        <button type="button" onClick={() => change(unassign(topology, "battery", member.source))}>{t("ehi_remove")}</button>
      </li>)}</ul>
      <div className="energy-choices">{topology.inverters.map(machine => <label key={machine.id} className="energy-check">
        <input type="checkbox" checked={group.inverters.includes(machine.id)} onChange={() => change(toggleInverter(topology, group.id, machine.id))} />{t("ehi_works_with").replace("{0}", machine.name)}
      </label>)}</div>
      <button type="button" onClick={() => change(removeGroup(topology, group.id))}>{t("ehi_delete_group")}</button>
    </fieldset>)}
    <div className="energy-choices">
      <label>{t("ehi_name")}<input value={groupName} maxLength={60} onChange={event => setGroupName(event.target.value)} /></label>
      <button type="button" disabled={!groupName.trim()} onClick={() => { change(addGroup(topology, groupName)); setGroupName(""); }}>{t("ehi_add_group")}</button>
    </div>

    <h4>{t("ehi_loose")}</h4>
    {loose.length === 0 ? <p className="muted small">{t("ehi_loose_none")}</p> : <ul className="energy-loose">
      {loose.map(item => <li key={`${item.kind} ${item.source}`}>
        <span>{t(item.kind === "battery" ? "ehi_battery_source" : "ehi_inverter_source")} {nameOf(item.kind, item.source)}{item.serial ? ` (${item.serial})` : ""}</span>
        <select aria-label={`${t("ehi_give_to")} ${item.source}`} value="" onChange={event => { if (event.target.value) change(assign(topology, item.kind, item.source, event.target.value)); }}>
          <option value="">{t("ehi_give_to")}</option>
          {(item.kind === "battery" ? topology.groups : topology.inverters).map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
        </select>
      </li>)}
    </ul>}
  </>;
}

export function CheckResult({ t, answer }: { t: Translate; answer: EnergyCheckAnswer }) {
  if (answer.checks.length === 0 && answer.paths.length === 0) return <p className="solar-notice">{t("ehi_check_nothing")}</p>;
  return <>
    {answer.checks.length > 0 && <table className="energy-table">
      <thead><tr><th>{t("ehi_groups")}</th><th>{t("ehi_inverters")}</th><th>{t("ehi_hours")}</th><th>{t("ehx_f_charge_wh")}</th><th>{t("ehx_f_discharge_wh")}</th><th>{t("ehi_verdict")}</th></tr></thead>
      <tbody>{answer.checks.map(item => <tr key={`${item.groups.join()} ${item.inverters.join()}`}>
        <th scope="row">{item.groups.join(", ")}</th><td>{item.inverters.join(", ")}</td><td>{item.hours_compared}</td>
        <td>{formatEnergyValue(item.group_charge_wh, "Wh")} / {formatEnergyValue(item.inverter_charge_wh, "Wh")}</td>
        <td>{formatEnergyValue(item.group_discharge_wh, "Wh")} / {formatEnergyValue(item.inverter_discharge_wh, "Wh")}</td>
        <td className={item.verdict === "mismatch" ? "energy-mismatch" : ""}>{t(`ehi_verdict_${item.verdict}`)}</td>
      </tr>)}</tbody>
    </table>}
    {answer.paths.map(item => <p key={item.inverter} className="muted small">{t("ehi_paths_differ").replace("{0}", item.inverter).replace("{1}", String(item.hours_disagree)).replace("{2}", String(item.hours_compared))}</p>)}
  </>;
}
