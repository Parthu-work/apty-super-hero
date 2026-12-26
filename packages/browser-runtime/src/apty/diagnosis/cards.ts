import type { AptyVersion } from "@apty/agent-core";
import { CARD_4X, card4x } from "./cards-4x.js";
import { CARD_5X, card5x } from "./cards-5x.js";
import type { RuleId } from "./types.js";

/** The card written for a rule's own subject, which wins over the one its pack cites; undefined when none is mapped. */
export const ownCard = (
  version: AptyVersion,
  ruleId: RuleId,
): string | undefined => (version === "4.x" ? CARD_4X : CARD_5X)[ruleId];

/** The rule's own card, or its version's workflow card. */
export const cardOf = (version: AptyVersion, ruleId: RuleId): string =>
  version === "4.x" ? card4x(ruleId) : card5x(ruleId);
