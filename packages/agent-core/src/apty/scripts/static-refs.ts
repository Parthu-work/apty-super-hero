/**
 * What a customer script's own text shows, from its parsed tree (SE flow
 * WP16): whether it returns, awaits or hands back a Promise, whether it uses
 * `apty`, which page globals it reads through `window`, and what kind of
 * value it returns. Nothing is evaluated.
 */
import type { Node } from "acorn";
import { childrenOf } from "./parse.js";

type ReturnKind =
  | "promise"
  | "function"
  | "dom"
  | "primitive"
  | "null"
  | "array"
  | "other";

export interface ScriptFacts {
  /** A `return <value>` in the script's own function. */
  returnsValue: boolean;
  /** `await` in the script's own function. */
  awaits: boolean;
  /** What its own `return`s hand back. */
  returnKinds: ReturnKind[];
  /** `apty` is used. */
  usesApty: boolean;
  /** Page globals read through `window.x` (or `globalThis`, `self`) that are not DOM or JavaScript built-ins. */
  windowReads: string[];
  /** Globals set through `window.x = …` (or `globalThis`, `self`). */
  windowWrites: string[];
  /** 4.x `letzNavApi.sendUserAction(…)` and `letzNavApi.flow.goto(…)` calls, with their first argument when it is a literal. */
  apiCalls: ApiCall[];
}

export interface ApiCall {
  name: "sendUserAction" | "goto";
  /** The first argument: a literal's value, none, or computed at run time. */
  arg:
    | { kind: "literal"; value: unknown }
    | { kind: "none" }
    | { kind: "computed" };
}

const API_CALLS: Record<string, ApiCall["name"]> = {
  "letzNavApi.sendUserAction": "sendUserAction",
  "letzNavApi.flow.goto": "goto",
};

/** `a.b.c` for a member chain of plain names, else undefined. */
function memberPath(node: Node): string | undefined {
  const n = node as Node & Record<string, unknown>;
  if (n.type === "Identifier") return n.name as string;
  if (n.type !== "MemberExpression") return undefined;
  const object = memberPath(n.object as Node);
  const name = propertyName(n);
  return object && name ? `${object}.${name}` : undefined;
}

function literalValue(
  node: Node & Record<string, unknown>,
): { value: unknown } | undefined {
  if (node.type === "Literal" && !("regex" in node)) {
    return { value: node.value };
  }
  const argument = node.argument as
    | (Node & Record<string, unknown>)
    | undefined;
  if (
    node.type === "UnaryExpression" &&
    node.operator === "-" &&
    argument?.type === "Literal" &&
    typeof argument.value === "number"
  ) {
    return { value: -argument.value };
  }
  return undefined;
}

function apiCallOf(call: Node & Record<string, unknown>): ApiCall | undefined {
  const path = memberPath(call.callee as Node);
  const name = path ? API_CALLS[path] : undefined;
  if (!name) return undefined;
  const first = (call.arguments as Node[])[0] as
    | (Node & Record<string, unknown>)
    | undefined;
  if (!first) return { name, arg: { kind: "none" } };
  const literal = literalValue(first);
  return {
    name,
    arg: literal
      ? { kind: "literal", value: literal.value }
      : { kind: "computed" },
  };
}

const FUNCTION_TYPES = new Set([
  "FunctionExpression",
  "FunctionDeclaration",
  "ArrowFunctionExpression",
]);

/** Names every window has: the DOM, the browser and JavaScript built-ins. */
const KNOWN_GLOBALS = new Set([
  "document",
  "location",
  "navigator",
  "history",
  "screen",
  "top",
  "parent",
  "self",
  "frames",
  "opener",
  "localStorage",
  "sessionStorage",
  "console",
  "setTimeout",
  "setInterval",
  "clearTimeout",
  "clearInterval",
  "fetch",
  "XMLHttpRequest",
  "getComputedStyle",
  "getSelection",
  "innerWidth",
  "innerHeight",
  "outerWidth",
  "outerHeight",
  "scrollX",
  "scrollY",
  "pageXOffset",
  "pageYOffset",
  "devicePixelRatio",
  "origin",
  "name",
  "performance",
  "crypto",
  "indexedDB",
  "caches",
  "atob",
  "btoa",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "matchMedia",
  "open",
  "close",
  "alert",
  "confirm",
  "prompt",
  "postMessage",
  "addEventListener",
  "removeEventListener",
  "dispatchEvent",
  "MutationObserver",
  "Event",
  "CustomEvent",
  "Node",
  "Element",
  "HTMLElement",
  "URL",
  "URLSearchParams",
  "JSON",
  "Math",
  "Date",
  "Object",
  "Array",
  "String",
  "Number",
  "Boolean",
  "Promise",
  "RegExp",
  "Error",
  "Map",
  "Set",
  "WeakMap",
  "Symbol",
  "parseInt",
  "parseFloat",
  "isNaN",
  "encodeURIComponent",
  "decodeURIComponent",
  "encodeURI",
  "decodeURI",
  "window",
  "globalThis",
  "frameElement",
  "length",
  "closed",
  "status",
  "customElements",
  "visualViewport",
  "Intl",
]);

const GLOBAL_OBJECTS = new Set(["window", "globalThis", "self"]);

function isPromiseLike(node: Node): boolean {
  const n = node as Node & Record<string, unknown>;
  if (n.type === "AwaitExpression") return false;
  if (n.type === "NewExpression") {
    return (n.callee as Node & { name?: string })?.name === "Promise";
  }
  if (n.type === "CallExpression") {
    const callee = n.callee as Node & Record<string, unknown>;
    if (FUNCTION_TYPES.has(callee.type) && callee.async === true) return true;
    if (callee.type === "Identifier" && callee.name === "fetch") return true;
    if (callee.type === "MemberExpression") {
      const property = callee.property as Node & { name?: string };
      if (["then", "catch", "finally"].includes(property?.name ?? "")) {
        return true;
      }
      const object = callee.object as Node & { name?: string };
      if (object?.name === "Promise") return true;
    }
  }
  return false;
}

function rootName(node: Node): string | undefined {
  let at = node as Node & Record<string, unknown>;
  while (at.type === "MemberExpression" || at.type === "CallExpression") {
    at = (at.type === "MemberExpression" ? at.object : at.callee) as Node &
      Record<string, unknown>;
  }
  return at.type === "Identifier" ? (at.name as string) : undefined;
}

function returnKind(argument: Node): ReturnKind {
  const n = argument as Node & Record<string, unknown>;
  if (isPromiseLike(argument)) return "promise";
  if (FUNCTION_TYPES.has(n.type)) return "function";
  if (n.type === "Literal" && n.value === null) return "null";
  if (n.type === "Literal" || n.type === "TemplateLiteral") return "primitive";
  if (n.type === "ArrayExpression") return "array";
  if (
    n.type === "Identifier" &&
    (n.name === "document" || n.name === "window")
  ) {
    return "dom";
  }
  if (
    (n.type === "CallExpression" || n.type === "MemberExpression") &&
    rootName(argument) === "document"
  ) {
    return "dom";
  }
  return "other";
}

function propertyName(
  member: Node & Record<string, unknown>,
): string | undefined {
  const property = member.property as Node & Record<string, unknown>;
  if (!member.computed && property.type === "Identifier") {
    return property.name as string;
  }
  if (member.computed && property.type === "Literal") {
    return typeof property.value === "string" ? property.value : undefined;
  }
  return undefined;
}

/** The facts of the script whose own function is `body`. */
export function staticFacts(body: Node): ScriptFacts {
  const facts: ScriptFacts = {
    returnsValue: false,
    awaits: false,
    returnKinds: [],
    usesApty: false,
    windowReads: [],
    windowWrites: [],
    apiCalls: [],
  };
  const reads = new Set<string>();
  const writes = new Set<string>();
  // `window.x = …` writes the value; it is not a read (SCR-07, not SCR-06).
  const written = new Set<Node>();
  const visit = (node: Node, own: boolean) => {
    const n = node as Node & Record<string, unknown>;
    if (own && n.type === "ReturnStatement" && n.argument) {
      facts.returnsValue = true;
      facts.returnKinds.push(returnKind(n.argument as Node));
    }
    if (own && n.type === "AwaitExpression") facts.awaits = true;
    if (n.type === "Identifier" && n.name === "apty") facts.usesApty = true;
    if (n.type === "AssignmentExpression") {
      written.add(n.left as Node);
      const left = n.left as Node & Record<string, unknown>;
      const object = left.object as
        | (Node & Record<string, unknown>)
        | undefined;
      const name = left.type === "MemberExpression" ? propertyName(left) : "";
      if (
        object?.type === "Identifier" &&
        GLOBAL_OBJECTS.has(object.name as string) &&
        name
      ) {
        writes.add(name);
      }
    }
    if (n.type === "CallExpression") {
      const call = apiCallOf(n);
      if (call) facts.apiCalls.push(call);
    }
    if (n.type === "MemberExpression" && !written.has(node)) {
      const object = n.object as Node & Record<string, unknown>;
      const name = propertyName(n);
      if (
        object.type === "Identifier" &&
        GLOBAL_OBJECTS.has(object.name as string) &&
        name &&
        !KNOWN_GLOBALS.has(name)
      ) {
        reads.add(name);
      }
    }
    for (const child of childrenOf(node)) {
      visit(child, own && !FUNCTION_TYPES.has(child.type));
    }
  };
  for (const child of childrenOf(body)) {
    if (child.type === "BlockStatement") visit(child, true);
  }
  facts.windowReads = [...reads];
  facts.windowWrites = [...writes];
  return facts;
}
