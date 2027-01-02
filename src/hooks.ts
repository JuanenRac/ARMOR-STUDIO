/**
 * Studio data hooks: everything that talks to ARMOR-SERVER on a timer.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { createCameraPreviewUrl, createCameraStreamUrl, listCameraStatus, listCameraViews, listConfiguredCameras, readInfo, remoteCheck, readStatus, sessionUserState, type Reachability, type ServerInfo, type StudioUser } from "./api";
import { mergeServerCameras } from "./cameras";
import type { AnnouncedCapabilities } from "./capabilities";
import { DEMO_STATE, type Camera } from "./domain";
import type { SystemState } from "./types";
import { useViewActive } from "./viewSlots";
import { browserSocket, emitNotice, eventsUrl, LIVE_POLL_MS, onNotice, POLL_MS, retryDelay, stateOf, noticeOf, type LiveSocket, type NoticeType, type SocketFactory } from "./liveStatus";

export type Connection = "synced" | "demo";

/** Poll the server status every three seconds; fall back to labelled demo data when it cannot be reached. */
/** Whether the page is fullscreen, and a button action that goes in when it is not and out when it is. */
export function useFullscreen(onFailure: () => void): { active: boolean; toggle: () => void } {
  const [active, setActive] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const update = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(onFailure);
    else void document.documentElement.requestFullscreen?.().catch(onFailure);
  };
  return { active, toggle };
}

/** Options of the status hook: `live` opens the live channel of the server (the console does; the tests that only poll leave it off) and `socket` says how to open it. */
export type StatusOptions = { live?: boolean; socket?: SocketFactory };

export function useServerStatus(origin: string, options: StatusOptions = {}): { state: SystemState; connection: Connection; latencyMs: number | null; live: boolean; apply: (state: SystemState) => void } {
  const [state, setState] = useState<SystemState>(DEMO_STATE);
  const [connection, setConnection] = useState<Connection>("demo");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const wantLive = options.live === true, openSocket = options.socket ?? browserSocket;
  useEffect(() => {
    let cancelled = false, failures = 0, busy = false, open = false, attempts = 0, socket: LiveSocket | null = null, retry = 0, timer = 0;
    // A late answer must not put an older state over a newer one. A server that has started again counts its revisions from zero: its newer time says so.
    let first = true;
    const take = (next: SystemState) => {
      const replace = first; first = false;
      setState(current => replace || next.revision >= current.revision || next.updated_at > current.updated_at ? next : current);
    };
    // One answer that is late or lost is not a lost server (a browser shares a few connections between the camera pictures and these calls): the console says it is offline after three in a row.
    const refresh = async () => {
      if (busy || document.hidden) return;   // a slow server is not asked again while it has not answered, and a tab nobody is looking at does not ask at all
      busy = true;
      const started = performance.now();
      try { const next = await readStatus(origin); failures = 0; if (!cancelled) { take(next); setConnection("synced"); setLatencyMs(Math.round(performance.now() - started)); } }
      catch { failures += 1; if (!cancelled && failures >= 3) { first = true; setConnection("demo"); setLatencyMs(null); } }
      finally { busy = false; }
    };
    // The asking goes on while the live channel is open, only far less often: it is the net under a channel that may be cut by a proxy without anybody telling.
    const schedule = () => { window.clearInterval(timer); timer = window.setInterval(() => void refresh(), open ? LIVE_POLL_MS : POLL_MS); };
    const connect = () => {
      const url = wantLive ? eventsUrl(origin) : null;
      if (cancelled || !url) return;
      let current: LiveSocket;
      try { current = openSocket(url); } catch { retry = window.setTimeout(connect, retryDelay(++attempts)); return; }
      socket = current;
      current.onopen = () => { if (cancelled) return; attempts = 0; open = true; setLive(true); schedule(); };
      current.onmessage = event => {
        const next = stateOf(event.data);
        if (!next) { const notice = noticeOf(event.data); if (notice && !cancelled) emitNotice(notice); return; }
        if (cancelled) return;
        failures = 0; take(next); setConnection("synced");
      };
      const lost = () => {
        if (socket !== current) return;
        socket = null;
        if (open) { open = false; if (!cancelled) { setLive(false); schedule(); } }
        if (!cancelled) retry = window.setTimeout(connect, retryDelay(++attempts));
      };
      current.onclose = lost; current.onerror = lost;
    };
    void refresh();
    schedule();
    connect();
    const back = () => { if (!document.hidden) void refresh(); };   // the tab is shown again: bring it up to date at once
    document.addEventListener("visibilitychange", back);
    return () => {
      cancelled = true; window.clearInterval(timer); window.clearTimeout(retry); document.removeEventListener("visibilitychange", back);
      const closing = socket; socket = null;
      if (closing) { closing.onopen = closing.onmessage = closing.onclose = closing.onerror = null; try { closing.close(); } catch { /* it was already closed */ } }
    };
  }, [origin, wantLive, openSocket]);
  return { state, connection, latencyMs, live, apply: setState };
}

/**
 * One short-lived stream address per live camera. An address is asked once for each camera and kept while the camera stays live: the list of cameras is read again
 * every minute, and asking again each time gave every picture a new address, so all the streams were dropped and started over (slow, and the pictures blinked).
 * A camera whose address cannot be had does not take the others with it. A camera with a snapshot address and no live video gets the address of its still picture instead,
 * which the server fetches with the camera's login (the address Studio keeps carries none).
 */
export function useStreamUrls(origin: string, cameras: readonly Camera[]): { urls: Record<string, string>; renew: (id: string) => void } {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const liveIds = cameras.filter(camera => camera.enabled && camera.liveVideoAvailable).map(camera => camera.id).sort().join(",");
  const stillIds = cameras.filter(camera => camera.enabled && !camera.liveVideoAvailable && camera.snapshotUrl).map(camera => camera.id).sort().join(",");
  useEffect(() => {
    let cancelled = false;
    const live = liveIds ? liveIds.split(",") : [];
    const still = stillIds ? stillIds.split(",") : [];
    setUrls(current => Object.fromEntries(Object.entries(current).filter(([id]) => live.includes(id) || still.includes(id))));
    for (const id of [...live, ...still]) {
      void (live.includes(id) ? createCameraStreamUrl : createCameraPreviewUrl)(origin, id)
        .then(url => { if (!cancelled) setUrls(current => current[id] ? current : { ...current, [id]: url }); })
        .catch(() => { /* this camera shows no picture until the set of live cameras changes (a still one keeps showing its stored address) */ });
    }
    return () => { cancelled = true; };
  }, [origin, liveIds, stillIds]);
  // A new address for one camera whose picture stopped (the old one may have expired); the picture switches over when the new stream shows its first frame.
  const renew = useCallback((id: string) => {
    void createCameraStreamUrl(origin, id).then(url => setUrls(current => ({ ...current, [id]: url }))).catch(() => undefined);
  }, [origin]);
  return { urls, renew };
}

/**
 * Keep the camera list in step with the server: the read-only view first, then
 * the operator list once the session allows it (retried every minute).
 * Returns whether the operator list could be read.
 */
export function useServerCameras(origin: string, setCameras: Dispatch<SetStateAction<Camera[]>>): boolean {
  const [operatorUnlocked, setOperatorUnlocked] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void listCameraViews(origin)
      .then(reported => { if (!cancelled) setCameras(current => (reported.length ? mergeServerCameras(current, reported) : [])); })
      .catch(() => { /* The server may not be running while Studio starts. */ });
    const restore = async () => {
      try {
        const configured = await listConfiguredCameras(origin);
        if (cancelled) return;
        setOperatorUnlocked(true);
        setCameras(current => (configured.length ? mergeServerCameras(current, configured) : []));
      } catch { if (!cancelled) setOperatorUnlocked(false); }
    };
    void restore();
    const retry = window.setInterval(() => void restore(), 60_000);
    return () => { cancelled = true; window.clearInterval(retry); };
  }, [origin, setCameras]);
  return operatorUnlocked;
}

/** How reachable each camera is, as seen by the server's watchdog (refreshed every ten seconds). */
export function useCameraReachability(origin: string): Record<string, Reachability> {
  const [status, setStatus] = useState<Record<string, Reachability>>({});
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try { const list = await listCameraStatus(origin); if (!cancelled) setStatus(Object.fromEntries(list.map(item => [item.id, item.status]))); }
      catch { if (!cancelled) setStatus({}); }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [origin]);
  return status;
}

/** The server's version, uptime and capabilities, refreshed every fifteen seconds (null while it cannot be read). */
export function useServerInfo(origin: string): ServerInfo | null {
  const [info, setInfo] = useState<ServerInfo | null>(null);
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try { const next = await readInfo(origin); if (!cancelled) setInfo(next); }
      catch { if (!cancelled) setInfo(null); }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [origin]);
  return info;
}

/**
 * The current time in milliseconds, ticking once a second while the menu that asks for it is shown (a menu that is open but hidden does not tick). It lives in the menu that needs
 * it and not in the console as a whole, so a tick draws that menu and nothing else.
 */
export function useNow(intervalMs = 1000): number {
  const active = useViewActive();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [active, intervalMs]);
  return now;
}

/** The current time, ticking once a second. */
export function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  return now;
}

/**
 * Something read from the server again and again while it is shown; `reload` asks for it right now (after a change).
 *
 * A menu that stays open but hidden (see viewSlots) and a tab that is in the background do not ask: every menu visited would add about a hundred requests a minute, which the server's limit counts
 * against a viewer. `always` is for what the whole console needs even when nobody is looking at it (the alarms are announced from a background tab).
 * Asking starts again at once - with an immediate read - when the menu is shown or the tab comes back.
 */
export function usePolled<T>(load: () => Promise<T>, everyMs: number, key: unknown, options: { always?: boolean; topics?: readonly NoticeType[] } = {}): { data: T | null; reload: () => void; failed: boolean; /** When what `data` holds was read (null: nothing yet). */ at: number | null } {
  // What was read is kept with the key it was read for: the answer about one thing is never shown as the answer about another while the new one is on its way.
  const [answer, setAnswer] = useState<{ key: unknown; data: T | null; failed: boolean; at: number | null }>({ key, data: null, failed: false, at: null });
  const [tick, setTick] = useState(0);
  const viewActive = useViewActive();
  const [tabVisible, setTabVisible] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  const always = options.always === true;
  // A notice of the live channel about one of these topics asks at once (the slow asking stays as the net under it).
  const topics = (options.topics ?? []).join(",");
  useEffect(() => {
    if (!topics) return;
    const wanted = topics.split(",");
    return onNotice(notice => { if (wanted.includes(notice.type)) setTick(value => value + 1); });
  }, [topics]);
  useEffect(() => {
    if (always) return;
    const update = () => setTabVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [always]);
  const running = viewActive && (always || tabVisible);
  useEffect(() => {
    if (!running) return;
    let cancelled = false, busy = false;
    const pull = async () => {
      if (busy) return;
      busy = true;
      try { const next = await load(); if (!cancelled) setAnswer({ key, data: next, failed: false, at: Date.now() }); }
      catch { if (!cancelled) setAnswer(current => Object.is(current.key, key) ? { ...current, failed: true } : { key, data: null, failed: true, at: null }); }
      busy = false;
    };
    void pull();
    const timer = window.setInterval(() => void pull(), everyMs);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [key, everyMs, tick, running]);   // eslint-disable-line react-hooks/exhaustive-deps
  const mine = Object.is(answer.key, key);
  return { data: mine ? answer.data : null, reload: () => setTick(value => value + 1), failed: mine && answer.failed, at: mine ? answer.at : null };
}

/**
 * Who is signed in, kept up to date: asked again every minute, when the window comes back into view and a few seconds after an answer that
 * could not be had. Only the server saying "nobody" clears the user: a failed or slow answer keeps the last one, so a hiccup of the network
 * never takes the administrator role away (the Users tab would say "only an administrator" until the page was reloaded).
 */
export type SessionUser = { user: StudioUser | null; /** What the server announced for this person (null: an older server, or nobody signed in). */ capabilities?: AnnouncedCapabilities | null; known: boolean; /** Why the last attempt to ask could not be answered (empty when it could). */ reason: string; refresh: () => void };
/** Whether the server counts this session as coming from outside the house, and the second-factor policy it applies there; asked once per server, null while unknown or from inside. */
export function useRemoteConnection(origin: string, enabled: boolean): { policy: string } | null {
  const [state, setState] = useState<{ policy: string } | null>(null);
  useEffect(() => {
    if (!enabled) { setState(null); return; }
    let cancelled = false;
    remoteCheck(origin).then(check => { if (!cancelled) setState(check.origin === "remote" || check.session_origin === "remote" ? { policy: ["off", "remote", "always"].includes(check.totp_policy) ? check.totp_policy : "off" } : null); }, () => { if (!cancelled) setState(null); });
    return () => { cancelled = true; };
  }, [origin, enabled]);
  return state;
}

export function useSessionUser(origin: string): SessionUser {
  const [answer, setAnswer] = useState<{ user: StudioUser | null; capabilities?: AnnouncedCapabilities | null; known: boolean; reason: string }>({ user: null, capabilities: null, known: false, reason: "" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false, retry: number | undefined;
    const ask = () => void sessionUserState(origin).then(result => {
      if (cancelled) return;
      if (result.state === "user") setAnswer({ user: result.user, capabilities: result.capabilities, known: true, reason: "" });
      else if (result.state === "anonymous") setAnswer({ user: null, capabilities: null, known: true, reason: "" });
      else { setAnswer(current => ({ ...current, reason: result.reason })); retry = window.setTimeout(ask, 4_000); }
    });
    ask();
    const every = window.setInterval(ask, 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") ask(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; window.clearInterval(every); if (retry) window.clearTimeout(retry); document.removeEventListener("visibilitychange", onVisible); };
  }, [origin, tick]);
  return { ...answer, refresh: () => setTick(value => value + 1) };
}

/** The notices of the live channel are coming in: one arrived within the last minute while the channel is open. Used to ask less often what the notices already tell. */
export const NOTICE_FRESH_MS = 60_000;
export function useNoticesFlowing(channelOpen: boolean): boolean {
  const [flowing, setFlowing] = useState(false);
  useEffect(() => {
    if (!channelOpen) { setFlowing(false); return; }
    let timer = 0;
    const stop = onNotice(() => { setFlowing(true); window.clearTimeout(timer); timer = window.setTimeout(() => setFlowing(false), NOTICE_FRESH_MS); });
    return () => { stop(); window.clearTimeout(timer); };
  }, [channelOpen]);
  return flowing;
}
