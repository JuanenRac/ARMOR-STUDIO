/**
 * Configuration > Node firmware > Firmware packages: the signed images the server keeps for the nodes, the solar screen and its radio chip (see ARMOR-SERVER src/firmware_store.ts).
 * An administrator adds a package (the .bin and its .sig2), moves a version to the archive or brings it back, and reads the folder of the machine; below, every node that was asked
 * for its version appears with what it runs, what the server holds for it and how the last update went. A node only says there is a newer version: nothing is installed from here.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiError, archiveStorePackage, readFirmwareStore, restoreStorePackage, scanStoreFolder, uploadStorePackage, type FirmwareProbe, type StoreEntry, type StoreScanResult, type StoreState } from "./api";
import { askConfirm } from "./askConfirm";
import { ScreenPushSection } from "./ScreenPushSection";

type Translate = (key: string) => string;
type Props = { t: Translate; origin: string; nodes: readonly FirmwareProbe[]; onChange?: (state: StoreState) => void };

const fill = (text: string, ...values: Array<string | number>) => text.replace(/\{(\d+)\}/g, (_match, index: string) => String(values[Number(index)] ?? ""));
const typeKey = (type: string) => `fs_type_${type.replace("-", "_")}`;

export function storeError(t: Translate, error: unknown): string {
  const code = error instanceof ApiError ? error.code : "generic";
  const words = t(`fs_err_${code}`);
  return words === `fs_err_${code}` ? `${t("fs_err_generic")} (${code})` : words;
}

/** Whether version `a` is older than `b` (numbers separated by dots or dashes; a missing number counts as 0). */
export function versionOlder(a: string, b: string): boolean {
  const parts = (text: string): number[] => (/^v?(\d+(?:[.-]\d+)*)/.exec(text.trim())?.[1] ?? "").split(/[.-]/).filter(Boolean).map(Number);
  const left = parts(a), right = parts(b);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const x = left[index] ?? 0, y = right[index] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

/** The newest version held for a type and board, or undefined. */
export function newestHeld(held: readonly StoreEntry[], type: string, board: string | undefined): StoreEntry | undefined {
  return held.filter(entry => entry.type === type && (!board || entry.board === board)).sort((a, b) => (versionOlder(a.version, b.version) ? 1 : versionOlder(b.version, a.version) ? -1 : 0))[0];
}

export function FirmwareStorePanel({ t, origin, nodes, onChange }: Props) {
  const [state, setState] = useState<StoreState | null | undefined>(undefined);   // undefined: reading; null: could not be read
  const [file, setFile] = useState<File | null>(null);
  const [signature, setSignature] = useState<File | null>(null);
  const [busy, setBusy] = useState<"" | "upload" | "scan">("");
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [scanned, setScanned] = useState<StoreScanResult[] | null>(null);

  const load = useCallback(async () => {
    try { const answer = await readFirmwareStore(origin); setState(typeof answer?.enabled === "boolean" ? answer : null); if (answer?.enabled) onChange?.(answer); }
    catch { setState(null); }
  }, [origin, onChange]);
  useEffect(() => { void load(); }, [load]);

  const upload = async () => {
    if (!file) return;
    setBusy("upload"); setMessage(null);
    try {
      const result = await uploadStorePackage(origin, file, signature);
      setMessage({ bad: false, text: `${t(result.added ? "fs_uploaded" : "fs_already")} ${t(typeKey(result.entry.type))} ${result.entry.board} ${result.entry.version}${result.archived.length ? ` · ${t("fs_archived_now")} ${result.archived.join(", ")}` : ""}` });
    } catch (error) { setMessage({ bad: true, text: storeError(t, error) }); }
    setBusy("");
    await load();
  };
  const move = async (entry: StoreEntry, action: "archive" | "restore") => {
    if (action === "archive" && !(await askConfirm(`${t("fs_confirm_archive")} ${entry.id}`, t))) return;
    setMessage(null);
    try {
      const result = await (action === "archive" ? archiveStorePackage : restoreStorePackage)(origin, entry.id);
      if (result.archived.length) setMessage({ bad: false, text: `${t("fs_archived_now")} ${result.archived.join(", ")}` });
    } catch (error) { setMessage({ bad: true, text: storeError(t, error) }); }
    await load();
  };
  const scan = async () => {
    setBusy("scan"); setMessage(null); setScanned(null);
    try { setScanned((await scanStoreFolder(origin)).results); } catch (error) { setMessage({ bad: true, text: storeError(t, error) }); }
    setBusy("");
    await load();
  };

  if (state === undefined) return null;
  const held = state?.held ?? [], archived = state?.archived ?? [], attempts = state?.attempts ?? {};
  const row = (entry: StoreEntry, action: "archive" | "restore") => <tr key={entry.id}>
    <td><strong>{t(typeKey(entry.type))}</strong></td>
    <td>{entry.board}</td>
    <td className="mt-version">{entry.version}<small>SHA-256 {entry.sha256.slice(0, 16)}…</small></td>
    <td>{(entry.size / 1048576).toFixed(2)} MB</td>
    <td>{t("fs_signed")}</td>
    <td>{entry.uploaded_at.slice(0, 10)}</td>
    <td className="mt-actions"><button type="button" onClick={() => void move(entry, action)}>{t(action === "archive" ? "fs_archive" : "fs_restore")}</button></td>
  </tr>;
  const head = <thead><tr><th>{t("fs_col_type")}</th><th>{t("fs_col_board")}</th><th>{t("fs_col_version")}</th><th>{t("fs_col_size")}</th><th>{t("fs_col_signed")}</th><th>{t("fs_col_date")}</th><th /></tr></thead>;

  return <article className="stack-card" data-testid="firmware-store-card">
    <h3>{t("fs_title")}</h3>
    <p className="muted">{t("fs_help")}</p>
    {state === null ? <p className="notice" role="alert">{t("fs_unreadable")}</p> : !state.enabled ? <p className="notice bad" role="status" data-testid="firmware-store-off">{t("fs_off")}</p> : <>
      <p className="muted small">{fill(t("fs_keep"), state.keep ?? 3)}</p>
      {held.length === 0 ? <p className="muted">{t("fs_none")}</p> : <table className="mt-table" data-testid="firmware-store-held">{head}<tbody>{held.map(entry => row(entry, "archive"))}</tbody></table>}

      <label className="pin-field">{t("fs_file")}<input type="file" accept=".bin,application/octet-stream" data-testid="firmware-store-file" disabled={busy !== ""} onChange={event => { setFile(event.target.files?.[0] ?? null); setMessage(null); }} /></label>
      <label className="pin-field">{t("fs_signature")}<input type="file" accept=".sig2" data-testid="firmware-store-signature" disabled={busy !== ""} onChange={event => setSignature(event.target.files?.[0] ?? null)} /></label>
      <p className="muted small">{t("fs_name_hint")}</p>
      <div className="mt-buttons">
        <button type="button" disabled={!file || busy !== ""} onClick={() => void upload()}>{t(busy === "upload" ? "fs_sending" : "fs_upload")}</button>
        <button type="button" disabled={busy !== ""} onClick={() => void scan()}>{t(busy === "scan" ? "fs_scanning" : "fs_scan")}</button>
      </div>
      <p className="muted small">{t("fs_scan_help")}</p>
      {scanned && (scanned.length === 0 ? <p className="muted" data-testid="firmware-store-scan">{t("fs_scan_none")}</p> : <ul data-testid="firmware-store-scan">{scanned.map(item => <li key={item.file}>{item.file}: {t(`fs_res_${item.result}`)}{item.error ? ` (${t(`fs_err_${item.error}`) === `fs_err_${item.error}` ? item.error : t(`fs_err_${item.error}`)})` : ""}</li>)}</ul>)}
      {message && <p className={message.bad ? "notice bad" : "notice"} role={message.bad ? "alert" : "status"}>{message.text}</p>}

      <h4>{t("fs_archived_title")}</h4>
      {archived.length === 0 ? <p className="muted">{t("fs_archived_none")}</p> : <table className="mt-table" data-testid="firmware-store-archived">{head}<tbody>{archived.map(entry => row(entry, "restore"))}</tbody></table>}

      <h4>{t("fs_nodes_title")}</h4>
      <p className="muted small">{t("fs_nodes_help")}</p>
      {nodes.some(node => node.reachable && node.node_id) && <table className="mt-table" data-testid="firmware-store-nodes">
        <thead><tr><th>{t("fs_node_col_node")}</th><th>{t("fs_node_col_now")}</th><th>{t("fs_node_col_available")}</th><th>{t("fs_node_col_last")}</th></tr></thead>
        <tbody>{nodes.filter(node => node.reachable && node.node_id).map(node => {
          const type = node.kind ?? "", newest = type ? newestHeld(held, type, node.board) : undefined;
          const older = newest && node.version ? versionOlder(node.version, newest.version) : false;
          const last = attempts[node.node_id ?? ""];
          return <tr key={node.address}>
            <td><strong>{node.node_id}</strong><small>{[node.address, node.board].filter(Boolean).join(" · ")}</small></td>
            <td className="mt-version">{node.version ?? "?"}</td>
            <td>{!newest ? t("fs_nothing_held") : older ? newest.version : t("fs_up_to_date")}</td>
            <td>{last ? `${last.ok ? fill(t("fs_attempt_ok"), last.version_after ?? last.to_version ?? "?") : fill(t("fs_attempt_failed"), last.error ?? "?")} · ${last.at.slice(0, 10)}` : t("fs_attempt_none")}</td>
          </tr>;
        })}</tbody>
      </table>}
    </>}
    <ScreenPushSection t={t} origin={origin} held={held} />
    <div className="mt-buttons"><button type="button" onClick={() => void load()}>{t("fs_refresh")}</button></div>
  </article>;
}
