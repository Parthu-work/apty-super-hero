export { compare } from "./compare.js";
export {
  type ConditionTrace,
  evaluatePass,
  isRuleNode,
  keysOf,
  type PassResult,
  type PlayerDefect,
  type PlayerDefects,
  type RegexLookup,
  type RuleToEvaluate,
  regexPairsOf,
} from "./evaluate.js";
export { evaluatePredicate } from "./predicate.js";
export { getByPath, type RuleInputs } from "./resolver.js";
export {
  type Condition4x,
  condition4x,
  segmentActive4x,
} from "./segments4x.js";
export {
  type Audience5x,
  audience5x,
  type SegmentDecision,
} from "./segments5x.js";
export type { Resolved, RuleNode, Tri, VariableSource } from "./types.js";
export { countryOfTimezone, type Platform, platformOf } from "./ua.js";
