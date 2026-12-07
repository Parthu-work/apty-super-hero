/**
 * The 5.x player's element gates after a selector matches (Block C, ST5-07,
 * ST5-08), mirrored without the page or the customer's code.
 *
 * Container score, apty-dap @3f3adba `libs/client/element-identification/src/`:
 * `checkContainersScore` (`containers.ts:20-32`) needs
 * `ceil(containers.length * threshold)` containers whose first CSS match
 * `!== null`. `getSelect` returns an array (`select.ts:80-88`), so a
 * container with no match gives `undefined`, which is `!== null`: only an
 * empty container counts against the score, and the page never decides it.
 * The threshold is 75 / 100 (`tool-items-schema/src/mappers/application.mapper.ts:26`,
 * `tool-items-content-script/src/common/element-identification/element-identification.service.ts:33,126-131`),
 * and a published step's element is mapped with `containers: []`
 * (`tool-items-schema/src/mappers/element-identification.mapper.ts:15,27,38`).
 *
 * Screen token: `isOnCapturedScreen` (`scope.ts:137-141`) compares the
 * element's token with the application's `screenTokenFunction`, revived as
 * `return <source>` (`utilities/src/sval-interpreter.ts:55-67`), whose
 * result counts only as non-empty text (`scope.ts:113-121`). A function
 * whose body is one literal gives the same token on every screen (A-3);
 * anything else needs the customer's code, which the Agent never runs.
 */
import type { Node } from "acorn";
import { hasRedactionPlaceholder } from "../redaction-placeholder.js";
import { parseScript, WRAPPERS } from "../scripts/parse.js";

export const CONTAINER_THRESHOLD_5X = 0.75;

export function containersScorePasses(
  containers: readonly unknown[],
  threshold: number,
): boolean {
  if (containers.length === 0) return true;
  const required = Math.ceil(containers.length * threshold);
  return containers.filter(Boolean).length >= required;
}

interface FunctionNode extends Node {
  type: "ArrowFunctionExpression" | "FunctionExpression";
  expression?: boolean;
  body: Node & { body?: Node[] };
}

type Literal = Node & { type: "Literal"; value: unknown; regex?: unknown };

const literalOf = (
  node: Node | null | undefined,
): { value: unknown } | undefined =>
  node?.type === "Literal" && !(node as Literal).regex
    ? { value: (node as Literal).value }
    : undefined;

/** The value a one-literal function returns; `{ value: undefined }` for an empty body. */
function returned(fn: FunctionNode): { value: unknown } | undefined {
  if (fn.expression) return literalOf(fn.body);
  const statements = fn.body.body ?? [];
  if (statements.length === 0) return { value: undefined };
  const [only] = statements;
  if (statements.length !== 1 || only?.type !== "ReturnStatement") {
    return undefined;
  }
  const argument = (only as Node & { argument?: Node | null }).argument;
  return argument ? literalOf(argument) : { value: undefined };
}

/**
 * The token a constant screen-token function gives on every screen (`null`
 * when it gives none), or undefined when only running it would tell or when
 * redaction replaced part of it.
 */
export function constantScreenToken(
  source: string,
): { token: string | null } | undefined {
  if (hasRedactionPlaceholder(source)) return undefined;
  const parsed = parseScript(source, WRAPPERS["expression-5x"]);
  if (!parsed.ok) return undefined;
  // Program → `exports.func = function () {return <source>}` → its return's argument.
  type Walk = Node & {
    body?: Walk | Walk[];
    expression?: Walk;
    right?: Walk;
    argument?: Walk | null;
  };
  const program = parsed.ast as Walk;
  const assignment = (program.body as Walk[] | undefined)?.[0]?.expression;
  const wrapper = assignment?.right?.body as Walk | undefined;
  const fn = (wrapper?.body as Walk[] | undefined)?.[0]?.argument;
  if (
    fn?.type !== "ArrowFunctionExpression" &&
    fn?.type !== "FunctionExpression"
  ) {
    return undefined;
  }
  const found = returned(fn as FunctionNode);
  if (!found) return undefined;
  return {
    token:
      typeof found.value === "string" && found.value.length > 0
        ? found.value
        : null,
  };
}
