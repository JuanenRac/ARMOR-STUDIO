/**
 * The level of the notices (1 to 10, 10 the most serious) in Configuration > Notifications: everyone chooses the minimum of their own phones; an administrator also sets the
 * minimum of the server, how repeated lesser alarms are summed up and the level of each kind of notice. What is under a minimum is still raised, kept and shown here.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useCallback, useEffect, useState } from "react";
import { readMyNotices, readNotices, saveMyNotices, saveNotices, type NoticeMine, type NoticeSettings } from "./api";
import { errorText } from "./apiErrorText";

type Translate = (key: string) => string;
type Props = { t: Translate; origin: string; isAdmin: boolean };

export const NOTICE_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
/** Told whatever the minimum, so their level is not offered for change. */
const ALWAYS = new Set(["alert.test", "alarm.escalated", "duress_disarm", "panic"]);

/** The name of a kind of notice: an alarm code, a message about the system, or a code raised as high (`code.high`). */
export function noticeKindName(t: Translate, key: string): string {
  if (key.endsWith(".high")) return `${t(`alarm_${key.slice(0, -5)}`)} (${t("nl_high")})`;
  return key.includes(".") ? t(`nl_msg_${key.replace(".", "_")}`) : t(`alarm_${key}`);
}
/** The kinds whose level can be changed, the least serious first (by their own level), then by name. */
export function noticeKinds(t: Translate, defaults: Record<string, number>): string[] {
  return Object.keys(defaults).filter(key => !ALWAYS.has(key)).sort((a, b) => defaults[a]! - defaults[b]! || noticeKindName(t, a).localeCompare(noticeKindName(t, b)));
}

function LevelSelect({ value, onChange, label, from = 1, zero }: { value: number; onChange: (level: number) => void; label: string; from?: number; zero?: string }) {
  return <select aria-label={label} value={value} onChange={event => onChange(Number(event.target.value))}>
    {from === 0 && <option value={0}>{zero}</option>}
    {NOTICE_LEVELS.map(level => <option key={level} value={level}>{level}</option>)}
  </select>;
}

export function NoticesSection({ t, origin, isAdmin }: Props) {
  const [mine, setMine] = useState<NoticeMine | null>(null);
  const [settings, setSettings] = useState<NoticeSettings | null>(null);
  const [min, setMin] = useState(5), [windowSeconds, setWindowSeconds] = useState("60"), [groupMax, setGroupMax] = useState(6);
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const take = useCallback((next: NoticeSettings) => {
    setSettings(next); setMine(next.mine); setMin(next.min_level); setWindowSeconds(String(next.group_window_s)); setGroupMax(next.group_max_level); setLevels(next.levels);
  }, []);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        if (isAdmin) { const next = await readNotices(origin); if (live) take(next); }
        else { const next = await readMyNotices(origin); if (live) setMine(next); }
      } catch (error) { if (live) setMessage(errorText(t, error, "nl_err_")); }
    })();
    return () => { live = false; };
  }, [origin, isAdmin, take]);   // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setMessage("");
    try { await work(); setMessage(t("nl_saved")); } catch (error) { setMessage(errorText(t, error, "nl_err_")); } finally { setBusy(false); }
  };
  const chooseMine = (value: string) => void run(async () => {
    const next = await saveMyNotices(origin, value === "" ? null : Number(value));
    setMine(next);
  });
  const save = () => void run(async () => {
    const seconds = Math.min(3600, Math.max(0, Math.round(Number(windowSeconds) || 0)));
    take(await saveNotices(origin, { min_level: min, group_window_s: seconds, group_max_level: groupMax, levels }));
  });

  return <div className="fw-grid">
    <div className="fw-col">
      <article className="stack-card fw-card">
        <h3>{t("nl_title")}</h3>
        <p className="muted">{t("nl_help")}</p>
        <label>{t("nl_mine")}
          <select aria-label={t("nl_mine")} value={mine?.min_level ?? ""} disabled={!mine || busy} onChange={event => chooseMine(event.target.value)}>
            <option value="">{t("nl_follow").replace("{0}", String(mine?.server_min_level ?? "—"))}</option>
            {NOTICE_LEVELS.map(level => <option key={level} value={level}>{level}</option>)}
          </select>
        </label>
        <p className="muted small">{t("nl_mine_help")}</p>
        {isAdmin && <>
          <h4 className="fw-flow-title">{t("nl_server")}</h4>
          <label>{t("nl_min")}<LevelSelect label={t("nl_min")} value={min} onChange={setMin} /></label>
          <label>{t("nl_window")}<input type="number" min={0} max={3600} value={windowSeconds} onChange={event => setWindowSeconds(event.target.value)} /></label>
          <label>{t("nl_group_max")}<LevelSelect label={t("nl_group_max")} value={groupMax} onChange={setGroupMax} from={0} zero={t("nl_never")} /></label>
          <p className="muted small">{t("nl_group_help")}</p>
          <div className="camera-form-actions">
            <button className="primary" type="button" onClick={save} disabled={!settings || busy}>{t("nl_save")}</button>
          </div>
        </>}
        {message && <p className="muted" role="status">{message}</p>}
      </article>
    </div>
    {isAdmin && <div className="fw-col">
      <article className="stack-card fw-card">
        <h3>{t("nl_kinds")}</h3>
        <p className="muted small">{t("nl_always")}</p>
        <div className="camera-form-actions">
          <button type="button" onClick={() => setLevels({})} disabled={!settings || Object.keys(levels).length === 0}>{t("nl_defaults")}</button>
        </div>
        {settings && <ul className="notice-kinds">
          {noticeKinds(t, settings.defaults).map(key => {
            const value = levels[key] ?? settings.defaults[key]!;
            return <li key={key} data-kind={key} className={levels[key] !== undefined && levels[key] !== settings.defaults[key] ? "changed" : ""}>
              <span>{noticeKindName(t, key)}</span>
              <LevelSelect label={noticeKindName(t, key)} value={value} onChange={level => setLevels(current => ({ ...current, [key]: level }))} />
            </li>;
          })}
        </ul>}
      </article>
    </div>}
  </div>;
}
