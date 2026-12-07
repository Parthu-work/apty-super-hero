import { describe, expect, it } from "vitest";
import {
  localOnlyValues,
  localOnlyValuesOfText,
  withLocalOnly,
} from "./local-only.js";

describe("local-only screen tokens (owner Q2)", () => {
  const raw = {
    config: { domConfig: { screenTokenFunction: "(doc) => 'a'" } },
    steps: [
      { element: { screenToken: "s-1", selector: "#a" } },
      { element: { screenToken: 7 } },
      { element: { name: "screenToken" } },
    ],
  };

  it("finds every string under a screen token key, with its path", () => {
    expect(localOnlyValues(raw)).toEqual([
      {
        path: ["config", "domConfig", "screenTokenFunction"],
        value: "(doc) => 'a'",
      },
      { path: ["steps", 0, "element", "screenToken"], value: "s-1" },
    ]);
  });

  it("reads none from text that is not JSON or names no token", () => {
    expect(localOnlyValuesOfText('{"screenToken": ')).toEqual([]);
    expect(localOnlyValuesOfText('{"selector": "#a"}')).toEqual([]);
    expect(localOnlyValuesOfText(JSON.stringify(raw))).toHaveLength(2);
  });

  it("puts each value back only where the redaction left a string, on a copy", () => {
    const redacted = {
      config: { domConfig: { screenTokenFunction: "<REDACTED>" } },
      steps: [{ element: { selector: "#a" } }],
    };
    const restored = withLocalOnly(redacted, localOnlyValues(raw));
    expect(restored).toEqual({
      config: { domConfig: { screenTokenFunction: "(doc) => 'a'" } },
      steps: [{ element: { selector: "#a" } }],
    });
    expect(redacted.config.domConfig.screenTokenFunction).toBe("<REDACTED>");
    expect(withLocalOnly(redacted, [])).toBe(redacted);
  });
});

describe("the 4.x session tracker flag kept for D-41 only (owner A3)", () => {
  const flags = {
    widgetSessionTracker: { key: "widgetSessionTracker", note: "t-zq8c" },
    customTabOrder: { status: true },
    nested: { widgetSessionTracker: { status: false } },
  };

  it("keeps the top-level flag whole, whatever its type; nowhere else", () => {
    expect(localOnlyValues(flags)).toEqual([
      {
        path: ["widgetSessionTracker"],
        value: JSON.stringify(flags.widgetSessionTracker),
        json: true,
      },
    ]);
    expect(localOnlyValuesOfText(JSON.stringify(flags))).toHaveLength(1);
  });

  it("puts the flag back as it was where the redaction left a string", () => {
    const redacted = { ...flags, widgetSessionTracker: "<REDACTED>" };
    expect(
      (withLocalOnly(redacted, localOnlyValues(flags)) as typeof flags)
        .widgetSessionTracker,
    ).toEqual(flags.widgetSessionTracker);
  });
});

// CodeQL js/prototype-polluting-assignment: JSON.parse makes "__proto__" an
// own key, so a path can name it.
describe("withLocalOnly and prototype names in a path", () => {
  it("puts nothing back through a __proto__, constructor or prototype step", () => {
    const text =
      '{"__proto__":{"screenToken":"t-1"},"constructor":{"prototype":{"screenToken":"t-2"}},"a":{"screenToken":"t-3"}}';
    const redacted = JSON.parse(
      text.replace(/"t-\d"/g, '"<REDACTED>"'),
    ) as Record<string, unknown>;
    const values = localOnlyValuesOfText(text);
    expect(values.map((v) => v.path)).toEqual([
      ["__proto__", "screenToken"],
      ["constructor", "prototype", "screenToken"],
      ["a", "screenToken"],
    ]);

    const restored = withLocalOnly(redacted, values);

    expect(JSON.stringify(restored)).toBe(
      '{"__proto__":{"screenToken":"<REDACTED>"},"constructor":{"prototype":{"screenToken":"<REDACTED>"}},"a":{"screenToken":"t-3"}}',
    );
    expect(Object.getPrototypeOf(restored)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).screenToken).toBeUndefined();
  });

  it("writes no key named __proto__, even where the redaction left a string", () => {
    const restored = withLocalOnly(JSON.parse('{"__proto__":"<REDACTED>"}'), [
      { path: ["__proto__"], value: '{"polluted":true}', json: true },
    ]) as Record<string, unknown>;
    expect(Object.getPrototypeOf(restored)).toBe(Object.prototype);
    expect(JSON.stringify(restored)).toBe('{"__proto__":"<REDACTED>"}');
  });
});
