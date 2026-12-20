/**
 * Finding nodes on the network, for the Inverters, Batteries and Radar menus: what the network node has found on the local network that looks like an ARMOR node (its host name
 * starts with "armor-", which is what a node calls itself, or its maker is Espressif) and that is not yet one of the nodes this menu knows. From the list the node's own panel is
 * opened, and in the solar menus its name goes into the form of a new equipment.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { PasswordInput } from "./components/PasswordInput";
import { useContext, useEffect, useMemo, useState, type FormEvent } from "react";
import { adminProvisionNode, ApiError, firmwareProbe, sendNetworkOrder, type ProvisionResult } from "./api";
import { useCapabilities } from "./sessionContext";
import { KnownNodesContext } from "./knownNodes";
import "./actionButtons.css";
import type { Translate } from "./components/camera";
import type { NetworkOverview } from "./networkModel";
import { nodeKindOf } from "./nodeKind";
import { ProvisioningQr, ProvisionScanner } from "./ProvisioningQr";

export type NodeKind = "radar" | "solar" | "electrical" | "alarm";
export type NodeCandidate = {
  ip: string; mac?: string; hostname?: string; vendor?: string; online: boolean; /** The node id its host name says (a node is called "armor-" and its id), when it does. */ nodeId?: string;
  /** What its own panel says it is (its page title is "A.R.M.O.R. radar/solar/electrical"), when the network node has read it; undefined when it hasn't yet or the answer did not say. */
  kind?: NodeKind;
};

/** The kind of a node (see nodeKind.ts); a touch panel is not one of the kinds this search offers. */
function kindOf(device: { hostname?: string; ports?: readonly { banner?: string }[] }): NodeKind | undefined {
  const kind = nodeKindOf(device);
  return kind === "hmi" ? undefined : kind;
}

const HOST_PREFIX = "armor-";

/** The devices of the network that look like ARMOR nodes and are not among the ones already known (by id or by address). */
/** `wantKind`, when given, leaves out a candidate whose panel clearly says a DIFFERENT kind - one whose panel has not answered yet, or did not say, is kept (better to show a maybe than hide a real node). */
export function findNodeCandidates(network: NetworkOverview | null, knownIds: Iterable<string>, knownIps: Iterable<string> = [], wantKind?: NodeKind): NodeCandidate[] {
  const ids = new Set([...knownIds].map(id => id.toLowerCase())), ips = new Set(knownIps);
  const seen = new Set<string>(), found: NodeCandidate[] = [];
  for (const node of network?.nodes ?? []) {
    for (const device of node.devices) {
      const hostname = device.hostname?.toLowerCase().replace(/\.local\.?$/, "");
      const named = Boolean(hostname?.startsWith(HOST_PREFIX)), espressif = /espressif/i.test(device.vendor ?? "");
      if (!named && !espressif) continue;
      const nodeId = named && hostname ? hostname.slice(HOST_PREFIX.length) : undefined;
      if (ips.has(device.ip) || (nodeId && ids.has(nodeId)) || seen.has(device.ip)) continue;
      seen.add(device.ip);
      const kind = kindOf(device);
      if (wantKind && kind && kind !== wantKind) continue;
      if (wantKind && !kind && !device.online) continue;   // a device that is off and says nothing about its kind cannot be told from a node of another menu, and cannot be adopted now anyway
      found.push({ ip: device.ip, mac: device.mac, hostname: device.hostname, vendor: device.vendor, online: device.online, ...(nodeId ? { nodeId } : {}), ...(kind ? { kind } : {}) });
    }
  }
  return found.sort((a, b) => Number(b.online) - Number(a.online) || a.ip.localeCompare(b.ip, undefined, { numeric: true }));
}

/** Pictures of the buttons of the search: a radar sweep for "Search now" (it turns while searching), an arrow out of a box for "Open panel", a plus for "Adopt", a check for "Use". */
function FinderIcon({ kind }: { kind: "search" | "open" | "adopt" | "use" }) {
  const common = { width: 17, height: 17, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.1, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: false } as const;
  switch (kind) {
    case "search": return <svg {...common}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.6" /><path className="act-sweep" d="M12 12 18.4 5.6" /></svg>;
    case "open": return <svg {...common}><path d="M14 4h6v6" /><path d="M20 4 11 13" /><path d="M18 14v5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 19V8a1.5 1.5 0 0 1 1.5-1.5H10" /></svg>;
    case "adopt": return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></svg>;
    case "use": return <svg {...common}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
  }
}

/** The part of the list that adopts a node: its broker account and, with the login of its own panel, the broker written into it. An administrator's. */
function AdoptForm({ t, origin, candidate, close }: { t: Translate; origin: string; candidate: NodeCandidate; close: () => void }) {
  const guessedHost = (() => { try { return new URL(origin).hostname; } catch { return ""; } })();
  const [form, setForm] = useState({ node_id: candidate.nodeId ?? "", user: "admin", password: "", broker_host: guessedHost });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ProvisionResult | null>(null);
  const [pairing, setPairing] = useState<"" | "show" | "scan">("");
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      setResult(await adminProvisionNode(origin, { node_id: form.node_id.trim(), address: candidate.ip, ...(candidate.kind ? { kind: candidate.kind } : {}), broker_host: form.broker_host.trim(), ...(form.password ? { panel_user: form.user.trim(), panel_password: form.password } : {}) }));
      setForm(current => ({ ...current, password: "" }));
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : "generic";
      const text = t(`adm_err_${code}`);
      setError(text === `adm_err_${code}` ? t("adm_err_generic") : text);
    } finally { setBusy(false); }
  };
  return <form className="adm-form adopt-form" onSubmit={event => void submit(event)}>
    <p className="muted small">{t("adm_adopt_help")}</p>
    <label>{t("adm_adopt_id")}<input value={form.node_id} onChange={event => setForm({ ...form, node_id: event.target.value.toLowerCase() })} placeholder="nodo-radar-2" autoComplete="off" /></label>
    <div className="adm-foot pairing-code">
      <button type="button" onClick={() => setPairing(pairing === "show" ? "" : "show")}>{t("adm_qr_show")}</button>
      <button type="button" onClick={() => setPairing(pairing === "scan" ? "" : "scan")}>{t("adm_qr_scan")}</button>
    </div>
    {pairing === "show" && <ProvisioningQr t={t} nodeId={form.node_id.trim()} server={origin || window.location.origin} />}
    {pairing === "scan" && <ProvisionScanner t={t} onClose={() => setPairing("")} onRead={read => { setForm(current => ({ ...current, node_id: read.node_id })); setPairing(""); }} />}
    <label>{t("adm_adopt_broker")}<input value={form.broker_host} onChange={event => setForm({ ...form, broker_host: event.target.value })} autoComplete="off" /></label>
    <label>{t("adm_adopt_user")}<input value={form.user} onChange={event => setForm({ ...form, user: event.target.value })} autoComplete="off" /></label>
    <label>{t("adm_adopt_password")}<PasswordInput t={t} value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} autoComplete="new-password" /></label>
    <div className="adm-foot"><button type="button" onClick={close}>{t("close")}</button><button className="primary" type="submit" disabled={busy || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(form.node_id) || form.broker_host.trim() === ""}>{t("adm_adopt_go")}</button></div>
    {error && <p className="notice bad" role="status">{error}</p>}
    {result?.written && <p className="notice" role="status">{t("adm_adopt_written")}</p>}
    {result && !result.written && <div className="notice adm-secret" role="status"><strong>{t("adm_adopt_manual")}</strong>
      <p className="hint">{t(`adm_adopt_why_${result.why}`)}</p>
      <dl className="kv"><dt>URI</dt><dd className="mono">{result.broker.uri}</dd><dt>{t("adm_user")}</dt><dd className="mono">{result.broker.username}</dd><dt>{t("adm_password")}</dt><dd className="mono">{result.broker.password}</dd></dl>
      <p className="hint">{t("adm_password_once")}</p></div>}
  </form>;
}

export function NodeFinder({ t, origin, network, knownIds, knownIps, wantKind, onUse }: {
  t: Translate; origin: string; network: NetworkOverview | null; knownIds: Iterable<string>; knownIps?: Iterable<string>;
  /** Leaves out a candidate whose panel clearly says a different kind than this one. */
  wantKind?: NodeKind;
  /** Solar menus: put the node in the form of a new equipment. */
  onUse?: (nodeId: string) => void;
}) {
  const everywhere = useContext(KnownNodesContext);
  const listed = useMemo(() => findNodeCandidates(network, [...knownIds, ...everywhere.ids], [...(knownIps ?? []), ...everywhere.ips], wantKind), [network, knownIds, knownIps, everywhere, wantKind]);
  // A node whose panel title could not be read is asked for its kind (its own session answer says it), so a radar node never shows in the solar menu or the other way round.
  const [asked, setAsked] = useState<Record<string, string>>({});
  const toAsk = listed.filter(item => item.online && !item.kind && asked[item.ip] === undefined).map(item => item.ip).join(",");
  const mayAsk = useCapabilities().can("administer");
  useEffect(() => {
    if (!toAsk || !mayAsk) return;
    let cancelled = false;
    void firmwareProbe(origin, toAsk.split(",")).then(reply => { if (!cancelled) setAsked(current => ({ ...current, ...Object.fromEntries(reply.nodes.map(node => [node.address, node.kind ?? ""])) })); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [toAsk, origin, mayAsk]);
  const candidates = useMemo(() => listed.filter(item => !(wantKind && !item.kind && asked[item.ip] && asked[item.ip] !== wantKind)), [listed, asked, wantKind]);
  const [state, setState] = useState<"idle" | "searching" | "failed">("idle");
  const isAdmin = useCapabilities().can("administer");
  const [adopting, setAdopting] = useState("");
  const hasWatcher = Boolean(network?.nodes.some(node => !node.stale));
  const search = async () => {
    setState("searching");
    try { await sendNetworkOrder(origin, { type: "scan_now" }); window.setTimeout(() => setState("idle"), 15_000); } catch { setState("failed"); }
  };
  return <section className="node-finder" aria-label={t("nodeFinderTitle")}>
    <div className="node-finder-head">
      <h3>{t("nodeFinderTitle")}</h3>
      <button type="button" className={`act-btn solid ${state === "searching" ? "busy" : ""}`} onClick={() => void search()} disabled={!hasWatcher || state === "searching"}><FinderIcon kind="search" />{state === "searching" ? t("nodeFinderSearching") : t("nodeFinderScan")}</button>
    </div>
    <p className="muted small">{t("nodeFinderHelp")}</p>
    {!hasWatcher && <p className="muted small">{t("nodeFinderNoNetwork")}</p>}
    {state === "failed" && <p className="notice bad" role="status">{t("nodeFinderFailed")}</p>}
    {hasWatcher && candidates.length === 0 && <p className="muted small">{t("nodeFinderNone")}</p>}
    {candidates.length > 0 && <ul className="node-finder-list">
      {candidates.map(item => <li key={item.ip} className={item.online ? "" : "off"}>
        <span className="state-dot" />
        <div><strong>{item.nodeId ?? item.hostname ?? item.ip}</strong><small>{[item.ip, item.mac, item.vendor, item.online ? "" : t("nodeFinderOffline")].filter(Boolean).join(" · ")}</small></div>
        <a className="act-btn" href={`http://${item.ip}/`} target="_blank" rel="noopener noreferrer"><FinderIcon kind="open" />{t("openNodePanel")}</a>
        {onUse && <button type="button" className="act-btn go" onClick={() => onUse(item.nodeId ?? "")}><FinderIcon kind="use" />{t("nodeFinderUse")}</button>}
        {isAdmin && <button type="button" className="act-btn go" onClick={() => setAdopting(adopting === item.ip ? "" : item.ip)}><FinderIcon kind="adopt" />{t("adm_adopt")}</button>}
        {isAdmin && adopting === item.ip && <AdoptForm t={t} origin={origin} candidate={item} close={() => setAdopting("")} />}
      </li>)}
    </ul>}
  </section>;
}
