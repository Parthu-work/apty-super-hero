/**
 * Parses a customer script the way the player wraps it (SE flow WP16,
 * SCR-02), with acorn 8.16.0, the parser the 5.x player's Sval uses. It
 * parses; it never runs anything.
 *
 * The wrappers, as the players build them:
 * - 5.x `SvalInterpreter` (apty-dap @3f3adba
 *   `libs/client/utilities/src/sval-interpreter.ts:9-11,26-45`):
 *   `exports.func = function () {…}` for sync scripts and
 *   `exports.func = async function (apty) {…}` for application, rule and
 *   click scripts, `ecmaVer: 'latest'`.
 * - 4.x `newFunction` (apty-assist @bbb4cbc
 *   `player3.0/src/shared/helpers/deserialize.helpers.ts:49-56`): Sval
 *   0.4.8 with default options, so ES2018 (`ecmaVer` 9), and
 *   `exports.func = function () {…}`; step scripts add `letzNavApi` and
 *   `'use strict'` (`letznav-api.helpers.ts:71-75`).
 * - 5.x `domConfig` functions (`SvalInterpreter.deserializeFunction`,
 *   `sval-interpreter.ts:55-67`): `exports.func = function () {return …}`.
 * - A page `Function(script)` (4.x segment-js in Extension mode, 4.x
 *   scripts in injected mode): the browser's own wrapper, latest syntax.
 */
import { parse as acornParse, type Node } from "acorn";

export type WrapperId =
  | "sync-5x"
  | "async-5x"
  | "sval-4x"
  | "step-4x"
  | "expression-5x"
  | "native-function"
  | "validator-5x"
  | "validator-4x";

export interface ScriptWrapper {
  id: WrapperId;
  prefix: string;
  suffix: string;
  ecmaVersion: 9 | "latest";
  /** The function the customer's code is the body of may use `await`. */
  async: boolean;
}

export const WRAPPERS: Record<WrapperId, ScriptWrapper> = {
  "sync-5x": {
    id: "sync-5x",
    prefix: "exports.func = function () {",
    suffix: "}",
    ecmaVersion: "latest",
    async: false,
  },
  "async-5x": {
    id: "async-5x",
    prefix: "exports.func = async function (apty) {",
    suffix: "}",
    ecmaVersion: "latest",
    async: true,
  },
  "sval-4x": {
    id: "sval-4x",
    prefix: "exports.func = function () {",
    suffix: "}",
    ecmaVersion: 9,
    async: false,
  },
  "step-4x": {
    id: "step-4x",
    prefix:
      "exports.func = function (letzNavApi) {return (function () {'use strict'; ",
    suffix: "}).call(this)}",
    ecmaVersion: 9,
    async: false,
  },
  "expression-5x": {
    id: "expression-5x",
    prefix: "exports.func = function () {return ",
    suffix: "}",
    ecmaVersion: "latest",
    async: false,
  },
  // 5.x custom validators: `SvalInterpreter.createSvalFunction('field', code)` (`use-validators-executor.controller.ts:110-118`).
  "validator-5x": {
    id: "validator-5x",
    prefix: "exports.func = function (field) {",
    suffix: "}",
    ecmaVersion: "latest",
    async: false,
  },
  // 4.x custom validators: `newFunction('field', 'context', code)` (`element-helpers.ts:273-276`, `deserialize.helpers.ts:45-52@bbb4cbc`).
  "validator-4x": {
    id: "validator-4x",
    prefix: "exports.func = function (field,context) {",
    suffix: "}",
    ecmaVersion: 9,
    async: false,
  },
  "native-function": {
    id: "native-function",
    prefix: "(function anonymous(\n) {\n",
    suffix: "\n})",
    ecmaVersion: "latest",
    async: false,
  },
};

export type ParseResult =
  | { ok: true; ast: Node; body: Node }
  | { ok: false; line: number; column: number; message: string };

/** Where an acorn position falls in the customer's own text (1-based line and column). */
function inCustomerText(
  wrapper: ScriptWrapper,
  line: number,
  column: number,
): { line: number; column: number } {
  const prefixLines = wrapper.prefix.split("\n");
  const extraLines = prefixLines.length - 1;
  const lastPrefix = prefixLines[prefixLines.length - 1]?.length ?? 0;
  const own = Math.max(1, line - extraLines);
  const ownColumn =
    own === 1 && line - extraLines === 1 ? column - lastPrefix : column;
  return { line: own, column: Math.max(0, ownColumn) + 1 };
}

/** The innermost function that holds the customer's code. */
function customerFunction(ast: Node, from: number, to: number): Node {
  let found: Node = ast;
  const visit = (node: Node) => {
    if (
      (node.type === "FunctionExpression" ||
        node.type === "FunctionDeclaration") &&
      node.start <= from &&
      node.end >= to &&
      node.start >= found.start
    ) {
      found = node;
    }
    for (const child of childrenOf(node)) visit(child);
  };
  visit(ast);
  return found;
}

/** A node's child nodes, in source order. */
export function childrenOf(node: Node): Node[] {
  const out: Node[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "loc") continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object" && "type" in item) out.push(item);
      }
    } else if (value && typeof value === "object" && "type" in value) {
      out.push(value as Node);
    }
  }
  return out;
}

/** Parses `source` inside the player's wrapper; a syntax error is mapped back to the customer's text. */
export function parseScript(
  source: string,
  wrapper: ScriptWrapper,
): ParseResult {
  const code = `${wrapper.prefix}${source}${wrapper.suffix}`;
  try {
    const ast = acornParse(code, {
      ecmaVersion: wrapper.ecmaVersion,
      sourceType: "script",
      locations: true,
    });
    return {
      ok: true,
      ast,
      body: customerFunction(
        ast,
        wrapper.prefix.length,
        wrapper.prefix.length + source.length,
      ),
    };
  } catch (error) {
    const loc = (error as { loc?: { line: number; column: number } }).loc;
    const message = String((error as Error).message ?? error).replace(
      /\s*\(\d+:\d+\)$/,
      "",
    );
    const at = loc
      ? inCustomerText(wrapper, loc.line, loc.column)
      : { line: 1, column: 1 };
    return { ok: false, ...at, message };
  }
}
