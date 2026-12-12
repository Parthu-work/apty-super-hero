/**
 * A custom script whose result can be read without running it (A-3): the
 * customer's function body is a single `return <literal>` (`true`, `false`,
 * a number, a string, `null`) or `return !<literal>` (`!0`, `!1`). The
 * players read `!!result`: 5.x `mapCustomScriptResult`
 * (apty-dap @3f3adba `libs/client/rules-evaluation/src/context/rule-evaluation-context.service.ts:68-70`),
 * 4.x `getCustomScriptsContext` (apty-assist @bbb4cbc
 * `player3.0/src/services/rule-engine.service.ts:233-245`). Anything else
 * stays undecided: the Agent runs no customer code (O-4).
 */
import type { Node } from "acorn";
import { parseScript, WRAPPERS, type WrapperId } from "./parse.js";

interface LiteralNode extends Node {
  type: "Literal";
  value: unknown;
  regex?: unknown;
  bigint?: string;
}

const isLiteral = (node: Node | null | undefined): node is LiteralNode =>
  node?.type === "Literal" &&
  !(node as LiteralNode).regex &&
  (node as LiteralNode).bigint === undefined;

/** The literal a constant script returns, or undefined when it must run to tell. */
function returnedValue(argument: Node | null | undefined): unknown {
  if (isLiteral(argument)) return { value: argument.value };
  if (
    argument?.type === "UnaryExpression" &&
    (argument as Node & { operator: string }).operator === "!"
  ) {
    const inner = (argument as Node & { argument: Node }).argument;
    if (isLiteral(inner)) return { value: !inner.value };
  }
  return undefined;
}

/** `!!result` of a script that is one `return <literal>`, or undefined. */
export function constantScriptResult(
  source: string,
  wrapper: WrapperId,
): boolean | undefined {
  const wrapped = WRAPPERS[wrapper];
  const parsed = parseScript(source, wrapped);
  if (!parsed.ok) return undefined;
  const block = (parsed.body as Node & { body?: Node }).body as
    | (Node & { body?: Node[] })
    | undefined;
  // The wrapper's own directive ('use strict' for 4.x step scripts) is not the customer's.
  const own = (block?.body ?? []).filter(
    (statement) => statement.start >= wrapped.prefix.length,
  );
  if (own.length !== 1 || own[0]?.type !== "ReturnStatement") return undefined;
  const found = returnedValue(
    (own[0] as Node & { argument?: Node | null }).argument,
  ) as { value: unknown } | undefined;
  return found ? Boolean(found.value) : undefined;
}
