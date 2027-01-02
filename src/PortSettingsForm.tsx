/**
 * The form that changes the chemistry, the nominal voltage and the cell limits of a battery port in the settings of its node (an administrator). Nothing is written to the battery.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useEffect, useState } from "react";
import { CHEMISTRY_LIMITS, limitsInOrder, readPortSettings, sendPortSettings, type PortChemistry, type PortLimits, type PortSettingsOrder, type PortSettingsRequest } from "./api/portSettings";
import type { Translate } from "./components/camera";
import { askConfirm } from "./askConfirm";
import { errorText } from "./apiErrorText";

type Current = { chemistry?: PortChemistry; nominal_v?: number; cell_limits?: { low_alarm_v: number; low_warn_v: number; high_warn_v: number; high_alarm_v: number } };

const LIMIT_KEYS = ["low_alarm_mv", "low_warn_mv", "high_warn_mv", "high_alarm_mv"] as const;

export function limitsOf(reading: Current): PortLimits {
  const told = reading.cell_limits;
  if (!told) return CHEMISTRY_LIMITS[reading.chemistry ?? "lfp"];
  return { low_alarm_mv: Math.round(told.low_alarm_v * 1000), low_warn_mv: Math.round(told.low_warn_v * 1000), high_warn_mv: Math.round(told.high_warn_v * 1000), high_alarm_mv: Math.round(told.high_alarm_v * 1000) };
}

export function PortSettingsForm({ t, origin, node, device, reading }: { t: Translate; origin: string; node: string; device: string; reading: Current }) {
  const [chemistry, setChemistry] = useState<PortChemistry>(reading.chemistry ?? "lfp");
  const [nominal, setNominal] = useState<number>(reading.nominal_v ?? 0);
  const [limits, setLimits] = useState<PortLimits>(() => limitsOf(reading));
  const [order, setOrder] = useState<PortSettingsOrder | null>(null);
  const [error, setError] = useState("");
  const waiting = order?.state === "waiting";
  const [touched, setTouched] = useState(false);
  const told = JSON.stringify([reading.chemistry, reading.nominal_v, reading.cell_limits]);
  // what the node says arrives after the form is drawn: it is taken while the person has not chosen anything
  useEffect(() => {
    if (touched) return;
    setChemistry(reading.chemistry ?? "lfp"); setNominal(reading.nominal_v ?? 0); setLimits(limitsOf(reading));
  }, [told, touched]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      readPortSettings(origin).then(all => { const found = all.orders.find(item => item.id === order?.id); if (found) setOrder(found); }).catch(() => undefined);
    }, 2000);
    return () => clearInterval(timer);
  }, [waiting, order?.id, origin]);

  const send = async () => {
    const now = limitsOf(reading), line = (kind: string, values: PortLimits) => `${kind}: ${LIMIT_KEYS.map(key => values[key]).join(" / ")} mV`;
    if (!(await askConfirm(`${t("guard_port_ask")}\n\n${line((reading.chemistry ?? "-").toUpperCase(), now)}\n${line(chemistry.toUpperCase(), limits)}`, t))) return;
    setError(""); setOrder(null);
    sendPortSettings(origin, { node, device, chemistry, nominal_v: nominal as PortSettingsRequest["nominal_v"], cell_limits: limits })
      .then(setOrder)
      .catch((why: { code?: string; message?: string }) => setError(why.code === "port_settings_disabled" ? t("sxp_ps_off") : errorText(t, why, "sxp_ps_err_")));
  };

  return <details className="bat-port-settings">
    <summary>{t("sxp_ps_title")}</summary>
    <p className="muted">{t("sxp_ps_help")}</p>
    <label>{t("solx_chemistry")} <select value={chemistry} onChange={event => { const next = event.target.value as PortChemistry; setTouched(true); setChemistry(next); setLimits(CHEMISTRY_LIMITS[next]); }}>
      <option value="lfp">LiFePO4</option><option value="lto">LTO</option><option value="li-ion">Li-ion</option>
    </select></label>
    <label>{t("sxp_ps_nominal")} <select value={nominal} onChange={event => { setTouched(true); setNominal(Number(event.target.value)); }}>
      <option value={0}>–</option><option value={12}>12 V</option><option value={24}>24 V</option><option value={48}>48 V</option>
    </select></label>
    {LIMIT_KEYS.map(key => <label key={key}>{t(`sxp_ps_${key}`)} <input type="number" min={1500} max={4500} step={10} value={limits[key]} onChange={event => { setTouched(true); setLimits({ ...limits, [key]: Number(event.target.value) }); }} /></label>)}
    {!limitsInOrder(limits) && <p className="solar-notice bad" role="alert">{t("sxp_ps_order")}</p>}
    <button type="button" disabled={waiting || !limitsInOrder(limits)} onClick={() => void send()}>{t("sxp_ps_send")}</button>
    {error && <p className="solar-notice bad" role="alert">{error}</p>}
    {order && <p className={`solar-notice ${order.state === "refused" || order.state === "no_answer" ? "bad" : ""}`} role="status">{t(`sxp_ps_${order.state}`)}{order.refusal ? ` (${order.refusal})` : ""}</p>}
  </details>;
}
