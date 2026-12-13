/**
 * 5.x `mergeDomConfig` (apty-dap
 * `libs/shared/contracts/src/accounts/application-config/dom-config.merge.ts:33-76`
 * at 1461e102): the application type's preset under the tenant's own
 * config. Per key: rule trees OR together (identical trees collapse), the
 * first non-empty list wins for priority, partial attributes and scope,
 * the partial rows follow the layer that supplied the function,
 * `frameSelectorTagOnly` ORs, and nullable scalars take `??`.
 */
import type { DomConfigSchema, RuleNode } from "./dom-config-schema.js";

/** lodash `isEqual` over stored JSON: same keys and values, key order aside. */
function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) {
    return Number.isNaN(a) && Number.isNaN(b);
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  return (
    aKeys.length === bKeys.length &&
    aKeys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        jsonEqual(
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key],
        ),
    )
  );
}

function combineRules(
  hard: RuleNode | null,
  custom: RuleNode | null,
): RuleNode | null {
  if (!hard || !custom || jsonEqual(hard, custom)) {
    return custom ?? hard;
  }
  return { type: "group", operator: "OR", children: [hard, custom] };
}

export function mergeDomConfig(
  hard: DomConfigSchema,
  custom: DomConfigSchema,
): DomConfigSchema {
  return {
    attributePriority: custom.attributePriority.length
      ? custom.attributePriority
      : hard.attributePriority,
    enableShadowDOMSupport:
      custom.enableShadowDOMSupport ?? hard.enableShadowDOMSupport,
    ignoreDomChangeConditions: combineRules(
      hard.ignoreDomChangeConditions,
      custom.ignoreDomChangeConditions,
    ),
    ignoreElementSelectionConditions: combineRules(
      hard.ignoreElementSelectionConditions,
      custom.ignoreElementSelectionConditions,
    ),
    domDebounceTime: custom.domDebounceTime ?? hard.domDebounceTime,
    maxZIndex: custom.maxZIndex ?? hard.maxZIndex,
    partialSelectorsFunction:
      custom.partialSelectorsFunction ?? hard.partialSelectorsFunction,
    partialSelectorAttributes: custom.partialSelectorAttributes.length
      ? custom.partialSelectorAttributes
      : hard.partialSelectorAttributes,
    partialSelectorsConditions: custom.partialSelectorsFunction
      ? custom.partialSelectorsConditions
      : hard.partialSelectorsConditions,
    scopeRootSelectors: custom.scopeRootSelectors.length
      ? custom.scopeRootSelectors
      : hard.scopeRootSelectors,
    screenTokenFunction: custom.screenTokenFunction ?? hard.screenTokenFunction,
    ignoreSelectorIdFunction:
      custom.ignoreSelectorIdFunction ?? hard.ignoreSelectorIdFunction,
    ignoreSelectorClassFunction:
      custom.ignoreSelectorClassFunction ?? hard.ignoreSelectorClassFunction,
    frameSelectorTagOnly:
      custom.frameSelectorTagOnly || hard.frameSelectorTagOnly,
  };
}
