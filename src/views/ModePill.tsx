/**
 * The mode of an inverter as pills: the common mode and, when the unit says more, the finer one it reports; bypass stands out. Display only.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { Translate } from "../components/camera";
import type { SolarInverterReading } from "../solarModel";
import "./solar.css";

export function ModePill({ t, reading }: { t: Translate; reading: SolarInverterReading }) {
  return <>
    <span className={`solar-pill ${reading.mode === "fault" ? "bad" : reading.mode === "battery" ? "warn" : "ok"}`}>{t(`solarMode_${reading.mode}`)}</span>
    {reading.reported_mode && <span className={`solar-pill ${reading.reported_mode === "bypass" ? "bypass" : ""}`} data-testid="reported-mode">{t(`solx_rmode_${reading.reported_mode}`)}</span>}
  </>;
}
