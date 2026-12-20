/**
 * Configuration > Security > the options of the server, arranged: a traffic light for the whole page, quick profiles that show what they would change before anything is saved, a search box
 * and one folding section per topic (with how many options it holds and how many are on). Each option has a short phrase, a help that opens with an "i" and a mark when its value lowers the security.
 * The values still go through the same change function as before (PUT /api/v1/security/settings, which asks for the second factor when the server wants it).
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useState, type ReactNode } from "react";
import { isRelaxed, matchesSearch, PROFILES, profileChanges, countSection, SECURITY_TOPICS, summarize, TOPIC_OPTIONS, type OptionLike, type OptionValue, type ProfileChange, type ProfileId, type SecurityTopic } from "./securityGroups";
import type { SecurityOptionsState } from "./api/security";

type Translate = (key: string) => string;
export type BrowserOption = OptionLike & { fixedBy?: string };
type Props = {
  t: Translate;
  options: ReadonlyArray<BrowserOption>;
  state: SecurityOptionsState;
  busy: boolean;
  valueName: (id: string, value: OptionValue) => string;
  onChange: (option: BrowserOption, value: OptionValue) => void;
  onProfile: (profile: ProfileId, changes: ProfileChange[]) => Promise<boolean>;
  extras: Partial<Record<SecurityTopic, ReactNode>>;
};

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

export function SecurityOptionsBrowser({ t, options, state, busy, valueName, onChange, onProfile, extras }: Props) {
  const [query, setQuery] = useState("");
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [info, setInfo] = useState<Record<string, boolean>>({});
  const [profile, setProfile] = useState<ProfileId | null>(null);
  const settings = state.settings as Record<string, unknown>;
  const defaults = typeof state.defaults === "object" && state.defaults !== null ? state.defaults as Record<string, unknown> : undefined;
  const summary = summarize(options, settings, defaults);
  const searching = query.trim() !== "";
  const label = (option: BrowserOption) => t(`sec_opt_${option.id}`);
  const matching = (option: BrowserOption) => matchesSearch(query, label(option), t(`sec_opt_${option.id}_help`));
  const ofTopic = (topic: SecurityTopic) => TOPIC_OPTIONS[topic].map(id => options.find(option => option.id === id)).filter((option): option is BrowserOption => option !== undefined);
  const found = options.filter(matching).length;
  const preview = profile === null ? null : profileChanges(profile, options, settings, defaults, state.locked);
  const profileName = profile === null ? "" : t(`sec_org_profile_${profile}`);

  const apply = async () => {
    if (profile === null || !preview || preview.length === 0) return;
    if (await onProfile(profile, preview)) setProfile(null);
  };

  return <div className="sec-browser" data-testid="security-browser">
    <div className={`sec-summary sec-level-${summary.level}`} role="status" data-testid="security-summary" data-level={summary.level}>
      <span className="sec-light" aria-hidden="true" />
      <div>
        <strong data-testid="security-summary-level">{t(`sec_org_level_${summary.level}`)}</strong>
        <p className="muted">{summary.level === "safe" ? t("sec_org_level_safe_help") : fill(t(`sec_org_level_${summary.level}_help`), { changed: summary.changed, relaxed: summary.relaxed })}</p>
        <p className="muted" data-testid="security-summary-counts">{fill(t("sec_org_summary_counts"), { total: summary.total, on: summary.on })}</p>
      </div>
    </div>

    <section className="sec-profiles" aria-labelledby="sec-profiles-title" data-testid="security-profiles">
      <h4 id="sec-profiles-title">{t("sec_org_profiles_title")}</h4>
      <p className="muted">{t("sec_org_profiles_help")}</p>
      <div className="sec-profile-buttons">
        {PROFILES.map(id => <button key={id} type="button" aria-pressed={profile === id} disabled={busy} className={profile === id ? "primary" : ""} data-testid={`security-profile-${id}`} onClick={() => setProfile(profile === id ? null : id)}>{t(`sec_org_profile_${id}`)}</button>)}
      </div>
      {profile !== null && <p className="muted" data-testid="security-profile-help">{t(`sec_org_profile_${profile}_help`)}</p>}
      {profile !== null && <div className="sec-preview" role="group" aria-label={fill(t("sec_org_preview_title"), { profile: profileName })} data-testid="security-profile-preview">
        <h5>{fill(t("sec_org_preview_title"), { profile: profileName })}</h5>
        {preview === undefined && <p className="muted">{t("sec_org_preview_unavailable")}</p>}
        {preview && preview.length === 0 && <p className="muted">{t("sec_org_preview_none")}</p>}
        {preview && preview.length > 0 && <ul className="plain-list">{preview.map(change => <li key={change.key} data-testid={`security-preview-${change.id}`}>
          <b>{t(`sec_opt_${change.id}`)}</b>: {valueName(change.id, change.from)} → {valueName(change.id, change.to)}{change.lowers && <> <span className="sec-badge-low">{t("sec_org_lowers")}</span></>}
        </li>)}</ul>}
        <div className="sec-preview-buttons">
          <button type="button" className="primary" disabled={busy || !preview || preview.length === 0} data-testid="security-profile-apply" onClick={() => void apply()}>{t("sec_org_apply")}</button>
          <button type="button" data-testid="security-profile-cancel" onClick={() => setProfile(null)}>{t("sec_org_cancel")}</button>
        </div>
      </div>}
    </section>

    <div className="sec-search" role="search">
      <label>{t("sec_org_search_label")}
        <input type="search" value={query} placeholder={t("sec_org_search_placeholder")} data-testid="security-search" onChange={event => setQuery(event.target.value)} />
      </label>
      {searching && <p className="muted" role="status" data-testid="security-search-count">{found === 0 ? fill(t("sec_org_search_none"), { query: query.trim() }) : fill(t("sec_org_search_found"), { n: found })}</p>}
    </div>

    {SECURITY_TOPICS.map(topic => {
      const all = ofTopic(topic);
      const shown = all.filter(matching);
      const extra = extras[topic];
      if (all.length === 0 && !extra) return null;
      if (searching && shown.length === 0) return null;
      const count = countSection(all, settings);
      const lowered = all.filter(option => isRelaxed(option, settings[option.key] as OptionValue | undefined)).length;
      const open = searching ? true : folded[topic] ?? (topic !== "advanced" && lowered > 0);
      const bodyId = `sec-topic-${topic}`;
      return <section key={topic} className={`sec-topic${open ? " is-open" : ""}`} data-testid={`security-topic-${topic}`}>
        <h4 className="sec-topic-title">
          <button type="button" aria-expanded={open} aria-controls={bodyId} data-testid={`security-topic-${topic}-toggle`} onClick={() => setFolded({ ...folded, [topic]: !open })}>
            <span className="sec-topic-name">{t(`sec_org_topic_${topic}`)}</span>
            <span className="sec-topic-count muted" data-testid={`security-topic-${topic}-count`}>{fill(t("sec_org_count"), { total: count.total, on: count.on })}</span>
            {lowered > 0 && <span className="sec-badge-low" data-testid={`security-topic-${topic}-lowered`}>{fill(t("sec_org_section_lowers"), { n: lowered })}</span>}
          </button>
        </h4>
        <div id={bodyId} className="sec-topic-body" hidden={!open}>
          {topic === "advanced" && <p className="muted">{t("sec_org_advanced_note")}</p>}
          <div className="sec-options-grid">
            {shown.map(option => {
              const current = state.settings[option.key as keyof typeof state.settings] as OptionValue | undefined;
              const fixed = state.locked.includes(option.key);
              const relaxed = isRelaxed(option, current);
              const helpId = `sec-opt-help-${option.id}`;
              return <fieldset key={option.key} className={`sec-option${relaxed ? " sec-lowered" : ""}`} data-testid={`security-option-${option.id}`} disabled={busy || fixed}>
                <legend>{label(option)}
                  <button type="button" className="sec-info" aria-expanded={info[option.id] === true} aria-controls={helpId} aria-label={`${t("sec_org_info")}: ${label(option)}`} title={t("sec_org_info")} data-testid={`security-option-${option.id}-info`}
                    onClick={() => setInfo({ ...info, [option.id]: !(info[option.id] === true) })}>i</button>
                </legend>
                {relaxed && <p className="sec-badge-low" data-testid={`security-option-${option.id}-lowers`}>{t("sec_org_lowers")}</p>}
                <p className="muted" id={helpId} hidden={info[option.id] !== true}>{t(`sec_opt_${option.id}_help`)}</p>
                <select aria-describedby={helpId} aria-label={label(option)} value={String(current)} onChange={event => { const picked = option.values.find(value => String(value) === event.target.value); if (picked !== undefined) onChange(option, picked); }}>
                  {option.values.map(value => <option key={String(value)} value={String(value)}>{valueName(option.id, value)}</option>)}
                </select>
                {relaxed && <p className="notice bad" role="alert" data-testid={`security-option-${option.id}-warning`}>{t(`sec_opt_${option.id}_warn`)}</p>}
                {fixed && <p className="muted">{t("sec_opt_fixed").replace("ARMOR_DISARM_PIN", option.fixedBy ?? "ARMOR_DISARM_PIN")}</p>}
              </fieldset>;
            })}
          </div>
          {!searching && extra}
        </div>
      </section>;
    })}
    {searching && found === 0 && <p className="notice" data-testid="security-search-empty">{fill(t("sec_org_search_none"), { query: query.trim() })}</p>}
  </div>;
}
