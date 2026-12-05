/**
 * The mode of an inverter as it reports it, as a pill; bypass stands out. Display only.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D). GPL-3.0-or-later.
 */
import type { Translate } from "../components/camera";
import type { SolarInverterReading } from "../solarModel";
import { shownMode } from "../solarSupply";
import "./solar.css";

export function ModePill({ t, reading }: { t: Translate; reading: SolarInverterReading }) {
  const mode = shownMode(reading);
  const tone = reading.mode === "fault" ? "bad" : mode === "bypass" ? "bypass" : reading.mode === "battery" ? "warn" : "ok";
  return <span className={`solar-pill ${tone}`}>{t(`solarMode_${mode}`)}</span>;
}
