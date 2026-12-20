/**
 * Configuration > Updates > Update from a file: the signed file made on the maintainer's computer is uploaded, the maintenance helper checks it and the card shows which program goes from
 * which version to which and what changes. Nothing is installed until Install is pressed; going back to an older version asks for the password again. While it installs, the server itself
 * may restart: the card keeps what it knows and asks again. When a service was not well afterwards the machine goes back by itself, and the card says so.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiError, installUpdateBundle, readUpdateBundle, uploadUpdateBundle, type UpdateBundleReport, type UpdateBundleState } from "./api";
import { withTotp } from "./api/withTotp";
import { askConfirm } from "./askConfirm";
import { askTotp } from "./askTotp";
import { PasswordInput } from "./components/PasswordInput";

type Translate = (key: string) => string;
type Props = { t: Translate; origin: string };

const POLL_MS = 3000;
/** The states in which the machine is still working on it. */
export const isRunning = (report: UpdateBundleReport | null | undefined): boolean => report !== null && report !== undefined && ["installing", "checking", "restarting_helper"].includes(report.state);

/** The sentence for a refusal or a failure code; anything the console has no sentence for says the general one with the code beside it. */
export function bundleError(t: Translate, error: unknown): string {
  const code = error instanceof ApiError ? error.code : typeof error === "string" ? error : "generic";
  const words = t(`ub_err_${code}`);
  return words === `ub_err_${code}` ? `${t("ub_err_generic")} (${code})` : words;
}

const programName = (t: Translate, id: string): string => (t(`mt_c_${id}`) === `mt_c_${id}` ? id : t(`mt_c_${id}`));

/** What to keep on screen after asking again: while it installs, an answer that only says the machine cannot be asked right now (it is restarting) does not replace what was known. */
export function nextState(before: UpdateBundleState | null | undefined, now: UpdateBundleState | null): { state: UpdateBundleState | null; waiting: boolean } {
  const unreachable = now === null || (!now.enabled && now.reason === "not_answering");
  return unreachable && before && isRunning(before.report) ? { state: before, waiting: true } : { state: now, waiting: false };
}

export function UpdateBundlePanel({ t, origin }: Props) {
  const [view, setView] = useState<{ state: UpdateBundleState | null | undefined; waiting: boolean }>({ state: undefined, waiting: false });   // undefined: reading; null: could not be read
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    let now: UpdateBundleState | null = null;
    try { const answer = await readUpdateBundle(origin); now = typeof answer?.enabled === "boolean" ? answer : null; } catch { /* the server may be restarting */ }
    setView(before => nextState(before.state, now));
  }, [origin]);
  useEffect(() => { void load(); }, [load]);
  const state = view.state;
  const report = state?.report ?? null;
  const running = isRunning(report);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, load]);

  const upload = async () => {
    if (!file || !state) return;
    if (file.size > state.max_bytes) { setMessage(bundleError(t, "bundle_too_large")); return; }
    setSending(true); setMessage(""); setPassword("");
    try { await uploadUpdateBundle(origin, file); }
    catch (error) { setMessage(bundleError(t, error)); }
    setSending(false);
    await load();
  };
  const plan = state?.plan ?? null;
  const install = async () => {
    if (!plan || !(await askConfirm(`${t("ub_confirm")} ${plan.name}`, t))) return;
    setMessage("");
    try {
      await withTotp(headers => installUpdateBundle(origin, { plan_id: plan.plan_id, ...(plan.downgrade ? { password } : {}) }, headers), wrong => askTotp(t, wrong));
    } catch (error) { setMessage(bundleError(t, error)); }
    setPassword("");
    await load();
  };

  if (state === undefined) return null;
  return <article className="stack-card" data-testid="update-bundle-card">
    <h3>{t("ub_title")}</h3>
    <p className="muted">{t("ub_help")}</p>
    {state === null ? <p className="notice" role="alert">{t("ub_unreadable")}</p> : !state.enabled ? <>
      <p className="notice bad" role="status" data-testid="update-bundle-off"><b>{t("ub_off")}</b> {t(`ub_off_${state.reason}`) === `ub_off_${state.reason}` ? "" : t(`ub_off_${state.reason}`)}</p>
      <p className="muted">{t("ub_how")}</p>
    </> : <>
      {report && <div data-testid="update-bundle-report">
        <p className={report.state === "rolled_back" || report.state === "rollback_failed" ? "notice bad" : "notice"} role={report.state === "done" || running ? "status" : "alert"}>
          <b>{t(`ub_state_${report.state}`)}</b> <code>{report.name}</code>
          {report.error && <> {bundleError(t, report.error)}</>}{report.detail && <> <small>{report.detail}</small></>}
        </p>
        {view.waiting && <p className="muted" role="status">{t("ub_waiting")}</p>}
        <ul>{report.components.map(item => <li key={item.component}>{programName(t, item.component)}: {item.from} → {item.to} <span className="muted">({t(`ub_row_${item.state}`)})</span></li>)}
          {report.apps?.map(item => <li key={item.app}>{t(`au_app_${item.app}`)}: {item.version} <span className="muted">({t(`ub_row_${item.state}`)})</span></li>)}</ul>
        {report.state === "done" && report.components.some(item => item.component === "studio") && <div className="mt-buttons"><button onClick={() => window.location.reload()}>{t("ub_reload")}</button></div>}
      </div>}
      {!running && <>
        <label className="pin-field">{t("ub_file")}<input type="file" accept=".tar" data-testid="update-bundle-file" disabled={sending} onChange={event => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} /></label>
        <p className="muted">{t("ub_max")} {Math.floor(state.max_bytes / 1048576)} MB</p>
        <div className="mt-buttons"><button disabled={!file || sending || state.busy} onClick={() => void upload()}>{t(sending ? "ub_sending" : "ub_upload")}</button></div>
      </>}
      {message && <p className="notice bad" role="alert">{message}</p>}
      {plan && !running && <div data-testid="update-bundle-plan">
        <h4>{t("ub_plan")} <code>{plan.name}</code></h4>
        {plan.components.length > 0 && <table className="mt-table">
          <thead><tr><th>{t("mt_col_program")}</th><th>{t("mt_col_installed")}</th><th>{t("ub_col_file")}</th><th>{t("mt_col_state")}</th></tr></thead>
          <tbody>{plan.components.map(row => <tr key={row.component}>
            <td><strong>{programName(t, row.component)}</strong>
              {row.changes.length > 0 && <details><summary>{t("ub_changes")} ({row.changes.length})</summary><ul>{row.changes.map((line, index) => <li key={index}>{line}</li>)}</ul></details>}</td>
            <td className="mt-version">{row.installed || "—"}</td>
            <td className="mt-version">{row.version}</td>
            <td>{t(`ub_action_${row.action}`)}</td>
          </tr>)}</tbody>
        </table>}
        {(plan.apps?.length ?? 0) > 0 && <>
          <h4>{t("au_in_file")}</h4>
          <ul data-testid="update-bundle-apps">{plan.apps!.map(row => <li key={row.app}><strong>{t(`au_app_${row.app}`)}</strong>: {row.installed || "—"} → {row.version} <span className="muted">({t(`au_action_${row.action}`)})</span></li>)}</ul>
        </>}
        {!plan.installable && <p className="notice">{t("ub_nothing")}</p>}
        {plan.downgrade && <>
          <p className="notice bad" role="alert">{t("ub_downgrade")}</p>
          <label className="pin-field">{t("ub_password")}<PasswordInput t={t} autoComplete="current-password" value={password} data-testid="update-bundle-password" onChange={event => setPassword(event.target.value)} /></label>
        </>}
        <p className="muted">{t("ub_safety")}</p>
        <div className="mt-buttons"><button className="primary" data-testid="update-bundle-install" disabled={!plan.installable || sending || (plan.downgrade && password === "")} onClick={() => void install()}>{t("ub_install")}</button></div>
      </div>}
    </>}
    <div className="mt-buttons"><button onClick={() => void load()}>{t("mu_refresh")}</button></div>
  </article>;
}
