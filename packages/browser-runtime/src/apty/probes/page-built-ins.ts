/**
 * Which browser built-ins the page has replaced with its own code: Prototype.js
 * 1.6 replaces `Function.prototype.bind` and adds `Array.prototype.toJSON`,
 * SmartClient replaces `Set` and `Map`. Read from property descriptors only, so
 * no page code runs (O-4). A built-in method has no own `prototype`; a page's
 * `function` has one. `Promise` is not read: Zone.js replaces it on Angular
 * pages without harm. Serialised on its own by `chrome.scripting`, so it may
 * use nothing from this module.
 */
export interface PageBuiltIns {
  replaced: string[];
  /** `window.Prototype.Version`, when Prototype.js is on the page. */
  prototypeJs?: string;
}

export function readBuiltInsInPage(): PageBuiltIns {
  const own = (obj: unknown, key: string | symbol): unknown => {
    if ((typeof obj !== "object" && typeof obj !== "function") || !obj) {
      return undefined;
    }
    const descriptor = Object.getOwnPropertyDescriptor(obj, key);
    return descriptor && "value" in descriptor ? descriptor.value : undefined;
  };
  const pageWritten = (fn: unknown) =>
    typeof fn === "function" &&
    Object.getOwnPropertyDescriptor(fn, "prototype") !== undefined;
  const replaced: string[] = [];
  const methods: Array<[string, string[]]> = [
    ["Function", ["bind", "call", "apply"]],
    ["Array", ["map", "filter", "forEach", "find", "includes", "indexOf"]],
  ];
  for (const [name, keys] of methods) {
    const proto = own(own(window, name), "prototype");
    for (const key of keys) {
      if (pageWritten(own(proto, key)))
        replaced.push(`${name}.prototype.${key}`);
    }
  }
  const statics: Array<[string, string[]]> = [
    ["Array", ["from", "isArray"]],
    ["Object", ["assign", "keys", "entries"]],
    ["JSON", ["stringify", "parse"]],
  ];
  for (const [name, keys] of statics) {
    const holder = own(window, name);
    for (const key of keys) {
      if (pageWritten(own(holder, key))) replaced.push(`${name}.${key}`);
    }
  }
  const collections: Array<[string, string[]]> = [
    ["Set", ["add", "has"]],
    ["Map", ["get", "set"]],
    ["WeakMap", ["get", "set"]],
  ];
  for (const [name, keys] of collections) {
    const proto = own(own(window, name), "prototype");
    if (
      own(proto, Symbol.toStringTag) !== name ||
      keys.some((key) => pageWritten(own(proto, key)))
    ) {
      replaced.push(name);
    }
  }
  const arrayProto = own(own(window, "Array"), "prototype");
  if (arrayProto && Object.getOwnPropertyDescriptor(arrayProto, "toJSON")) {
    replaced.push("Array.prototype.toJSON");
  }
  const version = own(own(window, "Prototype"), "Version");
  return {
    replaced,
    ...(typeof version === "string"
      ? { prototypeJs: version.slice(0, 32) }
      : {}),
  };
}
