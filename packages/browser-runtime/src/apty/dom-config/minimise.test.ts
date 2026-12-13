import { describe, expect, it } from "vitest";
import { capture, page, profile, run, values } from "./__tests__/fixtures";
import { pmdCapture } from "./__tests__/pmd-fixture";
import { buildDomConfigReport } from "./build-report";
import { minimiseCapture, standInOf } from "./minimise";
import { isMinimisedToken } from "./value-lens";

const EMAIL = "jane.doe@example.com";
const NAME = "Jane Doe";
const LONG = `${"segment-".repeat(70)}tail`;

/** Values that exercise every feature the buckets read: PII, records, queries, skeletons, caps. */
function trickyPage() {
  const shared = {
    title: values(`Contact ${EMAIL}`, "Save"),
    "data-owner": values(
      "jane.doe42@example.com",
      "Call Jane +1 (555) 123-4567",
    ),
    "aria-label": values(NAME, "Close dialog"),
    "data-guid": values("rec 3f2504e0-4f89-11d3-9a0c-0305e82c3301"),
    "data-when": values("Updated 2026-10-22T10:15 by Ann"),
    "data-long": values(LONG),
    style: values("z-index: 2147483647; color: red", "width: 120px"),
    class: values("RptTable header", "tether-element-attached-top a b"),
  };
  const before = profile({
    ...shared,
    id: values("row-12345", "form:j_idt12:Jane Doe field", "main"),
    href: values(
      "/orders/view?orderId=abc&session=Xy Z",
      "https://app.example.com:8443/a b/c",
      "/help?topic=Pay%20now",
    ),
    "data-row": values("Order for Jane Doe 3", "Order for Bob Lee 4"),
  });
  const after = profile({
    ...shared,
    id: values("row-12346", "form:j_idt13:Jane Doe field", "main"),
    href: values(
      "/orders/view?orderId=abd&session=Xy Z",
      "https://app.example.com:8443/a b/c",
      "/help?topic=Pay%20now",
    ),
    "data-row": values("Order for Jane Doe 5", "Order for Bob Lee 6"),
  });
  return page("tricky", [
    run("initial", before, { capturedAt: "2026-10-22" }),
    run("after-reload", after, { capturedAt: "2026-10-23" }),
  ]);
}

function rawCapture() {
  const pmd = pmdCapture();
  return capture([...pmd.pages, trickyPage()], pmd.applicationName);
}

function ruleOutput(report: ReturnType<typeof buildDomConfigReport>) {
  const {
    rules,
    rejectedRules,
    manualReview,
    coveredByDefaults,
    attributePriority,
    shadowDom,
    debounce,
    ignoreEvents,
    maxZIndex,
  } = report;
  return JSON.stringify({
    rules,
    rejectedRules,
    manualReview,
    coveredByDefaults,
    attributePriority,
    shadowDom,
    debounce,
    ignoreEvents,
    maxZIndex,
  });
}

describe("minimiseCapture (D-DR8)", () => {
  it("stores no email from a title and no name from an aria-label, anywhere", () => {
    const kept = JSON.stringify(minimiseCapture(rawCapture(), { salt: "s1" }));
    expect(kept).not.toContain(EMAIL);
    expect(kept).not.toContain("jane.doe");
    expect(kept).not.toContain(NAME);
    expect(kept).not.toContain("Jane");
    expect(kept).not.toContain("Bob Lee");
    expect(kept).not.toContain("example.com");
    expect(kept).not.toContain("doe");
  });

  it("gives byte-identical rules and settings to the raw capture", () => {
    const raw = rawCapture();
    const kept = minimiseCapture(raw, { salt: "s1" });
    expect(ruleOutput(buildDomConfigReport(kept))).toBe(
      ruleOutput(buildDomConfigReport(raw)),
    );
  });

  it("keeps identifier-shaped values and replaces the rest with salted tokens", () => {
    const kept = minimiseCapture(rawCapture(), { salt: "s1" });
    const tricky = kept.pages.find((p) => p.pageId === "tricky")!;
    const attributes = tricky.runs[0]!.profile.attributes;
    expect(Object.keys(attributes.title!)).toContain("Save");
    expect(Object.keys(attributes.id!)).toContain("main");
    const tokens = Object.keys(attributes.title!).filter(isMinimisedToken);
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatch(/^#h:[0-9a-f]+:pii$/);
    expect(Object.keys(attributes.class!)).toContain("RptTable header");
  });

  it("is deterministic in its salt and keeps a capture's first salt when minimised again", () => {
    const once = minimiseCapture(rawCapture(), { salt: "s1" });
    expect(minimiseCapture(rawCapture(), { salt: "s1" })).toEqual(once);
    expect(minimiseCapture(once, { salt: "s2" })).toEqual(once);
    const other = minimiseCapture(rawCapture(), { salt: "s2" });
    expect(Object.keys(other.minimised!.values)).not.toEqual(
      Object.keys(once.minimised!.values),
    );
  });

  it("minimises a run added later with the capture's salt, so its values pair with the kept runs", () => {
    const raw = rawCapture();
    const tricky = raw.pages.at(-1)!;
    const kept = minimiseCapture(
      { ...raw, pages: [{ ...tricky, runs: [tricky.runs[0]!] }] },
      { salt: "s1" },
    );
    const grown = minimiseCapture(
      {
        ...kept,
        pages: [
          {
            ...kept.pages[0]!,
            runs: [...kept.pages[0]!.runs, tricky.runs[1]!],
          },
        ],
      },
      { salt: "other" },
    );
    const whole = minimiseCapture({ ...raw, pages: [tricky] }, { salt: "s1" });
    expect(ruleOutput(buildDomConfigReport(grown))).toBe(
      ruleOutput(buildDomConfigReport(whole)),
    );
  });
});

describe("standInOf", () => {
  it("keeps digit-run lengths, identifier-shaped pieces and query names; masks letters by class", () => {
    expect(standInOf("row-12345")).toBe("row-00000");
    expect(standInOf("jane.doe42@example.com")).toBe("xaxa.axa00@axaxxxa.axx");
    expect(standInOf("Call Jane +1 (555) 123-4567")).toBe(
      "Aaxx Xaxa +0 (000) 000-0000",
    );
    expect(standInOf("https://jane:pw@jane-doe.example.com/a")).toBe(
      "xxxxx://xaxa:xx@xaxa-axa.axaxxxa.axx/a",
    );
    expect(standInOf("Jane Doe 3")).toBe("Xaxa Axa 0");
    expect(standInOf("/a b?sessionId=xyz q&n=1")).toBe(
      "/a a?sessionId=xxx x&n=0",
    );
  });
});
