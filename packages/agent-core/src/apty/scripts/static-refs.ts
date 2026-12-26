/**
 * What a customer script's own text shows, from its parsed tree (SE flow
 * WP16): whether it returns, awaits or hands back a Promise, whether it uses
 * `apty`, which page globals it reads through `window`, and what kind of
 * value it returns. Nothing is evaluated.
 */
import type { Node } from "acorn";
import type { AptyVersion } from "../content-source.js";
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
  /** SCR-05: the script tests for the top frame or for `apty` itself before it uses `apty`. */
  guardsApty: boolean;
  /** The script uses `document` or `window.document`: the document of the frame it runs in. */
  usesDocument: boolean;
  /** Page globals read through `window.x` (or `globalThis`, `self`) that are not DOM or JavaScript built-ins. */
  windowReads: string[];
  /** Names the script uses without declaring them, that are not DOM, browser or JavaScript built-ins: the page's own globals (`g_form`, `jQuery`). */
  globalReads: string[];
  /** Of the global reads, those the script also tests with typeof: guarded from throwing, still undefined in another world. */
  guardedReads: string[];
  /** Page globals read through `top.x` or `parent.x` (also through `window`). */
  topReads: string[];
  /** What its own `return`s hand back where an element is expected and cannot be one. */
  notElementReturns: NotElementReturn[];
  /** SCR-24: some return may be one element, so the script can find its element on some path. */
  mayReturnElement: boolean;
  /** SCR-24/5x: returns of `false`, `''` or `0`, which 5.x hands on as the element (it checks only for null). */
  falsyReturns: string[];
  /** An `await` inside a loop of its own function: a wait whose length depends on the page. */
  awaitsInLoop: boolean;
  /** SCR-23: the longest bound × setTimeout delay of a loop with a literal bound that awaits, in ms. */
  boundedLoopWaitMs: number;
  /** SCR-23: a while or do-while with no literal bound awaits on each pass (a poll). */
  awaitsInOpenWhile: boolean;
  /** SCR-23: a loop with a fixed bound awaits a delay its text does not give as a number (a helper, a named delay). */
  boundedLoopWaitUnknown: boolean;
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

/** A list of elements, a jQuery object, a plain value or an array literal. */
export type NotElementReturn = "list" | "jquery" | "primitive" | "array";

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
  // The content-script world has chrome; event is the browser's own legacy global.
  "chrome",
  "event",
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

/**
 * Names a script may use bare without them being the page's: more
 * built-ins, and what the player itself puts in scope (`$`, which both
 * players' Sval imports: apty-dap `sval-interpreter.ts:16-24`, apty-assist
 * `deserialize.helpers.ts:10-15`; `apty` and the validators' `field`, which
 * are the wrapper's parameters).
 */
const SCOPE_NAMES = new Set([
  "$",
  "apty",
  "field",
  "exports",
  "undefined",
  "NaN",
  "Infinity",
  "arguments",
  "eval",
  "Function",
  "escape",
  "unescape",
  "isFinite",
  "Reflect",
  "Proxy",
  "WeakSet",
  "WeakRef",
  "BigInt",
  "ArrayBuffer",
  "DataView",
  "structuredClone",
  "queueMicrotask",
  "requestIdleCallback",
  "TextEncoder",
  "TextDecoder",
  "FormData",
  "Blob",
  "File",
  "FileReader",
  "Headers",
  "Request",
  "Response",
  "AbortController",
  "AbortSignal",
  "DOMParser",
  "XMLSerializer",
  "XPathResult",
  "NodeFilter",
  "Image",
  "Audio",
  "Option",
  "CSS",
  "Notification",
  "Worker",
  "WebSocket",
  "EventSource",
  "BroadcastChannel",
  "MessageChannel",
  "ShadowRoot",
  "Document",
  "DocumentFragment",
  "Text",
  "Comment",
  "Range",
  "Selection",
  "scrollTo",
  "scrollBy",
  "print",
  "focus",
  "blur",
]);

/** Browser interface names (`HTMLSelectElement`, `KeyboardEvent`, `TypeError`, `Uint8Array`). */
const INTERFACE_NAME =
  /^(?:HTML|SVG|DOM|XPath|Mutation|Intersection|Resize|Performance|Keyboard|Mouse|Pointer|Focus|Input|Touch|Wheel|Drag|Clipboard|Animation|Transition|Storage|Hash|PopState|Page|Uint|Int|Float|BigInt)|^[A-Z]\w*(?:Event|Element|Error|Array|List|Collection|Observer|Map)$/;

/**
 * In scope on 4.x only: `letzNavApi` for step and application scripts
 * (letznav-api.helpers.ts:71-76@bbb4cbc) and the validators' `context`
 * (element-helpers.ts:275@bbb4cbc). No player or client library source of
 * apty-dap rc-5.2.5 names letzNavApi, and its validators get `field` alone
 * (use-validators-executor.controller.ts:110-118).
 */
const SCOPE_NAMES_4X = new Set(["letzNavApi", "context"]);

const isBuiltIn = (name: string, version: AptyVersion) =>
  KNOWN_GLOBALS.has(name) ||
  SCOPE_NAMES.has(name) ||
  (version === "4.x" && SCOPE_NAMES_4X.has(name)) ||
  INTERFACE_NAME.test(name);

/** Where an identifier is a name, not a use of a variable: `a.name`, `{ name: v }`, a label. */
function isNamePosition(
  parent: Node & Record<string, unknown>,
  key: string,
): boolean {
  switch (parent.type) {
    case "MemberExpression":
      return key === "property" && parent.computed !== true;
    case "Property":
    case "MethodDefinition":
    case "PropertyDefinition":
      return key === "key" && parent.computed !== true;
    case "LabeledStatement":
    case "BreakStatement":
    case "ContinueStatement":
      return key === "label";
    case "MetaProperty":
      return true;
    default:
      return false;
  }
}

/** The names a binding pattern declares (`a`, `{ b, c: d }`, `[e, ...f]`, `g = 1`). */
function boundNames(pattern: Node | null | undefined, out: Set<string>): void {
  const p = pattern as (Node & Record<string, unknown>) | null | undefined;
  if (!p) return;
  switch (p.type) {
    case "Identifier":
      out.add(p.name as string);
      return;
    case "ObjectPattern":
      for (const prop of p.properties as Array<
        Node & Record<string, unknown>
      >) {
        boundNames(
          (prop.type === "RestElement" ? prop.argument : prop.value) as Node,
          out,
        );
      }
      return;
    case "ArrayPattern":
      for (const element of p.elements as Node[]) boundNames(element, out);
      return;
    case "RestElement":
      boundNames(p.argument as Node, out);
      return;
    case "AssignmentPattern":
      boundNames(p.left as Node, out);
      return;
  }
}

/** Every name the script declares anywhere, its implicit globals (`x = 1`) included: a name declared in any scope is never counted as the page's. */
function declaredNames(body: Node): Set<string> {
  const out = new Set<string>();
  const visit = (node: Node) => {
    const n = node as Node & Record<string, unknown>;
    switch (n.type) {
      case "VariableDeclarator":
        boundNames(n.id as Node, out);
        break;
      case "FunctionDeclaration":
      case "FunctionExpression":
      case "ArrowFunctionExpression":
        boundNames(n.id as Node, out);
        for (const param of n.params as Node[]) boundNames(param, out);
        break;
      case "ClassDeclaration":
      case "ClassExpression":
        boundNames(n.id as Node, out);
        break;
      case "CatchClause":
        boundNames(n.param as Node, out);
        break;
      case "AssignmentExpression":
        boundNames(n.left as Node, out);
        break;
      case "ForInStatement":
      case "ForOfStatement":
        if ((n.left as Node).type !== "VariableDeclaration") {
          boundNames(n.left as Node, out);
        }
        break;
    }
    for (const child of childrenOf(node)) visit(child);
  };
  visit(body);
  return out;
}

const TOP_WINDOWS = new Set([
  "top",
  "window.top",
  "self.top",
  "parent",
  "window.parent",
]);
const OWN_WINDOWS = new Set(["window", "self", "window.self", "globalThis"]);

const isApty = (node: Node | undefined): boolean => {
  const n = node as (Node & Record<string, unknown>) | undefined;
  return n?.type === "UnaryExpression" && n.operator === "!"
    ? isApty(n.argument as Node)
    : n?.type === "Identifier" && n.name === "apty";
};

/** `window.top === window`, `window.frameElement`, `typeof apty`, `if (apty)`, `apty && …`, `apty?.…`. */
function isAptyGuard(n: Node & Record<string, unknown>): boolean {
  switch (n.type) {
    case "BinaryExpression": {
      const sides = [n.left, n.right].map((s) => memberPath(s as Node) ?? "");
      return (
        /^[!=]==?$/.test(n.operator as string) &&
        sides.some((s) => TOP_WINDOWS.has(s)) &&
        sides.some((s) => OWN_WINDOWS.has(s))
      );
    }
    case "UnaryExpression":
      return n.operator === "typeof" && isApty(n.argument as Node);
    case "IfStatement":
    case "ConditionalExpression":
      return isApty(n.test as Node);
    case "LogicalExpression":
      return isApty(n.left as Node);
    case "MemberExpression":
      return (
        (n.optional === true && isApty(n.object as Node)) ||
        memberPath(n) === "window.frameElement"
      );
    default:
      return false;
  }
}

/** The variables the script uses but never declares, that no page lacks. */
function freeGlobals(
  body: Node,
  version: AptyVersion,
): { names: string[]; guarded: string[]; document: boolean } {
  const declared = declaredNames(body);
  let document = false;
  const out = new Set<string>();
  // A typeof operand is read safely (`typeof module === 'undefined'`); the
  // same name used elsewhere is still read (`typeof g_form !== 'undefined'
  // && g_form.getValue(…)`), and the guard only keeps it from throwing.
  const guarded = new Set<string>();
  const findGuards = (node: Node) => {
    const n = node as Node & Record<string, unknown>;
    const argument = n.argument as (Node & Record<string, unknown>) | undefined;
    if (
      n.type === "UnaryExpression" &&
      n.operator === "typeof" &&
      argument?.type === "Identifier"
    ) {
      guarded.add(argument.name as string);
    }
    for (const child of childrenOf(node)) findGuards(child);
  };
  findGuards(body);
  const visit = (node: Node) => {
    const n = node as Node & Record<string, unknown>;
    if (
      n.type === "UnaryExpression" &&
      n.operator === "typeof" &&
      (n.argument as Node | undefined)?.type === "Identifier"
    ) {
      return;
    }
    if (n.type === "Identifier") {
      const name = n.name as string;
      if (name === "document" && !declared.has(name)) document = true;
      if (
        !declared.has(name) &&
        !isBuiltIn(name, version) &&
        out.size < MAX_WORLD_READS
      ) {
        out.add(name);
      }
      return;
    }
    for (const [key, value] of Object.entries(n)) {
      const children = Array.isArray(value) ? value : [value];
      for (const child of children) {
        if (!child || typeof child !== "object" || !("type" in child)) continue;
        if ((child as Node).type === "Identifier" && isNamePosition(n, key)) {
          continue;
        }
        visit(child as Node);
      }
    }
  };
  visit(body);
  return {
    names: [...out],
    guarded: [...out].filter((name) => guarded.has(name)),
    document,
  };
}

const LIST_METHODS = new Set([
  "querySelectorAll",
  "getElementsByClassName",
  "getElementsByTagName",
  "getElementsByName",
]);
/** jQuery methods that hand back another jQuery object. */
const JQUERY_CHAIN = new Set([
  "find",
  "closest",
  "parent",
  "parents",
  "children",
  "siblings",
  "next",
  "prev",
  "eq",
  "first",
  "last",
  "filter",
  "not",
  "has",
]);

/**
 * `$(…)` or `jQuery(…)`, then only jQuery methods that return another jQuery
 * object: `$(…)[0].closest(…)` or `$(…).toArray().find(…)` leave jQuery.
 */
function startsWithJquery(node: Node): boolean {
  const n = node as Node & Record<string, unknown>;
  if (n.type !== "CallExpression") return false;
  const callee = n.callee as Node & Record<string, unknown>;
  if (callee.type === "Identifier") return JQUERY.has(callee.name as string);
  if (callee.type !== "MemberExpression" || callee.computed) return false;
  const method = propertyName(callee);
  return (
    !!method &&
    JQUERY_CHAIN.has(method) &&
    startsWithJquery(callee.object as Node)
  );
}

/** A falsy literal or `undefined`: the script found no element, which the players read as none. */
function returnsNothing(argument: Node): boolean {
  const n = argument as Node & Record<string, unknown>;
  return (
    (n.type === "Literal" && !("regex" in n) && !n.value) ||
    (n.type === "Identifier" && n.name === "undefined")
  );
}

/** `false`, `''` or `0` as written; not `null` or `undefined`, which 5.x reads as no element. */
function falsyNotNull(argument: Node): string | undefined {
  const n = argument as Node & Record<string, unknown>;
  if (n.type !== "Literal" || "regex" in n || n.value === null || n.value) {
    return undefined;
  }
  return typeof n.raw === "string" ? n.raw : String(n.value);
}

/**
 * `const r = $('#a')`: the names bound once to a value that is never one
 * element. A name is followed only when it is declared once in the whole
 * script, in the script's own function: one declared again, or inside a
 * nested function, may be another binding where it is returned.
 */
function constNonElements(body: Node): Map<string, NotElementReturn> {
  const declarations = new Map<string, number>();
  const own = new Map<string, NotElementReturn>();
  const count = (id: unknown) => {
    const n = id as (Node & { name?: string }) | undefined;
    if (n?.type === "Identifier" && n.name) {
      declarations.set(n.name, (declarations.get(n.name) ?? 0) + 1);
    }
  };
  const visit = (node: Node, nested: boolean) => {
    const n = node as Node & Record<string, unknown>;
    if (n.type === "VariableDeclaration") {
      for (const d of n.declarations as Array<Node & Record<string, unknown>>) {
        count(d.id);
        const id = d.id as Node & Record<string, unknown>;
        const kind =
          !nested && n.kind === "const" && d.init
            ? notElementOf(d.init as Node)
            : undefined;
        if (id.type === "Identifier" && kind) own.set(id.name as string, kind);
      }
    }
    if (FUNCTION_TYPES.has(n.type)) {
      count(n.id);
      for (const param of (n.params as Node[] | undefined) ?? []) count(param);
    }
    for (const child of childrenOf(node)) {
      visit(child, nested || FUNCTION_TYPES.has(child.type));
    }
  };
  visit(body, false);
  return new Map([...own].filter(([name]) => declarations.get(name) === 1));
}

/** A returned value that is never one element; undefined when it may be one. */
function notElementOf(
  argument: Node,
  bound: ReadonlyMap<string, NotElementReturn> = new Map(),
): NotElementReturn | undefined {
  const n = argument as Node & Record<string, unknown>;
  if (n.type === "Identifier") return bound.get(n.name as string);
  if (n.type === "Literal") {
    return !n.value || "regex" in n ? undefined : "primitive";
  }
  if (n.type === "TemplateLiteral") return "primitive";
  if (n.type === "ArrayExpression") return "array";
  if (n.type !== "CallExpression") return undefined;
  const callee = n.callee as Node & Record<string, unknown>;
  if (callee.type === "Identifier") {
    return JQUERY.has(callee.name as string) ? "jquery" : undefined;
  }
  if (callee.type !== "MemberExpression") return undefined;
  const method = propertyName(callee);
  if (method && LIST_METHODS.has(method)) return "list";
  // `$(…).get()` with no index is an array; `.get(0)` is one element.
  if (
    method === "get" &&
    (n.arguments as unknown[]).length === 0 &&
    startsWithJquery(callee.object as Node)
  ) {
    return "array";
  }
  return startsWithJquery(n) ? "jquery" : undefined;
}

const LOOPS = new Set([
  "WhileStatement",
  "DoWhileStatement",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
]);

const COMPARISONS = new Set(["<", "<=", ">", ">="]);

/** `i < 3` or `n++ < 3`: a loop with a literal bound ends by itself; the bound, or undefined. */
function literalBound(test: unknown): number | undefined {
  const t = test as (Node & Record<string, unknown>) | null | undefined;
  if (t?.type !== "BinaryExpression" || !COMPARISONS.has(t.operator as string))
    return undefined;
  for (const side of [t.left, t.right]) {
    const n = side as Node & Record<string, unknown>;
    if (n.type === "Literal" && typeof n.value === "number") return n.value;
  }
  return undefined;
}

const numberLiteral = (node: unknown): number | undefined => {
  const n = node as (Node & Record<string, unknown>) | null | undefined;
  return n?.type === "Literal" && typeof n.value === "number"
    ? n.value
    : undefined;
};

/** `for (let i = S; i < N; i++)`: its passes from S, N and the step; undefined unless all are literal. */
function counterPasses(
  loop: Node & Record<string, unknown>,
): number | undefined {
  const init = loop.init as (Node & Record<string, unknown>) | null;
  const declared =
    init?.type === "VariableDeclaration"
      ? ((init.declarations as (Node & Record<string, unknown>)[])[0] ?? null)
      : null;
  const name = (declared?.id as { name?: string } | undefined)?.name;
  const start = numberLiteral(declared?.init);
  const test = loop.test as (Node & Record<string, unknown>) | null;
  const update = loop.update as (Node & Record<string, unknown>) | null;
  if (
    name === undefined ||
    start === undefined ||
    test?.type !== "BinaryExpression"
  )
    return undefined;
  if ((test.left as { name?: string }).name !== name) return undefined;
  const end = numberLiteral(test.right);
  const step =
    update?.type === "UpdateExpression"
      ? update.operator === "++"
        ? 1
        : -1
      : update?.type === "AssignmentExpression" &&
          (update.operator === "+=" || update.operator === "-=")
        ? (numberLiteral(update.right) ?? 0) *
          (update.operator === "+=" ? 1 : -1)
        : undefined;
  if (end === undefined || !step) return undefined;
  const span =
    test.operator === "<" || test.operator === "<="
      ? step > 0
        ? end - start
        : undefined
      : test.operator === ">" || test.operator === ">="
        ? step < 0
          ? start - end
          : undefined
        : undefined;
  if (span === undefined) return undefined;
  const stride = Math.abs(step);
  if (test.operator === "<=" || test.operator === ">=") {
    return span < 0 ? 0 : Math.floor(span / stride) + 1;
  }
  return span <= 0 ? 0 : Math.ceil(span / stride);
}

/** How many passes a loop makes when its text says so: a literal bound, or a for-of over an array literal. */
function boundOf(loop: Node & Record<string, unknown>): number | undefined {
  if (loop.type === "ForStatement") {
    return counterPasses(loop) ?? literalBound(loop.test);
  }
  if (loop.type === "ForOfStatement") {
    const list = loop.right as Node & Record<string, unknown>;
    return list.type === "ArrayExpression"
      ? (list.elements as unknown[]).length
      : undefined;
  }
  return loop.type === "ForStatement" ||
    loop.type === "WhileStatement" ||
    loop.type === "DoWhileStatement"
    ? literalBound(loop.test)
    : undefined;
}

/** `child` runs again on each pass of the open-ended loop `loop`; a for's init and a for-of's list run once. */
function repeats(loop: Node & Record<string, unknown>, child: Node): boolean {
  if (!LOOPS.has(loop.type) || child === loop.init || child === loop.right)
    return false;
  return boundOf(loop) === undefined;
}

const callsSetTimeout = (node: Node): boolean => {
  const n = node as Node & Record<string, unknown>;
  if (
    n.type === "CallExpression" &&
    (n.callee as Node & { name?: string }).name === "setTimeout"
  ) {
    return true;
  }
  return childrenOf(node).some(callsSetTimeout);
};

/** The script's own functions that wait with setTimeout: `const wait = (ms) => new Promise((r) => setTimeout(r, ms))`. */
function delayHelpersOf(body: Node): Set<string> {
  const helpers = new Set<string>();
  const visit = (node: Node) => {
    const n = node as Node & Record<string, unknown>;
    const id = n.id as (Node & { name?: string }) | undefined;
    if (n.type === "FunctionDeclaration" && id?.name && callsSetTimeout(n)) {
      helpers.add(id.name);
    }
    const init = n.init as Node | undefined;
    if (
      n.type === "VariableDeclarator" &&
      id?.name &&
      init &&
      FUNCTION_TYPES.has(init.type) &&
      callsSetTimeout(init)
    ) {
      helpers.add(id.name);
    }
    for (const child of childrenOf(node)) visit(child);
  };
  visit(body);
  return helpers;
}

/** Under `node`: a setTimeout whose delay is not a number, or an awaited call to one of the script's delay helpers. */
function unknownDelayUnder(node: Node, helpers: ReadonlySet<string>): boolean {
  const n = node as Node & Record<string, unknown>;
  if (n.type === "CallExpression") {
    const callee = n.callee as Node & { name?: string };
    const delay = (n.arguments as Array<Node & Record<string, unknown>>)[1];
    if (
      callee.name === "setTimeout" &&
      !(delay?.type === "Literal" && typeof delay.value === "number")
    ) {
      return true;
    }
  }
  if (n.type === "AwaitExpression") {
    const call = n.argument as (Node & Record<string, unknown>) | undefined;
    const name = (call?.callee as (Node & { name?: string }) | undefined)?.name;
    if (call?.type === "CallExpression" && name && helpers.has(name)) {
      return true;
    }
  }
  return childrenOf(node).some((child) => unknownDelayUnder(child, helpers));
}

/** The longest literal `setTimeout` delay anywhere under `node`, in ms. */
function longestTimeoutUnder(node: Node): number {
  let longest = 0;
  const walk = (at: Node) => {
    const n = at as Node & Record<string, unknown>;
    // A bounded loop inside waits its passes times its own longest delay each pass.
    const inner = LOOPS.has(n.type) ? boundOf(n) : undefined;
    if (inner !== undefined) {
      const total = inner * longestTimeoutUnder(n.body as Node);
      if (total > longest) longest = total;
      return;
    }
    if (n.type === "CallExpression") {
      const callee = n.callee as Node & Record<string, unknown>;
      const delay = (n.arguments as Array<Node & Record<string, unknown>>)[1];
      if (
        callee.type === "Identifier" &&
        callee.name === "setTimeout" &&
        delay?.type === "Literal" &&
        typeof delay.value === "number" &&
        delay.value > longest
      ) {
        longest = delay.value;
      }
    }
    for (const child of childrenOf(at)) walk(child);
  };
  walk(node);
  return longest;
}

/** An await directly in this function (not a nested one) under `node`. */
function awaitsUnder(node: Node): boolean {
  const n = node as Node & Record<string, unknown>;
  if (n.type === "AwaitExpression") return true;
  return childrenOf(node).some(
    (child) => !FUNCTION_TYPES.has(child.type) && awaitsUnder(child),
  );
}

/** `top.x` or `parent.x`, also through `window`, `globalThis` or `self`: the frame's own view of that window. */
function topReadOf(member: Node & Record<string, unknown>): string | undefined {
  const name = propertyName(member);
  if (!name || KNOWN_GLOBALS.has(name)) return undefined;
  const object = memberPath(member.object as Node);
  const via = object?.replace(/^(?:window|globalThis|self)\./, "");
  return via === "top" || via === "parent" ? `${via}.${name}` : undefined;
}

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
export function staticFacts(
  body: Node,
  version: AptyVersion = "4.x",
): ScriptFacts {
  const globals = freeGlobals(body, version);
  const facts: ScriptFacts = {
    returnsValue: false,
    awaits: false,
    returnKinds: [],
    usesApty: false,
    guardsApty: false,
    usesDocument: globals.document,
    windowReads: [],
    globalReads: globals.names,
    guardedReads: globals.guarded,
    topReads: [],
    notElementReturns: [],
    mayReturnElement: false,
    falsyReturns: [],
    awaitsInLoop: false,
    boundedLoopWaitMs: 0,
    awaitsInOpenWhile: false,
    boundedLoopWaitUnknown: false,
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
  const topReads = new Set<string>();
  const notElement = new Set<NotElementReturn>();
  const nonElements = constNonElements(body);
  const delayHelpers = delayHelpersOf(body);
  const writes = new Set<string>();
  // `window.x = …` writes the value; it is not a read (SCR-07, not SCR-06).
  const written = new Set<Node>();
  const visit = (node: Node, own: boolean, inLoop: boolean) => {
    const n = node as Node & Record<string, unknown>;
    if (own && n.type === "ReturnStatement" && n.argument) {
      facts.returnsValue = true;
      facts.returnKinds.push(returnKind(n.argument as Node));
      const not = notElementOf(n.argument as Node, nonElements);
      const falsy = falsyNotNull(n.argument as Node);
      if (falsy && !facts.falsyReturns.includes(falsy)) {
        facts.falsyReturns.push(falsy);
      }
      if (not) notElement.add(not);
      else if (!returnsNothing(n.argument as Node))
        facts.mayReturnElement = true;
    }
    if (own && n.type === "AwaitExpression") {
      facts.awaits = true;
      if (inLoop) facts.awaitsInLoop = true;
    }
    if (own && LOOPS.has(n.type) && !inLoop) {
      const bound = boundOf(n);
      const body = n.body as Node;
      if (bound !== undefined && awaitsUnder(body)) {
        const total = bound * longestTimeoutUnder(body);
        if (total > facts.boundedLoopWaitMs) facts.boundedLoopWaitMs = total;
        if (unknownDelayUnder(body, delayHelpers)) {
          facts.boundedLoopWaitUnknown = true;
        }
      }
      const open =
        n.type === "WhileStatement" ||
        n.type === "DoWhileStatement" ||
        (n.type === "ForStatement" && !n.test);
      if (bound === undefined && open && awaitsUnder(body)) {
        facts.awaitsInOpenWhile = true;
      }
    }
    if (n.type === "Identifier" && n.name === "apty") facts.usesApty = true;
    if (isAptyGuard(n)) facts.guardsApty = true;
    if (memberPath(node) === "window.document") facts.usesDocument = true;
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
      const viaTop = topReadOf(n);
      if (viaTop && topReads.size < MAX_WORLD_READS) topReads.add(viaTop);
    }
    for (const child of childrenOf(node)) {
      const ownChild = own && !FUNCTION_TYPES.has(child.type);
      visit(child, ownChild, ownChild && (inLoop || repeats(n, child)));
    }
  };
  for (const child of childrenOf(body)) {
    if (child.type === "BlockStatement") visit(child, true, false);
  }
  facts.windowReads = [...reads];
  facts.topReads = [...topReads];
  facts.notElementReturns = [...notElement];
  facts.windowWrites = [...writes];
  facts.lookups = [...lookups.values()];
  facts.windowVarPaths = [...windowVarPaths];
  facts.storageReads = [...storageReads.values()];
  return facts;
}
