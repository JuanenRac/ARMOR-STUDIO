/**
 * Configuration > Node firmware > Firmware packages > Send firmware to the solar screen: the person picks a package of the solar screen held by the server, one of the screens whose
 * panel the server has registered with its certificate trusted, and gives the screen's own account and password for this one job. The server does the rest over HTTPS pinned to that
 * certificate (see api/screenPush.ts); Studio only says how the job goes and what the screen answered. Off unless the server's option "Firmware to the solar screen" is on.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiError, followScreenPush, passwordCanTravel, readScreenPush, startScreenPush, type ScreenPushJob, type ScreenPushState, type StoreEntry } from "./api";
import { askConfirm } from "./askConfirm";
import { PasswordInput } from "./components/PasswordInput";

type Translate = (key: string) => string;

const fill = (text: string, ...values: Array<string | number>) => text.replace(/\{(\d+)\}/g, (_match, index: string) => String(values[Number(index)] ?? ""));

export function screenError(t: Translate, error: unknown): string {
  const code = error instanceof ApiError ? error.code : typeof error === "string" ? error : "generic";
  const words = t(`sp_err_${code}`);
  return words === `sp_err_${code}` ? `${t("sp_err_generic")} (${code})` : words;
}

/** What a job says in words: the state while it runs, and how it ended. */
export function jobLine(t: Translate, job: ScreenPushJob): string {
  if (job.state === "done") return fill(t("sp_done"), job.version_after ?? job.version);
  if (job.state === "failed") return `${job.rolled_back ? `${t("sp_went_back")} ` : ""}${screenError(t, job.error ?? "generic")}`;
  return `${t(`sp_state_${job.state}`)} ${job.progress} %`;
}

export function ScreenPushSection({ t, origin, held }: { t: Translate; origin: string; held: readonly StoreEntry[] }) {
  const [state, setState] = useState<ScreenPushState | null | undefined>(undefined);   // undefined: reading; null: could not be read
  const [panel, setPanel] = useState("");
  const [packageId, setPackageId] = useState("");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<ScreenPushJob | null>(null);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try { setState(await readScreenPush(origin)); } catch { setState(null); }
  }, [origin]);
  useEffect(() => { void load(); }, [load]);

  const packages = held.filter(entry => entry.type === "solar-hmi");
  const screens = state?.screens ?? [];
  const chosenPanel = panel || screens[0]?.id || "";
  const chosenPackage = packageId || packages[0]?.id || "";
  const running = busy || state?.busy === true;
  const ready = state?.enabled === true && state.store_enabled === true && !!chosenPanel && !!chosenPackage && user.trim() !== "" && password !== "" && !running;

  const send = async () => {
    const entry = packages.find(item => item.id === chosenPackage);
    if (!entry) return;
    if (!passwordCanTravel(password)) { setMessage({ bad: true, text: screenError(t, "password_not_sendable") }); return; }
    if (!(await askConfirm(fill(t("sp_confirm"), entry.version), t))) return;
    setBusy(true); setMessage(null); setJob(null);
    try {
      const id = await startScreenPush(origin, { panel_id: chosenPanel, store_id: chosenPackage, panel_user: user, panel_password: password });
      setPassword("");
      const last = await followScreenPush(origin, id, setJob);
      setMessage({ bad: last.state !== "done", text: jobLine(t, last) });
    } catch (error) { setMessage({ bad: true, text: screenError(t, error) }); }
    setPassword("");
    setBusy(false);
    await load();
  };

  const off = state === null ? t("sp_unreadable") : state === undefined ? "" : !state.enabled ? t("sp_off") : state.store_enabled === false ? t("sp_store_off") : "";
  return <section data-testid="screen-push">
    <h4>{t("sp_title")}</h4>
    <p className="muted small">{t("sp_help")}</p>
    {off !== "" && <p className="notice bad" role="status" data-testid="screen-push-off">{off}</p>}
    {state?.enabled === true && state.store_enabled !== false && <>
      {screens.length === 0 && <p className="muted small" data-testid="screen-push-no-screens">{t("sp_no_screens")}</p>}
      {packages.length === 0 && <p className="muted small" data-testid="screen-push-no-packages">{t("sp_no_packages")}</p>}
      <label className="pin-field">{t("sp_screen")}
        <select data-testid="screen-push-screen" value={chosenPanel} disabled={running} onChange={event => setPanel(event.target.value)}>
          {screens.map(screen => <option key={screen.id} value={screen.id}>{screen.label ? `${screen.label} · ${screen.address}` : `${screen.id} · ${screen.address}`}</option>)}
        </select>
      </label>
      <label className="pin-field">{t("sp_package")}
        <select data-testid="screen-push-package" value={chosenPackage} disabled={running} onChange={event => setPackageId(event.target.value)}>
          {packages.map(entry => <option key={entry.id} value={entry.id}>{`${entry.version} · ${entry.board}`}</option>)}
        </select>
      </label>
      <label className="pin-field">{t("sp_user")}<input type="text" autoComplete="off" data-testid="screen-push-user" value={user} disabled={running} onChange={event => setUser(event.target.value)} /></label>
      <label className="pin-field">{t("sp_password")}<PasswordInput t={t} autoComplete="off" data-testid="screen-push-password" value={password} disabled={running} onChange={event => setPassword(event.target.value)} /></label>
      <div className="mt-buttons"><button type="button" data-testid="screen-push-send" disabled={!ready} onClick={() => void send()}>{t(running ? "sp_sending" : "sp_send")}</button></div>
      {job && job.state !== "done" && job.state !== "failed" && <p className="muted small" role="status" data-testid="screen-push-progress">{jobLine(t, job)}</p>}
    </>}
    {message && <p className={message.bad ? "notice bad" : "notice"} role={message.bad ? "alert" : "status"} data-testid="screen-push-message">{message.text}</p>}
  </section>;
}
