/**
 * Shown in place of an editor whose data could not be read from the server: what is on screen must never be an empty list that a save would write over the real one.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
export function ReadFailed({ t, title, onRetry }: { t: (key: string) => string; title?: string; onRetry: () => void }) {
  return <article className="stack-card iz-card" data-testid="read-failed">
    {title && <h3>{title}</h3>}
    <p className="notice bad" role="alert">{t("rs_read_failed")}</p>
    <div className="pf-actions"><button type="button" onClick={onRetry}>{t("rs_retry")}</button></div>
  </article>;
}
