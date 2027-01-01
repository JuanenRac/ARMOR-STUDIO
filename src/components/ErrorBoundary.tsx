/**
 * Keeps a part of the console that fails to draw from taking the whole page with it: a menu shows what happened and the rest (the other menus, the alarm pop-ups) goes on working.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { Component, type ReactNode } from "react";

type Props = { t: (key: string) => string; /** The whole application failed, not one menu. */ whole?: boolean; children: ReactNode };

export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    const { t, whole } = this.props;
    return <div className="notice bad" role="alert" data-testid="error-boundary">
      <p><strong>{t(whole ? "eb_app" : "eb_menu")}</strong></p>
      {!whole && <p>{t("eb_menu_help")}</p>}
      <button type="button" onClick={() => window.location.reload()}>{t("eb_reload")}</button>
    </div>;
  }
}
