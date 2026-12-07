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
  /** 4.x `letzNavApi.sendUserAction(…)`, `letzNavApi.flow.goto(…)`, `pauseFlow()` and `fail()` calls, with their first argument when it is a literal. */
  apiCalls: ApiCall[];
  /** SCR-08: the element lookups on the whole document named by a constant string, at most 20. */
  lookups: SelectorRef[];
  /** SCR-09/5x: `apty.getWindowVar("a.b")` paths named by a constant string. */
  windowVarPaths: string[];
  /** SCR-09: `localStorage.getItem("k")` and `sessionStorage.getItem("k")`, also through `window`. */
  storageReads: StorageRead[];
  /** SCR-09: the script reads `document.cookie`. */
  readsCookie: boolean;
}

export interface StorageRead {
  area: "localStorage" | "sessionStorage";
  key: string;
}

export interface SelectorRef {
  how: "css" | "id" | "class" | "tag" | "name" | "xpath";
  value: string;
}

const LOOKUPS: Record<string, SelectorRef["how"]> = {
  querySelector: "css",
  querySelectorAll: "css",
  getElementById: "id",
  getElementsByClassName: "class",
  getElementsByTagName: "tag",
  getElementsByName: "name",
  evaluate: "xpath",
};
const JQUERY = new Set(["$", "jQuery"]);
const MAX_LOOKUPS = 20;
const MAX_SELECTOR = 500;
const MAX_WORLD_READS = 20;
const MAX_NAME = 200;

export interface ApiCall {
  name: "sendUserAction" | "goto" | "pauseFlow" | "fail";
  /** The first argument: a literal's value, none, or computed at run time. */
  arg:
    | { kind: "literal"; value: unknown }
    | { kind: "none" }
    | { kind: "computed" };
}

const API_CALLS: Record<string, ApiCall["name"]> = {
  "letzNavApi.sendUserAction": "sendUserAction",
  "letzNavApi.flow.goto": "goto",
  // D-09: flow control that ends the run (letznav-api.helpers.ts:51-59@bbb4cbc).
  "letzNavApi.flow.pauseFlow": "pauseFlow",
  "letzNavApi.flow.fail": "fail",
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

function constantString(
  node: Node & Record<string, unknown>,
): string | undefined {
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (
    node.type === "TemplateLiteral" &&
    (node.expressions as Node[]).length === 0
  ) {
    const [quasi] = node.quasis as Array<{ value: { cooked?: string } }>;
    return quasi?.value.cooked ?? undefined;
  }
  return undefined;
}

/** A lookup over the whole document: `document.…(…)`, or jQuery with a selector (not markup). */
function lookupOf(
  call: Node & Record<string, unknown>,
): SelectorRef | undefined {
  const first = (call.arguments as Node[])[0] as
    | (Node & Record<string, unknown>)
    | undefined;
  const value = first ? constantString(first) : undefined;
  if (
    value === undefined ||
    value.trim() === "" ||
    value.length > MAX_SELECTOR
  ) {
    return undefined;
  }
  const callee = call.callee as Node & Record<string, unknown>;
  if (callee.type === "Identifier" && JQUERY.has(callee.name as string)) {
    return value.trimStart().startsWith("<")
      ? undefined
      : { how: "css", value };
  }
  if (callee.type !== "MemberExpression") return undefined;
  const method = propertyName(callee);
  const how = method ? LOOKUPS[method] : undefined;
  if (!how || rootName(callee.object as Node) !== "document") return undefined;
  if (how === "xpath" && memberPath(callee) !== "document.evaluate") {
    return undefined;
  }
  return { how, value };
}

function firstConstant(
  call: Node & Record<string, unknown>,
): string | undefined {
  const first = (call.arguments as Node[])[0] as
    | (Node & Record<string, unknown>)
    | undefined;
  const value = first ? constantString(first) : undefined;
  return value && value.length <= MAX_NAME ? value : undefined;
}

const STORAGE_GET =
  /^(?:(?:window|globalThis|self)\.)?(localStorage|sessionStorage)\.getItem$/;

function storageReadOf(
  call: Node & Record<string, unknown>,
): StorageRead | undefined {
  const path = memberPath(call.callee as Node);
  const area = path ? STORAGE_GET.exec(path)?.[1] : undefined;
  const key = area ? firstConstant(call) : undefined;
  return area && key !== undefined
    ? { area: area as StorageRead["area"], key }
    : undefined;
}

const windowVarPathOf = (call: Node & Record<string, unknown>) =>
  memberPath(call.callee as Node) === "apty.getWindowVar"
    ? firstConstant(call)
    : undefined;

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
    lookups: [],
    windowVarPaths: [],
    storageReads: [],
    readsCookie: false,
  };
  const windowVarPaths = new Set<string>();
  const storageReads = new Map<string, StorageRead>();
  const lookups = new Map<string, SelectorRef>();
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
      const lookup = lookupOf(n);
      if (lookup && lookups.size < MAX_LOOKUPS) {
        lookups.set(`${lookup.how}\u0000${lookup.value}`, lookup);
      }
      const varPath = windowVarPathOf(n);
      if (varPath && windowVarPaths.size < MAX_WORLD_READS) {
        windowVarPaths.add(varPath);
      }
      const stored = storageReadOf(n);
      if (stored && storageReads.size < MAX_WORLD_READS) {
        storageReads.set(`${stored.area}\u0000${stored.key}`, stored);
      }
    }
    if (
      n.type === "MemberExpression" &&
      !written.has(node) &&
      memberPath(node) === "document.cookie"
    ) {
      facts.readsCookie = true;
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
  facts.lookups = [...lookups.values()];
  facts.windowVarPaths = [...windowVarPaths];
  facts.storageReads = [...storageReads.values()];
  return facts;
}
