import { describe, expect, it } from "vitest";
import { securityCatalogues, SECURITY_PT } from "./securityText";

// the server delivers voice.disarm_pin_required on: the help must say so first, in the eight languages
describe("the help of the PIN to disarm by voice", () => {
  it("names the delivered value first", () => {
    const starts: Record<string, string> = { en: "On (as delivered)", es: "Activado (como viene)", de: "Ein (Auslieferung)", fr: "Activé (à la livraison)", it: "Attivata (come fornita)", ja: "オン（出荷時）", zh: "开启（出厂值）" };
    for (const [language, start] of Object.entries(starts)) {
      const words = (securityCatalogues as Record<string, Record<string, string>>)[language]!;
      expect(words.sec_opt_voicedisarm_help?.startsWith(start), language).toBe(true);
    }
    expect(SECURITY_PT.sec_opt_voicedisarm_help?.startsWith("Ligado (como vem)")).toBe(true);
  });
});
