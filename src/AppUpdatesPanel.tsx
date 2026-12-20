/**
 * Configuration > Updates > Android apps: the APKs this machine offers to the phone app and the watch app on the local network, so that they update without GitHub. An
 * administrator uploads an APK here (or it arrives inside the signed update file of the machine); the server reads which app it is and its version from the file. Nothing is
 * installed from here: each phone says there is a newer version and installs it only when its person asks.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiError, readAppReleases, removeAppRelease, uploadAppRelease, type AppRelease, type AppReleases } from "./api";
import { askConfirm } from "./askConfirm";

type Translate = (key: string) => string;
type Props = { t: Translate; origin: string };

export function appError(t: Translate, error: unknown): string {
  const code = error instanceof ApiError ? error.code : "generic";
  const words = t(`au_err_${code}`);
  return words === `au_err_${code}` ? `${t("au_err_generic")} (${code})` : words;
}

/** The SHA-256 in what the person pasted: the 64 characters alone, or the whole line of a .sha256 file. Empty when there is nothing, null when there is something else. */
export function sha256Of(text: string): string | null {
  const first = text.trim().split(/\s+/)[0] ?? "";
  return first === "" ? "" : /^[0-9a-fA-F]{64}$/.test(first) ? first.toLowerCase() : null;
}

export function AppUpdatesPanel({ t, origin }: Props) {
  const [state, setState] = useState<AppReleases | null | undefined>(undefined);   // undefined: reading; null: could not be read
  const [file, setFile] = useState<File | null>(null);
  const [sha, setSha] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try { const answer = await readAppReleases(origin); setState(typeof answer?.enabled === "boolean" && Array.isArray(answer.apps) ? answer : null); }
    catch { setState(null); }
  }, [origin]);
  useEffect(() => { void load(); }, [load]);

  const upload = async () => {
    if (!file || !state) return;
    const expected = sha256Of(sha);
    if (expected === null) { setMessage({ bad: true, text: t("au_sha_bad") }); return; }
    if (file.size > state.max_bytes) { setMessage({ bad: true, text: t("au_err_apk_too_large") }); return; }
    setSending(true); setMessage(null);
    try {
      const held = await uploadAppRelease(origin, file, expected);
      setMessage({ bad: false, text: `${t("au_uploaded")} ${t(`au_app_${held.app}`)} ${held.version_name}` });
      setSha("");
    } catch (error) { setMessage({ bad: true, text: appError(t, error) }); }
    setSending(false);
    await load();
  };
  const remove = async (item: AppRelease) => {
    if (!(await askConfirm(`${t("au_confirm_remove")} ${t(`au_app_${item.app}`)} ${item.version_name}`, t))) return;
    setMessage(null);
    try { await removeAppRelease(origin, item.app); }
    catch (error) { setMessage({ bad: true, text: appError(t, error) }); }
    await load();
  };

  if (state === undefined) return null;
  return <article className="stack-card" data-testid="app-updates-card">
    <h3>{t("au_title")}</h3>
    <p className="muted">{t("au_help")}</p>
    {state === null ? <p className="notice" role="alert">{t("au_unreadable")}</p> : !state.enabled ? <p className="notice bad" role="status" data-testid="app-updates-off">{t("au_off")}</p> : <>
      {state.apps.length === 0 ? <p className="muted">{t("au_none")}</p> : <table className="mt-table">
        <thead><tr><th>{t("au_col_app")}</th><th>{t("au_col_version")}</th><th>{t("au_col_source")}</th><th /></tr></thead>
        <tbody>{state.apps.map(item => <tr key={item.app}>
          <td><strong>{t(`au_app_${item.app}`)}</strong><small>SHA-256 {item.sha256.slice(0, 16)}… · {(item.size / 1048576).toFixed(1)} MB</small></td>
          <td className="mt-version">{item.version_name} ({item.version_code})</td>
          <td>{t(`au_source_${item.source}`)}</td>
          <td className="mt-actions">{item.source === "upload" && <button className="danger" onClick={() => void remove(item)}>{t("au_remove")}</button>}</td>
        </tr>)}</tbody>
      </table>}
      <label className="pin-field">{t("au_file")}<input type="file" accept=".apk" data-testid="app-updates-file" disabled={sending} onChange={event => { setFile(event.target.files?.[0] ?? null); setMessage(null); }} /></label>
      <label className="pin-field">{t("au_sha")}<input type="text" data-testid="app-updates-sha" spellCheck={false} disabled={sending} value={sha} onChange={event => setSha(event.target.value)} /></label>
      <p className="muted">{t("au_max")} {Math.floor(state.max_bytes / 1048576)} MB</p>
      <div className="mt-buttons"><button disabled={!file || sending} onClick={() => void upload()}>{t(sending ? "au_sending" : "au_upload")}</button></div>
      {message && <p className={message.bad ? "notice bad" : "notice"} role={message.bad ? "alert" : "status"}>{message.text}</p>}
    </>}
    <div className="mt-buttons"><button onClick={() => void load()}>{t("mu_refresh")}</button></div>
  </article>;
}
