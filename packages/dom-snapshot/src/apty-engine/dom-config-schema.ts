/**
 * The 5.x `DOMConfigSchema` (apty-dap
 * `libs/shared/contracts/src/accounts/application-config/application-config.schema.ts:24-87`)
 * and the rule tree it stores (`libs/shared/rules-engine/src/rule/types.ts`),
 * as plain types. This repository cannot depend on apty-dap, so the shapes
 * are mirrored; stored JSON may still hold values these types rule out, and
 * the compiler treats them as 5.x does.
 */

export type RuleLiteral = string | number | boolean | null;

export interface RuleVariableOperand {
  kind: "var";
  source: string;
  key: string;
}

export interface RuleLiteralOperand {
  kind: "literal";
  value: RuleLiteral | RuleLiteral[];
}

export interface RuleConditionNode {
  type: "condition";
  operator: string;
  left: RuleVariableOperand;
  right: RuleLiteralOperand | RuleVariableOperand | null;
}

export interface RuleGroupNode {
  type: "group";
  operator: "AND" | "OR";
  children: RuleNode[];
}

export type RuleNode = RuleConditionNode | RuleGroupNode;

/** `partial-selector-conditions.ts:14-20`: one admin-authored row, 4.x's shape verbatim. */
export interface PartialSelectorCondition {
  type: "IF" | "OR_IF";
  category: "ATTRIBUTE";
  key: string;
  relation: "pattern";
  value: string[];
}

export interface DomConfigSchema {
  attributePriority: string[];
  enableShadowDOMSupport: boolean | null;
  ignoreDomChangeConditions: RuleNode | null;
  ignoreElementSelectionConditions: RuleNode | null;
  domDebounceTime: number | null;
  maxZIndex: number | null;
  partialSelectorsFunction: string | null;
  partialSelectorAttributes: string[];
  partialSelectorsConditions: PartialSelectorCondition[];
  scopeRootSelectors: string[];
  screenTokenFunction: string | null;
  ignoreSelectorIdFunction: string | null;
  ignoreSelectorClassFunction: string | null;
  frameSelectorTagOnly: boolean;
}

/** The schema's defaults (`application-config.schema.ts:24-87`) under the given fields. */
export function domConfigSchema(
  fields: Partial<DomConfigSchema> = {},
): DomConfigSchema {
  return {
    attributePriority: [],
    enableShadowDOMSupport: null,
    ignoreDomChangeConditions: null,
    ignoreElementSelectionConditions: null,
    domDebounceTime: null,
    maxZIndex: null,
    partialSelectorsFunction: null,
    partialSelectorAttributes: [],
    partialSelectorsConditions: [],
    scopeRootSelectors: [],
    screenTokenFunction: null,
    ignoreSelectorIdFunction: null,
    ignoreSelectorClassFunction: null,
    frameSelectorTagOnly: false,
    ...fields,
  };
}
