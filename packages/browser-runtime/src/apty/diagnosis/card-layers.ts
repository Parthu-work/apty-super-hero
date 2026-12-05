import type { KbLayer } from "@apty/agent-core";
import type { RuleId } from "./types.js";

type RuleFamily = RuleId extends `${infer Family}-${string}` ? Family : never;

/**
 * Which layer of its KB card a cause reads (KB-RAG K5): 1 the settings in
 * Studio and Admin, 2 the page and its elements (Console and Elements), 3
 * the network data. A rule takes its family's layer unless it is listed
 * below; a new family does not compile until it is given one.
 */
const FAMILY_LAYER: Record<RuleFamily, KbLayer> = {
  CNV: 1,
  WNV: 1,
  W4X: 1,
  C4X: 1,
  LOG: 3,
  SEL: 2,
  DOM: 2,
  DAP: 1,
  // What the player drops when it parses the published files: data, not a setting.
  SCH: 3,
  // The 4.x SE-flow groups (WP9): settings in 4.x Studio and Admin, except the
  // element and frame rows, which read the page.
  LD4: 1,
  FL4: 1,
  AT4: 1,
  FR4: 2,
  ST5: 1,
  LC5: 1,
  AT5: 1,
  // The rest of the 5.x workflow rows (WP8 items 2-5).
  LD5: 1,
  LI5: 1,
  UH5: 3,
  // Customer scripts (WP16): what the script in Studio says.
  SCR: 1,
  // A-10: which application matches the page, an Admin setting.
  CTX4: 1,
  CTX5: 1,
  // Phase 2 tool items: their settings in Studio; the element rows read the page.
  TP5: 1,
  LN5: 1,
  VD5: 1,
  TP4: 1,
  LN4: 1,
  VD4: 1,
  // Phase 3 announcements: settings in Studio; Later and the user's record are listed by rule.
  AN5: 1,
  CL5: 1,
  KC5: 1,
  WL5: 1,
  LO5: 1,
  AN4: 1,
  KC4: 1,
  ON4: 1,
  LO4: 1,
  AC4: 1,
  TH4: 1,
  TH5: 1,
};

const RULE_LAYER: Partial<Record<RuleId, KbLayer>> = {
  // rule.json lacks the segments' rules: data, not a setting.
  "CNV-08": 3,
  // app-urls.json is empty or failed its schema check.
  "WNV-01": 3,
  // No environment's URL pattern matches: the patterns are Admin settings.
  "LOG-01": 1,
  "LOG-03": 1,
  // A 4.x cause citing a file's mirror card reads that card's network data.
  "W4X-00": 3,
  "W4X-01": 3,
  "W4X-03": 3,
  "C4X-00": 3,
  "C4X-01": 3,
  "C4X-05": 3,
  "C4X-06": 3,
  // A CSP block is read in the page's Console.
  "LOG-04": 2,
  "TP5-T5-04": 2,
  "TP5-T5-05": 2,
  "LN5-L5-05": 2,
  "VD5-V5-03": 2,
  "VD5-V5-10": 2,
  "TP4-T4-02": 2,
  "TP4-T4-03": 2,
  "LN4-L4-02": 2,
  "VD4-V4-02": 2,
  "VD4-V4-03": 2,
  "AN5-A5-04": 2,
  "AN5-A5-05": 3,
  "AN5-A5-06": 3,
  "CL5-C5-05": 3,
  "WL5-K5-09": 3,
  "AN4-A4-05": 3,
  "AN4-A4-08": 2,
  "AN4-A4-10": 2,
  "KC4-K4-06": 3,
  "ON4-O4-06": 3,
};

export function cardLayerOf(ruleId: RuleId): KbLayer {
  return (
    RULE_LAYER[ruleId] ?? FAMILY_LAYER[ruleId.slice(0, 3) as RuleFamily] ?? 1
  );
}
