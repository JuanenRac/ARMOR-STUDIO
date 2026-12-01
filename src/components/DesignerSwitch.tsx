/**
 * The strip over a designer that goes to any of the others: the five drawings describe the same house.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D). GPL-3.0-or-later.
 */
import type { View } from "../domain";
import "../solarDesign/solar-designer.css";

export const DESIGNER_VIEWS: readonly View[] = ["siteDesigner", "alarmDesigner", "electricalDesigner", "networkDesigner", "solarDesigner"];

export function DesignerSwitch({ current, open, t }: { current: View; open: (view: View) => void; t: (key: string) => string }) {
  return <nav className="designer-switch" aria-label={t("designers_nav")}>
    {DESIGNER_VIEWS.map(view => <button type="button" key={view} data-view={view} aria-current={view === current ? "page" : undefined} onClick={() => open(view)}>{t(view)}</button>)}
  </nav>;
}
