/**
 * Configuration > Node firmware > Firmware packages > Send firmware to the solar screen: the person gives the address of the screen, its account and password, the image and the
 * signature of its release, and Studio hands them to the screen's own protected route (see api/screenPush.ts). The screen decides; Studio only says what the screen answered.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D). GPL-3.0-or-later.
 */
import { useState } from "react";
import { ApiError, looksLikeSignature, sendFirmwareToScreen } from "./api";
import { askConfirm } from "./askConfirm";

type Translate = (key: string) => string;

export function screenError(t: Translate, error: unknown): string {
  const code = error instanceof ApiError ? error.code : "generic";
  const words = t(`sp_err_${code}`);
  return words === `sp_err_${code}` ? `${t("sp_err_generic")} (${code})` : words;
}

/** The address as the person typed it, made an origin: a bare host or IP gets https, which is what the screen serves; anything else that is not http(s) is not an address. */
export function screenOrigin(typed: string): string | null {
  const text = typed.trim();
  if (!text) return null;
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(full);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch { return null; }
}

export function ScreenPushSection({ t }: { t: Translate }) {
  const [address, setAddress] = useState("");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [signature, setSignature] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);

  const origin = screenOrigin(address);
  const ready = !!origin && user.trim() !== "" && password !== "" && !!image && !!signature && !busy;

  const send = async () => {
    if (!origin || !image || !signature) return;
    if (!(await askConfirm(t("sp_confirm"), t))) return;
    setBusy(true); setMessage(null);
    try {
      const text = await signature.text();
      if (!looksLikeSignature(text)) throw new ApiError(422, "signature_invalid");
      await sendFirmwareToScreen(origin, user.trim(), password, image, text);
      setMessage({ bad: false, text: t("sp_sent") });
      setPassword("");
    } catch (error) { setMessage({ bad: true, text: screenError(t, error) }); }
    setBusy(false);
  };

  return <section data-testid="screen-push">
    <h4>{t("sp_title")}</h4>
    <p className="muted small">{t("sp_help")}</p>
    <label className="pin-field">{t("sp_address")}<input type="text" inputMode="url" autoComplete="off" spellCheck={false} data-testid="screen-push-address" value={address} disabled={busy} onChange={event => setAddress(event.target.value)} /></label>
    <label className="pin-field">{t("sp_user")}<input type="text" autoComplete="off" data-testid="screen-push-user" value={user} disabled={busy} onChange={event => setUser(event.target.value)} /></label>
    <label className="pin-field">{t("sp_password")}<input type="password" autoComplete="off" data-testid="screen-push-password" value={password} disabled={busy} onChange={event => setPassword(event.target.value)} /></label>
    <label className="pin-field">{t("sp_image")}<input type="file" accept=".bin,application/octet-stream" data-testid="screen-push-image" disabled={busy} onChange={event => { setImage(event.target.files?.[0] ?? null); setMessage(null); }} /></label>
    <label className="pin-field">{t("sp_signature")}<input type="file" accept=".sig2" data-testid="screen-push-signature" disabled={busy} onChange={event => { setSignature(event.target.files?.[0] ?? null); setMessage(null); }} /></label>
    <div className="mt-buttons"><button type="button" data-testid="screen-push-send" disabled={!ready} onClick={() => void send()}>{t(busy ? "sp_sending" : "sp_send")}</button></div>
    {message && <p className={message.bad ? "notice bad" : "notice"} role={message.bad ? "alert" : "status"} data-testid="screen-push-message">{message.text}</p>}
  </section>;
}
