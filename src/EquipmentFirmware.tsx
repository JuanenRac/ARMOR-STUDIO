/**
 * Configuration > Node firmware, last section: preparing a firmware update of the batteries and inverters. Off until the person turns it on in this browser. It shows what
 * is installed, reads a chosen file here (hash and size), checks the description that comes with it and can play a simulation. NOTHING IS SENT: the file never leaves the
 * browser and the only request made is the reading of the solar equipment.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useEffect, useState } from "react";
import { listSolar } from "./api";
import { chipKey } from "./solarSerials";
import { compatibility, equipmentInventory, isPrepared, MAX_FIRMWARE_BYTES, MAX_MANIFEST_BYTES, parseManifest, sha256Hex, type ChosenFile, type EquipmentRow, type FirmwareManifest } from "./equipmentFirmwareModel";

type Translate = (key: string) => string;
export const EQUIPMENT_FIRMWARE_KEY = "armor-studio-equipment-firmware";
export const SIMULATION_STEPS = ["eqfw_sim_check", "eqfw_sim_prepare", "eqfw_sim_transfer", "eqfw_sim_verify", "eqfw_sim_end"] as const;

const switchedOn = (): boolean => { try { return window.localStorage.getItem(EQUIPMENT_FIRMWARE_KEY) === "on"; } catch { return false; } };

export function EquipmentFirmware({ t, origin }: { t: Translate; origin: string }) {
  /** The name of a battery chip (STM32F107, N32G455VEL7, TM4C123BH6PZI7) instead of the word of the contract; a word it does not know is shown as it came. */
  const chipWord = (chip: string) => chip === "older" || chip === "newer" || chip === "tm4c123" ? t(chipKey(chip)) : chip;
  const [on, setOn] = useState(switchedOn);
  const [rows, setRows] = useState<EquipmentRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState("");
  const [file, setFile] = useState<ChosenFile | null>(null);
  const [manifest, setManifest] = useState<FirmwareManifest | null>(null);
  const [problem, setProblem] = useState("");
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!on) return undefined;
    let cancelled = false;
    setFailed(false);
    void listSolar(origin).then(answer => { if (!cancelled) setRows(equipmentInventory(answer.devices)); }, () => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [on, origin]);

  const toggle = (value: boolean) => {
    try { window.localStorage.setItem(EQUIPMENT_FIRMWARE_KEY, value ? "on" : "off"); } catch { /* the choice lasts while the page is open */ }
    setOn(value);
  };
  const readFile = async (picked: File | undefined) => {
    setFile(null); setStep(0); setProblem("");
    if (!picked) return;
    if (picked.size < 1 || picked.size > MAX_FIRMWARE_BYTES) { setProblem("eqfw_bad_file"); return; }
    try { setFile({ name: picked.name, size: picked.size, sha256: sha256Hex(new Uint8Array(await picked.arrayBuffer())) }); } catch { setProblem("eqfw_bad_file"); }
  };
  const readManifest = async (picked: File | undefined) => {
    setManifest(null); setStep(0); setProblem("");
    if (!picked) return;
    const parsed = picked.size <= MAX_MANIFEST_BYTES ? parseManifest(await picked.text()) : null;
    if (parsed) setManifest(parsed); else setProblem("eqfw_bad_manifest");
  };

  const row = rows?.find(item => item.id === chosen);
  const checks = file && row ? compatibility(manifest, file, row) : [];
  const name = (item: EquipmentRow) => `${item.node_id} / ${item.device}${item.module === undefined ? "" : ` / ${item.module}`}`;

  return <article className="stack-card" data-testid="eqfw">
    <h3>{t("eqfw_title")}</h3>
    <p className="notice" role="note">{t("eqfw_nothing_sent")}</p>
    <label><input type="checkbox" data-testid="eqfw-switch" checked={on} onChange={event => toggle(event.target.checked)} /> {t("eqfw_switch")}</label>
    {on && <>
      {failed && <p className="notice bad" role="status">{t("eqfw_no_reading")}</p>}
      {rows && rows.length === 0 && <p className="muted">{t("eqfw_none")}</p>}
      {rows && rows.length > 0 && <table data-testid="eqfw-inventory">
        <thead><tr><th>{t("eqfw_equipment")}</th><th>{t("eqfw_model")}</th><th>{t("eqfw_installed")}</th></tr></thead>
        <tbody>{rows.map(item => <tr key={item.id}>
          <td><label><input type="radio" name="eqfw-row" checked={chosen === item.id} onChange={() => { setChosen(item.id); setStep(0); }} /> {name(item)}</label></td>
          <td>{item.model ?? t("eqfw_not_said")}</td>
          <td>{[item.version ?? t("eqfw_not_said"), item.board, item.chip && item.chip !== "unknown" ? chipWord(item.chip) : undefined].filter(Boolean).join(" · ")}</td>
        </tr>)}</tbody>
      </table>}
      <label className="adm-secret-field">{t("eqfw_file")}<input type="file" data-testid="eqfw-file" onChange={event => void readFile(event.target.files?.[0])} /></label>
      <label className="adm-secret-field">{t("eqfw_manifest")}<input type="file" accept=".json" data-testid="eqfw-manifest" onChange={event => void readManifest(event.target.files?.[0])} /></label>
      {problem && <p className="notice bad" role="alert">{t(problem)}</p>}
      {file && <p className="mono" data-testid="eqfw-hash">{file.name} · {file.size} B · SHA-256 {file.sha256}</p>}
      {file && !manifest && <p className="muted">{t("eqfw_no_manifest")}</p>}
      {checks.length > 0 && <>
        <ul data-testid="eqfw-checks">{checks.map(check => <li key={check.id} data-result={check.result}>{t(`eqfw_check_${check.id}`)}: <b>{t(`eqfw_${check.result}`)}</b></li>)}</ul>
        <p className={`notice ${isPrepared(checks) ? "" : "bad"}`} role="status">{t(isPrepared(checks) ? "eqfw_prepared" : "eqfw_not_prepared")}</p>
        <button type="button" disabled={!isPrepared(checks) || step >= SIMULATION_STEPS.length} onClick={() => setStep(step + 1)}>{t("eqfw_simulate")}</button>
        {step > 0 && <div className="notice" data-testid="eqfw-simulation" role="status"><strong>{t("eqfw_sim_banner")}</strong>
          <ol>{SIMULATION_STEPS.slice(0, step).map(key => <li key={key}>{t(key)}</li>)}</ol></div>}
      </>}
    </>}
  </article>;
}
