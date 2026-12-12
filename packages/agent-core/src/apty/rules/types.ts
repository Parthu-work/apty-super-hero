/**
 * The 5.x rule grammar (apty-dap `libs/shared/rules-engine/src/rule/types.ts:67-218@3f3adba`),
 * written in the Agent. A rule is a group (AND / OR, no NOT) of conditions
 * `left (var) · operator · right`.
 */

export type VariableSource =
  | "device"
  | "os"
  | "browser"
  | "window"
  | "page"
  | "element"
  | "country"
  | "dateTime"
  | "localStorage"
  | "sessionStorage"
  | "cookie"
  | "userActivity"
  | "customScript"
  | "attribute"
  | "augmentation"
  | "screen";

export type ComparisonOperator =
  | "eq"
  | "neq"
  | "contains"
  | "notContains"
  | "startsWith"
  | "endsWith"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "in"
  | "notIn"
  | "regex";

export type PredicateOperator =
  | "isValidEmail"
  | "isNumber"
  | "isNotNumber"
  | "isEmpty"
  | "isNotEmpty";

export interface VariableOperand {
  kind: "var";
  source: VariableSource;
  key: string;
}

export interface LiteralOperand {
  kind: "literal";
  value: unknown;
}

export type Operand = VariableOperand | LiteralOperand;

export interface ConditionNode {
  type: "condition";
  operator: ComparisonOperator | PredicateOperator;
  left: VariableOperand;
  right?: Operand | null;
}

export interface RuleGroupNode {
  type: "group";
  operator: "AND" | "OR";
  children: RuleNode[];
}

export type RuleNode = ConditionNode | RuleGroupNode;

/** A rule's value as the Agent can decide it: `unknown` when an input it needs could not be read. */
export type Tri = true | false | "unknown";

/** A value the Agent read, or why it could not. */
export type Resolved =
  | {
      known: true;
      value: unknown;
      /** How a value was found without the page, for the row (A-3). */
      note?: string;
    }
  | { known: false; why: string };
