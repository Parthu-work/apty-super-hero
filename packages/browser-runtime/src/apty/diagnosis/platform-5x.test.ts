import { describe, expect, it } from "vitest";
import { replacedBuiltInFindings } from "./platform-5x";

describe("replacedBuiltInFindings", () => {
  const builtIns = {
    replaced: ["Function.prototype.bind", "Array.prototype.toJSON"],
    prototypeJs: "1.6.0.3",
  };

  it("lists the replaced built-ins as a possible cause when the widget is not on the page", () => {
    const [found] = replacedBuiltInFindings({ builtIns, widgetPresent: false });
    expect(found).toMatchObject({
      ruleId: "LD5-ENV-01",
      group: "Load",
      status: "unknown",
      candidate: true,
      label:
        "The page replaces Function.prototype.bind, Array.prototype.toJSON (Prototype.js 1.6.0.3)",
    });
  });

  it("only informs when the widget started anyway", () => {
    const [found] = replacedBuiltInFindings({ builtIns, widgetPresent: true });
    expect(found).toMatchObject({ status: "info" });
    expect(found?.candidate).toBeUndefined();
  });

  it("adds no row for a page that keeps the built-ins", () => {
    expect(replacedBuiltInFindings({ builtIns: { replaced: [] } })).toEqual([]);
  });
});
