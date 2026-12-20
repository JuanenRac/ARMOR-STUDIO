// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { Fragment, useEffect, useState } from "react";
import { readConnection, saveConnection, type ConnectionState } from "./api";
import { parseServerOrigin } from "./config";
import { errorText } from "./apiErrorText";
import { UsersPanel } from "./UsersPanel";
import { BrokerPanel, FilesPanel, ServicesPanel } from "./AdminPanel";
import { FirmwarePanel } from "./FirmwarePanel";
import { EquipmentFirmware } from "./EquipmentFirmware";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { CapturePanel } from "./CapturePanel";
import { NotificationsPanel } from "./NotificationsPanel";
import { InstallationPanel } from "./InstallationPanel";
import { UpdatesPanel } from "./UpdatesPanel";
import { ConsolePanel } from "./ConsolePanel";
import { PreferencesPanel } from "./PreferencesPanel";
import { SecurityPanel } from "./SecurityPanel";
import type { NetworkOverview } from "./networkModel";
import "./configuration.css";
import { MenuLogo, MenuTitle, type LogoKind } from "./menuLogos";
import { BatteryMaintenance } from "./BatteryMaintenance";
import { BatteryServicePanel } from "./BatteryServicePanel";

type Tab = "general" | "users" | "services" | "broker" | "files" | "installation" | "firmware" | "updates" | "console" | "notifications" | "capture" | "preferences" | "security" | "batteries" | "diagnostics";
type Props = {
  t: (key: string) => string;
  origin: string; setOrigin: (value: string) => void;
  theme: string; themes: readonly string[]; setTheme: (value: string) => void;
  language: string; languages: readonly { code: string; name: string }[]; setLanguage: (value: string) => void;
  connection: string; savePreferences: () => void; exportSite: () => void;
  operatorUnlocked: boolean; isAdmin: boolean; /** A viewer only looks: the tabs that change the installation are not offered. */ isViewer?: boolean;
  /** What the network node has found: the nodes to update are picked from it. */
  network?: NetworkOverview | null;
};

/** The small animated logo of each tab, drawn from the ones of the menus. */
const TAB_LOGO: Record<Tab, LogoKind> = {
  general: "configuration", users: "overview", services: "services", broker: "network", files: "record", installation: "system", firmware: "electrical", updates: "system", console: "system",
  notifications: "alarms", capture: "cameras", preferences: "configuration", security: "alarmPanels", batteries: "electrical", diagnostics: "history",
};
const VIEWER_TABS: readonly string[] = ["general", "users", "preferences", "security"];
/** The tabs in groups, from what is the person's own to what is the system's: the interface; people, alerts and what is recorded; the nodes' firmware and Studio's updates; the server and what it runs on. */
const tabGroups: Tab[][] = [["general", "preferences"], ["users", "security", "notifications", "capture"], ["firmware", "batteries", "updates"], ["services", "broker", "files", "diagnostics", "installation", "console"]];

/** Can the browser reach something at this address at all? (no-cors: only a network failure rejects, which is what a wrong scheme or port gives.) */
async function reachable(url: string): Promise<boolean> {
  const control = new AbortController(), timer = window.setTimeout(() => control.abort(), 4000);
  try { await fetch(url, { mode: "no-cors", signal: control.signal, cache: "no-store" }); return true; } catch { return false; } finally { window.clearTimeout(timer); }
}

/** The server's address with a button that tells a wrong scheme (https against a server that speaks plain http, or the other way round) from a server that is down. */
function OriginCheck({ t, origin, setOrigin }: { t: (key: string) => string; origin: string; setOrigin: (value: string) => void }) {
  const [result, setResult] = useState<{ text: string; use?: string }>({ text: "" });
  const [busy, setBusy] = useState(false);
  const check = async () => {
    const value = origin.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(value)) { setResult({ text: t("oc_scheme") }); return; }
    setBusy(true);
    try {
      if (await reachable(value)) { setResult({ text: t("oc_ok") }); return; }
      const other = value.startsWith("https://") ? `http://${value.slice(8)}` : `https://${value.slice(7)}`;
      if (await reachable(other)) setResult({ text: t(value.startsWith("https://") ? "oc_try_http" : "oc_try_https"), use: other });
      else setResult({ text: t("oc_down") });
    } finally { setBusy(false); }
  };
  return <>
    <button type="button" onClick={() => void check()} disabled={busy}>{t("oc_check")}</button>
    {result.text && <p className="hint">{result.text}{result.use && <> <button type="button" onClick={() => { setOrigin(result.use!); setResult({ text: t("oc_changed") }); }}>{t("oc_use")} {result.use}</button></>}</p>}
  </>;
}

/** The technical settings of the server: where it listens and where Studio is served (an administrator's). */
function ServerSettings({ t, origin, isAdmin }: { t: (key: string) => string; origin: string; isAdmin: boolean }) {
  const [state, setState] = useState<ConnectionState | null>(null);
  const [form, setForm] = useState({ host: "", port: "", studio_port: "" });
  const [message, setMessage] = useState("");
  const apply = (next: ConnectionState) => {
    setState(next);
    setForm({ host: next.saved.host ?? "", port: next.saved.port === undefined ? "" : String(next.saved.port), studio_port: next.saved.studio_port === undefined ? "" : String(next.saved.studio_port) });
  };
  useEffect(() => { if (isAdmin) void readConnection(origin).then(apply).catch(() => setMessage(t("cs_admin_only"))); }, [origin, isAdmin]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!isAdmin) return <article className="stack-card wide-card"><p className="eyebrow">{t("gen_server_kicker")}</p><h3>{t("cs_title")}</h3><p className="muted">{t("cs_admin_only")}</p></article>;
  const save = async () => {
    const number = (value: string) => value.trim() === "" ? undefined : Number(value);
    try { apply(await saveConnection(origin, { host: form.host.trim() || undefined, port: number(form.port), studio_port: number(form.studio_port) })); setMessage(t("cs_done")); }
    catch (error) { setMessage(`${t("cs_error")}${errorText(t, error, "srv_err_")}`); }
  };
  const field = (key: "host" | "port" | "studio_port", label: string, help?: string) => <div className="camera-field"><label><span>{label}</span><input value={form[key]} inputMode={key === "host" ? "text" : "numeric"} placeholder={t("cs_leave_empty")} onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))} /></label>{help && <p className="field-help">{help}</p>}</div>;
  return <article className="stack-card camera-form wide-card"><p className="eyebrow">{t("gen_server_kicker")}</p><h3>{t("cs_title")}</h3><p className="muted">{t("cs_help")}</p>
    {state && <p className="notice"><b>{t("cs_active")}:</b> {state.active.host}:{state.active.port}{state.active.tls ? " (https)" : ""}</p>}
    {field("host", t("cs_host"), t("cs_host_help"))}{field("port", t("cs_port"))}{field("studio_port", t("cs_studio_port"))}
    <div className="camera-form-actions"><button className="primary" onClick={() => void save()}>{t("cs_save")}</button></div>
    {state?.restart_required && <p className="notice">{t("cs_restart")}</p>}<p className="notice" role="status">{message}</p>
  </article>;
}

export function ConfigurationPanel(props: Props) {
  const { t } = props;
  const [tab, setTab] = useState<Tab>("general");
  // The address is applied when the person finishes (leaves the box or presses Enter), not on every key: each key would otherwise be "a new server" for the whole console.
  const [draftOrigin, setDraftOrigin] = useState(props.origin);
  useEffect(() => { setDraftOrigin(props.origin); }, [props.origin]);
  const applyOrigin = (value: string) => {
    const parsed = parseServerOrigin(value.trim());
    if (parsed && parsed !== props.origin) props.setOrigin(parsed);
    else setDraftOrigin(parsed ?? props.origin);   // not an address: the one in use comes back
  };
  const applyDraftOrigin = () => applyOrigin(draftOrigin);
  const tabLabel = (item: Tab) => t("tab" + item[0].toUpperCase() + item.slice(1));

  return <section className="configuration">
    <div className="panel-heading"><MenuTitle kind="configuration"><p className="eyebrow">{t("systemConfiguration")}</p><h2>{t("configuration")}</h2><p className="muted">{t("configurationHelp")}</p></MenuTitle></div>
    <div className="config-tabs" role="tablist" aria-label={t("configuration")} data-tour="config-tabs">
      {tabGroups.map(group => group.filter(item => !props.isViewer || VIEWER_TABS.includes(item))).filter(group => group.length > 0).map((group, position) => <Fragment key={group[0]}>{position > 0 && <span className="tab-sep" aria-hidden="true" />}{group.map(item => <button key={item} data-tour={`tab-${item}`} className={tab === item ? "active" : ""} role="tab" aria-selected={tab === item} onClick={() => setTab(item)}><MenuLogo kind={TAB_LOGO[item]} size={18} /> {tabLabel(item)}</button>)}</Fragment>)}
    </div>
    {tab === "general" && <div className="config-grid">
      <article className="stack-card"><p className="eyebrow">{t("gen_browser_kicker")}</p><h3>{t("gen_browser_title")}</h3><p className="muted">{t("gen_browser_help")}</p><label>{t("serverOrigin")}<input value={draftOrigin} onChange={event => setDraftOrigin(event.target.value)} onBlur={applyDraftOrigin} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); applyDraftOrigin(); } }} inputMode="url" /></label><OriginCheck t={t} origin={draftOrigin} setOrigin={value => { setDraftOrigin(value); applyOrigin(value); }} /><small>{props.connection}</small><p className={`operator-session ${props.operatorUnlocked ? "ready" : ""}`}>{props.operatorUnlocked ? t("studioAccessActive") : t("studioAccessWaiting")}</p><small>{t("studioAccessNotice")}</small><button onClick={props.savePreferences}>{t("savePreferences")}</button><button onClick={props.exportSite}>{t("exportSite")}</button></article>
      <ServerSettings t={t} origin={props.origin} isAdmin={props.isAdmin} />
      <article className="stack-card"><p className="eyebrow">{t("gen_ui_kicker")}</p><h3>{t("interface")}</h3><label>{t("theme")}<select value={props.theme} onChange={event => props.setTheme(event.target.value)}>{props.themes.map(item => <option key={item}>{item}</option>)}</select></label><label>{t("language")}<select value={props.language} onChange={event => props.setLanguage(event.target.value)}>{props.languages.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label><button onClick={props.savePreferences}>{t("saveUi")}</button></article>
    </div>}
    {tab === "users" && <UsersPanel t={t} origin={props.origin} />}
    {tab === "security" && <SecurityPanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "services" && <ServicesPanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "broker" && <BrokerPanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "diagnostics" && <DiagnosticsPanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "files" && <FilesPanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "installation" && <InstallationPanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "notifications" && <NotificationsPanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "capture" && <CapturePanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "preferences" && <PreferencesPanel t={t} language={props.language} />}
    {tab === "updates" && <UpdatesPanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "console" && <ConsolePanel t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "batteries" && <BatteryMaintenance t={t} origin={props.origin} isAdmin={props.isAdmin} />}
    {tab === "batteries" && <BatteryServicePanel t={t} origin={props.origin} isAdmin={props.isAdmin} canOperate={!props.isViewer} />}
    {tab === "firmware" && <FirmwarePanel t={t} origin={props.origin} isAdmin={props.isAdmin} network={props.network ?? null} />}
    {tab === "firmware" && props.isAdmin && <EquipmentFirmware t={t} origin={props.origin} />}
  </section>;
}
