/**
 * The 5.x DOM config, interpreted into the `DesConfig` the engine port
 * (`apty-selector.ts`, `des-engine.ts`) runs.
 *
 * 5.x compiles the ignore rule tree to JavaScript source
 * (`tool-items-schema/src/helpers/rule-node-to-snippet.helpers.ts`) and
 * revives it in Sval; the partial selector rows go the same way
 * (`partial-selector-conditions.ts:58-94`). Here the same trees and rows
 * are interpreted, never turned into code, with every quirk of that source
 * kept, because the point is to predict what 5.x does:
 *
 * - a condition keyed `name` or `selection` tests the attribute's NAME;
 *   `className` means `class`, and a class rule sees the whole class
 *   string;
 * - Contains, Does not contain and Regex are regex literals with no flags
 *   in which only `/` is escaped, so `.` and `(` keep their regex meaning;
 * - `==` and `!=` compare loosely, and quoted operands go through a
 *   JavaScript string literal, so a backslash in one is an escape;
 * - a condition that compiles to nothing is dropped, even from inside an
 *   AND group, instead of counting as false;
 * - OR groups at any depth flatten into one ordered list of branches, but
 *   under an AND the alternatives of an OR are joined with `&&`;
 * - source that would not parse (an empty pattern, a raw newline) breaks
 *   the whole function: 5.x throws while reviving it.
 *
 * JavaScript source fields (`ignoreSelectorIdFunction`,
 * `ignoreSelectorClassFunction`, `screenTokenFunction`, a partial function
 * stored without its rows) cannot be interpreted and are reported.
 */
import {
  DEFAULT_DES_CONFIG,
  DEFAULT_IGNORE,
  DEFAULT_PRIORITY,
  type DesConfig,
  type IgnoreConfig,
  type PartialConfig,
} from "../health-attribute-classification.js";
import type {
  DomConfigSchema,
  PartialSelectorCondition,
  RuleConditionNode,
  RuleLiteral,
  RuleNode,
} from "./dom-config-schema.js";

type Subject = "name" | "value";

type Expr =
  | { op: "and"; parts: Expr[] }
  | { op: "or"; parts: Expr[] }
  | { op: "equals"; subject: Subject; operand: RuleLiteral; negate: boolean }
  | { op: "match"; subject: Subject; pattern: string; negate: boolean }
  | { op: "startsWith" | "endsWith"; subject: Subject; operand: string };

const LINE_TERMINATORS = new Set(["\n", "\r", " ", " "]);

const SIMPLE_ESCAPES: Record<string, string> = {
  n: "\n",
  t: "\t",
  r: "\r",
  b: "\b",
  f: "\f",
  v: "\v",
};

function hexEscape(text: string, from: number, digits: number) {
  const hex = text.slice(from, from + digits);
  return hex.length === digits && /^[0-9a-fA-F]+$/.test(hex)
    ? {
        char: String.fromCodePoint(Number.parseInt(hex, 16)),
        next: from + digits,
      }
    : null;
}

function unicodeEscape(text: string, from: number) {
  if (text[from] !== "{") return hexEscape(text, from, 4);
  const close = text.indexOf("}", from);
  const hex = close < 0 ? "" : text.slice(from + 1, close);
  if (!/^[0-9a-fA-F]+$/.test(hex)) return null;
  const code = Number.parseInt(hex, 16);
  return code > 0x10ffff
    ? null
    : { char: String.fromCodePoint(code), next: close + 1 };
}

/**
 * The string 5.x's `quote` (`rule-node-to-snippet.helpers.ts:11-12`)
 * denotes: `text` with `'` escaped, read back as a single-quoted sloppy-mode
 * literal. Null where that literal does not parse.
 */
function quotedStringValue(raw: string): string | null {
  const text = raw.replaceAll("'", "\\'");
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c === "\n" || c === "\r" || c === "'") return null;
    if (c !== "\\") {
      out += c;
      i++;
      continue;
    }
    const n = text[i + 1];
    if (n === undefined) return null;
    i += 2;
    if (LINE_TERMINATORS.has(n)) {
      if (n === "\r" && text[i] === "\n") i++;
    } else if (n in SIMPLE_ESCAPES) {
      out += SIMPLE_ESCAPES[n];
    } else if (n === "x" || n === "u") {
      const decoded =
        n === "x" ? hexEscape(text, i, 2) : unicodeEscape(text, i);
      if (!decoded) return null;
      out += decoded.char;
      i = decoded.next;
    } else if (n >= "0" && n <= "7") {
      // Legacy octal, read as acorn reads it: up to three digits, at most \377.
      let octal = /^[0-7]{1,3}/.exec(text.slice(i - 1))![0];
      if (Number.parseInt(octal, 8) > 255) octal = octal.slice(0, -1);
      out += String.fromCharCode(Number.parseInt(octal, 8));
      i += octal.length - 1;
    } else {
      out += n;
    }
  }
  return out;
}

/**
 * The pattern of 5.x's regex literal (`rule-node-to-snippet.helpers.ts:30`):
 * `/` escaped, nothing else. Null where `/<pattern>/` is not a regex literal
 * (empty, `/*`, a raw line break, an escape eating the closing slash) or the
 * pattern does not compile.
 */
function regexLiteralPattern(raw: string): string | null {
  const body = raw.replaceAll("/", "\\/");
  if (body === "" || body.startsWith("*")) return null;
  let inClass = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (LINE_TERMINATORS.has(c)) return null;
    if (c === "\\") {
      i++;
      if (i >= body.length || LINE_TERMINATORS.has(body[i]!)) return null;
    } else if (inClass) {
      if (c === "]") inClass = false;
    } else if (c === "[") {
      inClass = true;
    } else if (c === "/") {
      return null;
    }
  }
  if (inClass) return null;
  try {
    new RegExp(body);
    return body;
  } catch {
    return null;
  }
}

/** The first Ignore Selector condition whose code does not parse, as stored. */
export interface BrokenCondition {
  key: string;
  operator: string;
  value: string;
}

interface Builder {
  parses: boolean;
  broken?: BrokenCondition;
}

/** A literal as 5.x writes it into source: strings quoted, everything else through `String()`. */
function codeLiteral(value: unknown, builder: Builder): RuleLiteral {
  if (typeof value === "string") {
    const decoded = quotedStringValue(value);
    if (decoded === null) builder.parses = false;
    return decoded ?? value;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value === null) return null;
  builder.parses = false;
  return String(value);
}

function regexOperand(value: unknown, builder: Builder): string {
  const pattern = regexLiteralPattern(String(value));
  if (pattern === null) builder.parses = false;
  return pattern ?? "";
}

/** `operatorToJavaScript` (`rule-node-to-snippet.helpers.ts:23-57`); null where 5.x emits `false`. */
function operatorExpr(
  operator: string,
  subject: Subject,
  attribute: RuleLiteral | undefined,
  right: unknown,
  builder: Builder,
): Expr | null {
  const check = (test: Expr): Expr =>
    attribute === undefined
      ? test
      : {
          op: "and",
          parts: [
            {
              op: "equals",
              subject: "name",
              operand: attribute,
              negate: false,
            },
            test,
          ],
        };
  const equals = (operand: unknown, negate: boolean): Expr =>
    check({
      op: "equals",
      subject,
      operand: codeLiteral(operand, builder),
      negate,
    });
  const match = (negate: boolean): Expr =>
    check({
      op: "match",
      subject,
      pattern: regexOperand(right, builder),
      negate,
    });
  const affix = (op: "startsWith" | "endsWith"): Expr => {
    const literal = codeLiteral(right, builder);
    return check({ op, subject, operand: String(literal) });
  };
  switch (operator) {
    case "eq":
      return equals(right, false);
    case "neq":
      return equals(right, true);
    case "contains":
      return match(false);
    case "notContains":
      return match(true);
    case "regex":
      return match(false);
    case "startsWith":
      return affix("startsWith");
    case "endsWith":
      return affix("endsWith");
    case "in":
    case "notIn": {
      if (!Array.isArray(right) || right.length === 0) return null;
      const negate = operator === "notIn";
      return {
        op: negate ? "and" : "or",
        parts: right.map((item) => equals(item, negate)),
      };
    }
    default:
      return null;
  }
}

/** `generateConditionCode` + `convertConditionToConditionCodes` (`:62-119`). */
function conditionExprs(node: RuleConditionNode, builder: Builder): Expr[] {
  const { left, right } = node;
  if (left.source !== "attribute") return [];
  const isListOperator = node.operator === "in" || node.operator === "notIn";
  if (
    right?.kind !== "literal" ||
    right.value === null ||
    Array.isArray(right.value) !== isListOperator
  ) {
    return [];
  }
  const key: unknown = left.key;
  const isNameOnly = key === "selection" || key === "name";
  const attributeKey = isNameOnly
    ? undefined
    : key === "className"
      ? "class"
      : key;
  const rawRight: unknown = right.value;
  const value = rawRight instanceof Date ? rawRight.toISOString() : rawRight;
  const parsedBefore = builder.parses;
  const expr = attributeKey
    ? operatorExpr(
        node.operator,
        "value",
        codeLiteral(attributeKey, builder),
        value,
        builder,
      )
    : operatorExpr(node.operator, "name", undefined, value, builder);
  if (parsedBefore && !builder.parses) {
    builder.broken = {
      key: String(key),
      operator: node.operator,
      value: String(value).slice(0, 80),
    };
  }
  return expr ? [expr] : [];
}

/** `combineAndConditionCodes` (`:124-145`): an OR child's alternatives are joined with `&&` too. */
function combineAnd(children: Expr[][]): Expr[] {
  const parts = children.map((codes) =>
    codes.length === 1 ? codes[0]! : { op: "and" as const, parts: codes },
  );
  return parts.length === 1 ? [parts[0]!] : [{ op: "and", parts }];
}

/** `convertRuleNodeToConditionCodes` (`:151-179`): the branches of the if / else-if chain. */
function ruleExprs(node: RuleNode, builder: Builder): Expr[] {
  if (node.type === "condition") return conditionExprs(node, builder);
  const children = node.children
    .map((child) => ruleExprs(child, builder))
    .filter((codes) => codes.length > 0);
  if (children.length === 0) return [];
  if (node.operator === "AND") return combineAnd(children);
  const seen = new Set<string>();
  return children.flat().filter((expr) => {
    const key = JSON.stringify(expr);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function looseEquals(subject: string | undefined, operand: RuleLiteral) {
  if (subject === undefined) return operand === null;
  if (operand === null) return false;
  if (typeof operand === "string") return subject === operand;
  return Number(subject) === Number(operand);
}

/** `value.match(...)` on a missing value throws in 5.x too. */
function stringSubject(subject: string | undefined): string {
  if (subject === undefined) {
    throw new TypeError("Cannot read properties of undefined");
  }
  return subject;
}

function evaluate(
  expr: Expr,
  name: string,
  value: string | undefined,
  regexes: Map<string, RegExp>,
): boolean {
  if (expr.op === "and") {
    return expr.parts.every((part) => evaluate(part, name, value, regexes));
  }
  if (expr.op === "or") {
    return expr.parts.some((part) => evaluate(part, name, value, regexes));
  }
  const subject = expr.subject === "name" ? name : value;
  switch (expr.op) {
    case "equals":
      return looseEquals(subject, expr.operand) !== expr.negate;
    case "match":
      return (
        regexes.get(expr.pattern)!.test(stringSubject(subject)) !== expr.negate
      );
    case "startsWith":
      return stringSubject(subject).startsWith(expr.operand);
    case "endsWith":
      return stringSubject(subject).endsWith(expr.operand);
  }
}

function collectPatterns(expr: Expr, into: Map<string, RegExp>): void {
  if (expr.op === "and" || expr.op === "or") {
    for (const part of expr.parts) collectPatterns(part, into);
  } else if (expr.op === "match" && !into.has(expr.pattern)) {
    into.set(expr.pattern, new RegExp(expr.pattern));
  }
}

export type IgnoreRuleFn = (name: string, value?: string) => boolean;

export type CompiledIgnoreRules =
  /** No condition compiles to code: 5.x stores no function. */
  | { status: "none" }
  | { status: "compiled"; ignore: IgnoreRuleFn; branches: number }
  /** 5.x stores source that does not parse, and throws reviving it. */
  | { status: "does-not-parse"; broken?: BrokenCondition };

/** `convertRuleNodeToIgnoreFunctions` (`:218-246`), interpreted: the `ignoreSelectorAttributeFunction` it would produce. */
export function compileIgnoreRules(
  node: RuleNode | null | undefined,
): CompiledIgnoreRules {
  if (!node) return { status: "none" };
  const builder: Builder = { parses: true };
  const branches = ruleExprs(node, builder);
  if (branches.length === 0) return { status: "none" };
  if (!builder.parses) {
    return builder.broken
      ? { status: "does-not-parse", broken: builder.broken }
      : { status: "does-not-parse" };
  }
  const regexes = new Map<string, RegExp>();
  for (const branch of branches) collectPatterns(branch, regexes);
  return {
    status: "compiled",
    branches: branches.length,
    ignore: (name, value) =>
      branches.some((branch) => evaluate(branch, name, value, regexes)),
  };
}

/** `findInvalidPartialSelectorConditions` (`partial-selector-conditions.ts:24-40`). */
function isUsableRow(row: PartialSelectorCondition): boolean {
  const pattern = row.value[0] ?? "";
  if (!/^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(row.key) || pattern === "") {
    return false;
  }
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

/**
 * `compilePartialSelectorConditions` (`partial-selector-conditions.ts:58-94`),
 * interpreted: rows grouped by attribute in first-appearance order, each
 * attribute's regexes tried in order without flags, returning capture group 1
 * when it took part (an empty one counts), else the whole match, else `''`.
 */
export function compilePartialSelectorRows(
  rows: readonly PartialSelectorCondition[],
): PartialConfig {
  const byAttribute = new Map<string, RegExp[]>();
  for (const row of rows) {
    if (!isUsableRow(row)) continue;
    const regex = new RegExp(row.value[0]!);
    const existing = byAttribute.get(row.key);
    if (existing) existing.push(regex);
    else byAttribute.set(row.key, [regex]);
  }
  // No prototype, so an attribute named `constructor` finds no function, as in 5.x's array of pairs.
  const partials: PartialConfig = Object.create(null);
  for (const [attribute, regexes] of byAttribute) {
    partials[attribute] = (_name, value) => {
      for (const regex of regexes) {
        const match = String(value).match(regex);
        if (match) return typeof match[1] === "string" ? match[1] : match[0];
      }
      return "";
    };
  }
  return partials;
}

export type CompileIssueCode =
  | "ignore-rules-do-not-parse"
  | "uninterpretable-function"
  | "invalid-partial-row";

export interface CompileIssue {
  code: CompileIssueCode;
  field: keyof DomConfigSchema;
  /** For `ignore-rules-do-not-parse`: the condition that breaks the code. */
  condition?: BrokenCondition;
}

export interface CompiledDomConfig {
  desConfig: DesConfig;
  /** Frames are identified by tag alone (`element-identification.service.ts:131`). */
  frameSelectorTagOnly: boolean;
  issues: CompileIssue[];
}

function attributeIgnore(rules: IgnoreRuleFn): IgnoreConfig["attribute"] {
  return (name, value, defaultFn) =>
    (defaultFn ?? DEFAULT_IGNORE.attribute)(name, value) || rules(name, value);
}

/**
 * The selector options 5.x builds from one (already merged) DOM config:
 * `ApplicationPropertiesMapper` (`application.mapper.ts:14-34`),
 * `toSelectorCustomConfig` (`selector-config.ts:11-30`), then
 * `createSelectorOptions` and `initOptions` (`options.ts:113-167`).
 */
export function compileDomConfig(schema: DomConfigSchema): CompiledDomConfig {
  const issues: CompileIssue[] = [];
  const rules = compileIgnoreRules(schema.ignoreElementSelectionConditions);
  if (rules.status === "does-not-parse") {
    issues.push({
      code: "ignore-rules-do-not-parse",
      field: "ignoreElementSelectionConditions",
      ...(rules.broken ? { condition: rules.broken } : {}),
    });
  }
  for (const field of [
    "ignoreSelectorIdFunction",
    "ignoreSelectorClassFunction",
    "screenTokenFunction",
  ] as const) {
    if (schema[field] !== null) {
      issues.push({ code: "uninterpretable-function", field });
    }
  }

  let partialSelectors: PartialConfig | undefined;
  if (schema.partialSelectorsFunction !== null) {
    if (schema.partialSelectorsConditions.length === 0) {
      issues.push({
        code: "uninterpretable-function",
        field: "partialSelectorsFunction",
      });
    } else {
      if (!schema.partialSelectorsConditions.every(isUsableRow)) {
        issues.push({
          code: "invalid-partial-row",
          field: "partialSelectorsConditions",
        });
      }
      partialSelectors = compilePartialSelectorRows(
        schema.partialSelectorsConditions,
      );
    }
  }

  // A class token ignore is only needed for `ignoreSelectorClassFunction`, which cannot be interpreted; leaving `class` unset keeps every class token on 5.x's default.
  const ignore: IgnoreConfig =
    rules.status === "compiled"
      ? { attribute: attributeIgnore(rules.ignore) }
      : {};
  const configuredPriority = schema.attributePriority;
  return {
    desConfig: {
      ...DEFAULT_DES_CONFIG,
      priority: configuredPriority.length
        ? [...configuredPriority]
        : DEFAULT_PRIORITY,
      ignore,
      partialSelectors,
      partialSelectorAttributes: [...schema.partialSelectorAttributes],
      identityAttributes: [
        ...configuredPriority,
        ...schema.partialSelectorAttributes,
      ],
      scopeRootSelectors: [...schema.scopeRootSelectors],
      strictUniqueness: false,
    },
    frameSelectorTagOnly: schema.frameSelectorTagOnly,
    issues,
  };
}
