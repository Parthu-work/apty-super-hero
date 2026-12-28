/**
 * The golden set. Each case is one support question with a known answer:
 *
 *   id        unique, kebab-case, starts with 4x- or 5x-
 *   version   "4.x" or "5.x"
 *   family    the problem family, for the table
 *   wordings  two or more ways an SE would ask it, in our own words
 *   world     what is changed in the synthetic tenant (tooling/golden/worlds.mjs)
 *   expect    { route, ruleId, status }, plus:
 *               also       other rules that may be stated with it
 *               mentions   words the answer or its fix must hold
 *               variant    the cause's variant
 *               handoffId  in place of ruleId, for a hand-off
 *             or { route } alone: nothing may be stated as the issue
 *   pageIds   Knowledge Base page ids, never their text
 *   trap      why this case once went wrong or could; run in every preflight
 *   needs     the change it waits for; reported as "not yet run"
 */
import { CASES_4X } from "./cases-4x.mjs";
import { CASES_5X } from "./cases-5x.mjs";
import { CASES_HANDOFFS, CASES_HOW_TO } from "./cases-handoffs.mjs";
import { CASES_LAYERS } from "./cases-layers.mjs";
import { CASES_LOOK } from "./cases-look.mjs";
import { CASES_MIGRATION } from "./cases-migration.mjs";
import { CASES_RELEASES } from "./cases-releases.mjs";
import { CASES_STEP_BUTTONS } from "./cases-step-buttons.mjs";

export const CASES = [
  ...CASES_4X,
  ...CASES_5X,
  ...CASES_MIGRATION,
  ...CASES_RELEASES,
  ...CASES_LAYERS,
  ...CASES_STEP_BUTTONS,
  ...CASES_LOOK,
  ...CASES_HANDOFFS,
  ...CASES_HOW_TO,
];
