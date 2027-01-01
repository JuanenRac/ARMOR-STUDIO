/**
 * The alarm pop-ups: small cards in a corner of the console that slide in when an alarm comes, pulse while it waits, never cover the work (the page under them stays usable) and close
 * with a click, a key or by themselves. A click on one takes the person to where that alarm is handled.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useState } from "react";
import { errorText } from "../apiErrorText";
import { alarmSentence } from "./route";
import { useAlerts } from "./settings";
import { stopSound } from "./sounds";
import type { Popup } from "./useAlarmAnnouncer";
import "./alerts.css";

const ICON: Record<string, string> = { critical: "⚠", high: "▲", warning: "●" };

export function AlarmPopups({ popups, open, dismiss, dismissAll, acknowledge, t }: { popups: readonly Popup[]; open: (popup: Popup) => void; dismiss: (id: string) => void; dismissAll: () => void; /** Mark the alarm as seen without leaving the page; the pop-up is closed only once the server has taken it. */ acknowledge?: (id: string) => Promise<unknown>; t: (key: string) => string }) {
  const settings = useAlerts();
  const [refused, setRefused] = useState<Record<string, unknown>>({});
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const send = (id: string) => {
    if (!acknowledge) return;
    stopSound();
    setRefused(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
    setSending(current => new Set(current).add(id));
    const over = () => setSending(current => { const next = new Set(current); next.delete(id); return next; });
    acknowledge(id).then(() => { over(); dismiss(id); }, error => { over(); setRefused(current => ({ ...current, [id]: error })); });
  };
  if (popups.length === 0) return null;
  return <div className={`alarm-popups ${settings.popups.blink ? "blink" : ""}`} role="region" aria-label={t("popupRegion")} aria-live="assertive">
    {popups.length > 1 && <button type="button" className="alarm-popups-all" onClick={dismissAll}>{t("popupCloseAll")} ({popups.length})</button>}
    {popups.map(popup => <article key={popup.id} className={`alarm-popup ${popup.alarm.severity}`} role="alert">
      <span className="alarm-popup-icon" aria-hidden="true">{ICON[popup.alarm.severity] ?? "●"}</span>
      <button type="button" className="alarm-popup-body" onClick={() => { stopSound(); open(popup); }} title={t("popupGo")}>
        <strong>{t(`alarm_${popup.alarm.code}`)}</strong>
        <small>{alarmSentence(popup.alarm, t, { type: false, severity: true, source: true })}</small>
        <em>{new Date(popup.alarm.raised_at).toLocaleTimeString()} · {t("popupGo")} ›</em>
      </button>
      {acknowledge && <button type="button" className="alarm-popup-ack" disabled={sending.has(popup.id)} onClick={() => send(popup.id)}>{t("acknowledge")}</button>}
      {popup.id in refused && <p className="notice bad" role="alert">{t("ack_failed").replace("{0}", errorText(t, refused[popup.id], "alarmErr_"))}</p>}
      <button type="button" className="alarm-popup-close" onClick={() => { stopSound(); dismiss(popup.id); }} aria-label={t("close")} title={t("close")}>×</button>
    </article>)}
  </div>;
}
