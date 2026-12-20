/**
 * Reads a QR sticker with the camera of the computer or from a picture of it, whatever it says: the caller decides what to do with the text. The battery service mode reads two stickers
 * with it (the one on a battery and the one on the slot of a group). The camera is released as soon as something is read or the card is closed.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { Translate } from "./components/camera";
import { readQr } from "./ProvisioningQr";

type Props = { t: Translate; /** Called with the text of each code read; return true to stop looking. */ onText: (text: string) => boolean; onClose: () => void; testId?: string };

export function QrScanner({ t, onText, onClose, testId }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState("");
  const handler = useRef(onText);
  handler.current = onText;

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) { setMessage(t("adm_qr_no_camera")); return; }
    let stopped = false, stream: MediaStream | null = null, timer = 0, last = "";
    const canvas = document.createElement("canvas");
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then(opened => {
      if (stopped) { opened.getTracks().forEach(track => track.stop()); return; }
      stream = opened;
      const element = video.current;
      if (!element) return;
      element.srcObject = opened;
      void element.play().catch(() => undefined);
      timer = window.setInterval(() => {
        if (element.videoWidth === 0) return;
        canvas.width = element.videoWidth; canvas.height = element.videoHeight;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return;
        context.drawImage(element, 0, 0);
        const text = readQr(context.getImageData(0, 0, canvas.width, canvas.height));
        if (text === null || text === last) return;
        last = text;   // the same sticker in front of the camera is not told again
        if (handler.current(text)) window.clearInterval(timer);
      }, 250);
    }).catch(() => { if (!stopped) setMessage(t("adm_qr_no_camera")); });
    return () => { stopped = true; window.clearInterval(timer); stream?.getTracks().forEach(track => track.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fromPicture = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("canvas");
      context.drawImage(bitmap, 0, 0);
      const text = readQr(context.getImageData(0, 0, canvas.width, canvas.height));
      if (text === null) setMessage(t("adm_qr_none_found")); else handler.current(text);
    } catch { setMessage(t("adm_qr_none_found")); }
  };

  return <div className="provision-scan" data-testid={testId ?? "qr-scanner"}>
    <video ref={video} muted playsInline style={{ width: "100%", maxWidth: 320, background: "#000" }} />
    <label className="act-btn">{t("adm_qr_from_picture")}<input type="file" accept="image/*" data-testid="qr-picture" onChange={event => void fromPicture(event)} style={{ display: "none" }} /></label>
    <button type="button" onClick={onClose}>{t("close")}</button>
    {message && <p className="notice bad" role="status">{message}</p>}
  </div>;
}
