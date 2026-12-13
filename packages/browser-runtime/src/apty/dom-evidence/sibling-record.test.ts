import { describe, expect, it } from "vitest";
import { hasRecordSegment, pickSiblingRecordUrl } from "./sibling-record.js";

const ORDER = "https://app.test/orders/:id";

describe("pickSiblingRecordUrl", () => {
  const discovered = [
    "https://app.test/orders/90",
    "https://app.test/orders/123#notes",
    "https://app.test/orders/123",
    "https://app.test/customers/7",
    "https://app.test/orders/100",
    "https://app.test/orders/new",
  ];

  it("picks the lowest other record of the same template in code-unit order", () => {
    expect(
      pickSiblingRecordUrl("https://app.test/orders/123", ORDER, discovered),
    ).toBe("https://app.test/orders/100");
  });

  it("gives the same pick whatever order the URLs were discovered in", () => {
    const picks = [discovered, [...discovered].reverse()].map((urls) =>
      pickSiblingRecordUrl("https://app.test/orders/123", ORDER, urls),
    );

    expect(picks[0]).toBe(picks[1]);
  });

  it("never picks the state's own record, even under another fragment", () => {
    expect(
      pickSiblingRecordUrl("https://app.test/orders/123", ORDER, [
        "https://app.test/orders/123",
        "https://app.test/orders/123#notes",
      ]),
    ).toBeNull();
  });

  it("compares code units, not locale order", () => {
    expect(
      pickSiblingRecordUrl(
        "https://app.test/#/orders/1",
        "https://app.test/#/orders/:id",
        [
          "https://app.test/#/orders/b0000000a",
          "https://app.test/#/orders/B0000000A",
        ],
      ),
    ).toBe("https://app.test/#/orders/B0000000A");
  });

  it("handles tenant segments", () => {
    expect(
      pickSiblingRecordUrl(
        "https://app.test/ACME0000000000AB_TRN/home",
        "https://app.test/:tenant/home",
        ["https://app.test/BETA0000000000AB_TRN/home"],
      ),
    ).toBe("https://app.test/BETA0000000000AB_TRN/home");
  });

  it("returns null for a template without a record segment", () => {
    expect(
      pickSiblingRecordUrl(
        "https://app.test/orders/new",
        "https://app.test/orders/new",
        ["https://app.test/orders/new?x=1", "https://app.test/orders/5"],
      ),
    ).toBeNull();
  });
});

describe("hasRecordSegment", () => {
  it.each([
    [ORDER, true],
    ["https://app.test/orders?id=:id", true],
    ["https://app.test/#/orders/:id/lines", true],
    ["https://app.test/:tenant/home", true],
    ["https://app.test/orders/:identity", false],
    ["https://app.test/orders", false],
  ])("%s → %s", (template, expected) => {
    expect(hasRecordSegment(template)).toBe(expected);
  });
});
