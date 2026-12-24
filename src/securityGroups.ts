/**
 * How the security options of the server are arranged on the Security screen: the topic each one belongs to, the ones kept in the hidden Advanced part, the quick profiles, the search,
 * the counts of a section and the traffic light of the whole page. Pure functions, so the screen only draws what they work out.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */

/** What the arrangement needs to know of an option: its key, its id (the words are `sec_opt_<id>`), its values from the safest to the least safe and whether the least safe one is only a calm choice. */
export type OptionLike = { key: string; id: string; values: ReadonlyArray<string | boolean>; calm?: boolean };
export type OptionValue = string | boolean;

/** Whether choosing `to` instead of `from` is a step toward the least safe value (the last of the list). */
export const isLowering = (values: ReadonlyArray<OptionValue>, from: OptionValue | undefined, to: OptionValue): boolean => values.indexOf(to) > values.indexOf(from ?? values[0]!);

/** The topics, in the order they are shown. `advanced` is last and starts closed. */
export const SECURITY_TOPICS = ["alarm", "access", "voice", "cameras", "nodes", "panels", "solar", "updates", "reports", "advanced"] as const;
export type SecurityTopic = (typeof SECURITY_TOPICS)[number];

const ids = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** The ids of the options of each topic. Every option is in exactly one. */
export const TOPIC_OPTIONS: Record<SecurityTopic, string[]> = {
  alarm: ids("pin modes modepin modesched modelower panelsync sirenfault panic panicgesture duresstrail vacation hash"),
  access: ids("netlogin country rotateid trusted lock enrolment publicaccess lanca localurl loopback"),
  voice: ids("voice voicedisarm mobilevoice wakeword voiceturn alspoken alsounds"),
  cameras: ids("rtsp camhosts captalarm vtimeline heatmap actevents aispatial ailearn presence"),
  nodes: ids("feed sign ordersig cmdsig ingeststrict nvs recording"),
  panels: ids("panelsolar panelvoice panelsilence panelbattery panelpreflight panelcamera panellive"),
  solar: ids("portsettings batteryservice batterywrite loadshed balance oldread"),
  updates: ids("fwdowngrade firmwarestore firmwarescreenpush firmwarebench panelfirmware appupdates cm5update updatebundle fwrollout backup"),
  reports: ids("dailysummary metrics heartbeat livenotices"),
  advanced: ids("remotegate console2fa alarmsignnode maskedagent fieldhttp aclrelays panelorigin proxyhttp wifidongle visionremote"),
};

/** The topic of an option id (undefined for an id nobody placed). */
export function topicOf(id: string): SecurityTopic | undefined {
  return SECURITY_TOPICS.find(topic => TOPIC_OPTIONS[topic].includes(id));
}

/** Whether an option is on: a switch that is true, or a choice that is not one of the ways of saying "off". */
export function isOn(option: OptionLike, value: OptionValue | undefined): boolean {
  if (value === undefined) return false;
  if (typeof value === "boolean") return value;
  return !["off", "never", "not_required"].includes(value);
}

/** Whether the value an option has now is its least safe one, and the page marks it as lowering the security (a calm option does not warn). */
export const isRelaxed = (option: OptionLike, value: OptionValue | undefined): boolean => !option.calm && option.values.length > 1 && value !== undefined && value === option.values[option.values.length - 1];

export type SectionCount = { total: number; on: number };
export function countSection(options: ReadonlyArray<OptionLike>, settings: Record<string, unknown>): SectionCount {
  return { total: options.length, on: options.filter(option => isOn(option, settings[option.key] as OptionValue | undefined)).length };
}

export type Level = "safe" | "changed" | "relaxed";
export type Summary = { level: Level; total: number; on: number; changed: number; relaxed: number };
/**
 * The traffic light: "relaxed" while an option lowers the security and was moved away from what the server ships, "changed" when some option differs from the defaults but none lowers the
 * security, "safe" otherwise. Without the defaults of the server nothing can be told apart from them, so only the lowering ones count.
 */
export function summarize(options: ReadonlyArray<OptionLike>, settings: Record<string, unknown>, defaults: Record<string, unknown> | undefined): Summary {
  let on = 0, changed = 0, relaxed = 0;
  for (const option of options) {
    const value = settings[option.key] as OptionValue | undefined;
    if (isOn(option, value)) on += 1;
    const differs = defaults !== undefined && defaults[option.key] !== undefined && defaults[option.key] !== value;
    if (differs) changed += 1;
    if (isRelaxed(option, value) && (defaults === undefined || differs)) relaxed += 1;
  }
  return { level: relaxed > 0 ? "relaxed" : changed > 0 ? "changed" : "safe", total: options.length, on, changed, relaxed };
}

const fold = (text: string): string => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** The words a person types are looked for, each one, in the text of the option (accents and capitals do not matter). An empty search matches everything. */
export function matchesSearch(query: string, ...haystack: string[]): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = fold(haystack.join(" "));
  return words.every(word => text.includes(word));
}

export type ProfileId = "safe" | "bench" | "maintenance";
export const PROFILES: ProfileId[] = ["safe", "bench", "maintenance"];
/** What the two working profiles turn on (the rest is left as it is). The safe one needs no list: it goes back to the defaults of the server. */
export const PROFILE_SETTINGS: Record<Exclude<ProfileId, "safe">, Record<string, OptionValue>> = {
  bench: { "admin.firmware_store": true, "admin.firmware_screen_push": true, "panel.firmware": true, "admin.firmware_unsigned_bench": true, "ingest.recording": true, "panel.proxy_http": true },
  maintenance: { "admin.update_bundle": true, "admin.cm5_update": true, "admin.app_updates": true, "admin.firmware_store": true, "admin.backup": true },
};

export type ProfileChange = { key: string; id: string; from: OptionValue; to: OptionValue; lowers: boolean };
/**
 * What a profile would change right now. Only options the server announced, that are not fixed by its environment and that really differ. Undefined when the profile cannot be worked out
 * (the safe one without the defaults of the server).
 */
export function profileChanges(profile: ProfileId, options: ReadonlyArray<OptionLike>, settings: Record<string, unknown>, defaults: Record<string, unknown> | undefined, locked: ReadonlyArray<string>): ProfileChange[] | undefined {
  if (profile === "safe" && defaults === undefined) return undefined;
  const changes: ProfileChange[] = [];
  for (const option of options) {
    const from = settings[option.key] as OptionValue | undefined;
    if (from === undefined || locked.includes(option.key)) continue;
    const to = profile === "safe" ? (defaults![option.key] as OptionValue | undefined) : PROFILE_SETTINGS[profile][option.key];
    if (to === undefined || to === from || !option.values.includes(to)) continue;
    changes.push({ key: option.key, id: option.id, from, to, lowers: isLowering(option.values, from, to) });
  }
  return changes;
}
