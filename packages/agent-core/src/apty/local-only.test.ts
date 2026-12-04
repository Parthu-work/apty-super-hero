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
