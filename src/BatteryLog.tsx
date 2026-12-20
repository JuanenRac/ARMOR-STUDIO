/**
 * The history a Pylontech battery keeps itself (one point every half hour, kept inside the battery), read once when somebody presses the button: the server asks the gateway node,
 * the node reads the battery's console between two of its readings and the points are drawn here. Nothing is read on a schedule and nothing is ever written to the battery.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useEffect, useState } from "react";
import { ApiError } from "./api/transport";
import { batteryLogAsk, batteryLogRead, type BatteryLogPoint, type BatteryLogRead } from "./api/battery";
import type { Translate } from "./components/camera";
import { ProChart } from "./solarCharts";
import { SOLAR_COLOURS } from "./solarGraphics";
import type { SolarSample } from "./solarModel";

/** What the card shows: nothing asked yet, on its way, or how it ended. */
export type LogPhase = "idle" | "requesting" | "receiving" | "done" | "timeout" | "error";
/** How long the card waits for the server to say anything new before it calls the read timed out by itself (the server ends a silent read after 150 s). */
export const LOG_PATIENCE_MS = 200_000;
const POLL_MS = 2_000;
/** The reasons the server or the node may give, each with its sentence; anything else is told as a general failure. */
export const LOG_ERRORS = ["no_port", "not_pylontech", "busy", "not_allowed", "no_answer", "disabled", "unknown_node", "forbidden", "mqtt_unavailable", "invalid_request", "rate_limited"] as const;
export const logErrorKey = (code: string | undefined): string => (code && (LOG_ERRORS as readonly string[]).includes(code) ? `bh_err_${code}` : "bh_err_generic");

/** The phase of a read as the server last told it, or timed out here when the server has said nothing new for too long. */
export function logPhase(read: BatteryLogRead | null, heardAt: number, now: number): LogPhase {
  if (!read) return "idle";
  if (read.state === "requesting" || read.state === "receiving") return now - heardAt > LOG_PATIENCE_MS ? "timeout" : read.state;
  return read.state;
}

/** The moment of a point: the battery prints its own clock as yy-mm-dd and hh:mm:ss, read here as the local time of the installation. Undefined when it cannot be read. */
export function pointTime(point: Pick<BatteryLogPoint, "date" | "time">): number | undefined {
  const day = /^(\d{2})-(\d{2})-(\d{2})$/.exec(point.date), clock = /^(\d{2}):(\d{2}):(\d{2})$/.exec(point.time);
  if (!day || !clock) return undefined;
  const [year, month, date] = [2000 + Number(day[1]), Number(day[2]), Number(day[3])];
  const [hour, minute, second] = [Number(clock[1]), Number(clock[2]), Number(clock[3])];
  if (month < 1 || month > 12 || date < 1 || date > 31 || hour > 23 || minute > 59 || second > 59) return undefined;
  const moment = new Date(year, month - 1, date, hour, minute, second).getTime();
  return Number.isFinite(moment) ? moment : undefined;
}

/** The points as samples for the charts, in time order; a point whose clock cannot be read is left out. */
export function logSamples(points: readonly BatteryLogPoint[]): SolarSample[] {
  const samples: SolarSample[] = [];
  for (const point of points) {
    const t = pointTime(point);
    if (t === undefined) continue;
    const sample: SolarSample = { t, voltage_v: point.voltage_v, current_a: point.current_a, temperature_c: point.temperature_c, cell_low_v: point.cell_low_v, cell_high_v: point.cell_high_v };
    if (typeof point.soc_percent === "number") sample.soc_percent = point.soc_percent;
    samples.push(sample);
  }
  return samples.sort((a, b) => a.t - b.t);
}

/** The console port of the node a stack answers on, when the node said it; otherwise the first port. */
export function stackPort(modules: readonly object[]): number {
  for (const module of modules) {
    const port = (module as { console_port?: unknown }).console_port;
    if (typeof port === "number" && Number.isInteger(port) && port >= 1 && port <= 10) return port;
  }
  return 1;
}

type Props = { t: Translate; origin: string; node: string; modules: readonly object[] };

export function BatteryLogCard({ t, origin, node, modules }: Props) {
  const [port, setPort] = useState(() => stackPort(modules));
  const [read, setRead] = useState<BatteryLogRead | null>(null);
  const [heardAt, setHeardAt] = useState(0);
  const [refused, setRefused] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const phase = refused ? "error" : asking ? "requesting" : logPhase(read, heardAt, now);
  const active = phase === "requesting" || phase === "receiving";

  // While the read is on its way the card asks the server for it every two seconds; a change in the number of pieces counts as news.
  useEffect(() => {
    if (!read || (read.state !== "requesting" && read.state !== "receiving")) return;
    let stop = false;
    const timer = setInterval(() => {
      setNow(Date.now());
      batteryLogRead(origin, read.id).then(next => {
        if (stop) return;
        if (next.parts !== read.parts || next.state !== read.state) setHeardAt(Date.now());
        setRead(next);
      }).catch(() => undefined);
    }, POLL_MS);
    return () => { stop = true; clearInterval(timer); };
  }, [origin, read]);

  const ask = () => {
    setRefused(null);
    setAsking(true);
    batteryLogAsk(origin, { node, port })
      .then(answer => { setRead(answer); setHeardAt(Date.now()); setNow(Date.now()); })
      .catch((error: unknown) => setRefused(error instanceof ApiError ? error.code : "generic"))
      .finally(() => setAsking(false));
  };

  const samples = read ? logSamples(read.points) : [];
  const from = samples[0]?.t ?? 0, to = samples[samples.length - 1]?.t ?? 0;
  const common = { t, samples, from, to: to > from ? to : from + 1 };
  const name = (what: string) => `battery-log-${node}-${port}-${what}.csv`;
  const statusKey = `bh_state_${phase}`;
  const reason = refused ?? (phase === "error" ? read?.error : undefined);
  return <section className="solar-card bat-log" data-testid="battery-log">
    <div className="solar-card-head">
      <h3>{t("bh_title")}</h3>
      {phase !== "idle" && <span className={`solar-pill ${phase === "done" ? "ok" : phase === "error" || phase === "timeout" ? "bad" : "warn"}`} role="status" data-testid="battery-log-state">{t(statusKey)}</span>}
    </div>
    <p className="muted small">{t("bh_help")}</p>
    <div className="bat-log-ask">
      <label className="sl-pro-pick">{t("bh_port")} <select value={port} disabled={active} onChange={event => setPort(Number(event.target.value))}>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
      <button type="button" className="primary" disabled={active} onClick={ask} data-testid="battery-log-read">{t("bh_read")}</button>
    </div>
    {phase === "error" && <p className="solar-notice bad" role="alert">{t(logErrorKey(reason))}</p>}
    {phase === "timeout" && <p className="solar-notice bad" role="alert">{t("bh_timeout_help")}</p>}
    {read && read.points.length > 0 && <p className="muted small" data-testid="battery-log-count">{t("bh_points").replace("{0}", String(read.points.length)).replace("{1}", read.save_every_s ? String(Math.round(read.save_every_s / 60)) : "30")}</p>}
    {read && !active && read.points.length === 0 && phase !== "error" && <p className="muted small">{t("bh_none")}</p>}
    {samples.length > 0 && <div className="bat-charts" key={read?.id}>
      <ProChart {...common} title={t("solarVoltage")} decimals={2} csvName={name("voltage")} series={[{ key: "voltage_v", label: t("solarVoltage"), color: SOLAR_COLOURS.load, unit: "V" }]} />
      <ProChart {...common} title={t("solarCurrent")} csvName={name("current")} series={[{ key: "current_a", label: t("solarCurrent"), color: SOLAR_COLOURS.pv, unit: "A" }]} />
      <ProChart {...common} title={t("solarTemperature")} csvName={name("temperature")} series={[{ key: "temperature_c", label: t("solarTemperature"), color: SOLAR_COLOURS.bad, unit: "°C" }]} />
      <ProChart {...common} title={t("bh_cells")} decimals={3} csvName={name("cells")} series={[{ key: "cell_low_v", label: t("bh_cell_low"), color: SOLAR_COLOURS.battery, unit: "V" }, { key: "cell_high_v", label: t("bh_cell_high"), color: SOLAR_COLOURS.grid, unit: "V" }]} />
      {samples.some(sample => typeof sample.soc_percent === "number") && <ProChart {...common} title={t("solarSoc")} decimals={0} csvName={name("soc")} series={[{ key: "soc_percent", label: t("solarSoc"), color: SOLAR_COLOURS.battery, unit: "%" }]} />}
    </div>}
  </section>;
}
