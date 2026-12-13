import type { ElementRecord } from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import type { RunType } from "../dom-evidence/run-types";
import { analyze, profile, run, values } from "./__tests__/fixtures";
import { classifyPage, elementObservedChanges, recordKindOf } from "./classify";
import { diffPageRuns } from "./diff-runs";
import { flattenRun } from "./flatten";
import { generateRules } from "./generate-rules";
import { noisePolicy } from "./noise";

function twoRuns(
  first: Record<string, Record<string, number>>,
  second: Record<string, Record<string, number>> = first,
) {
  return analyze([
    run("initial", profile(first)),
    run("after-reload", profile(second)),
  ]);
}

type Attrs = Record<string, Record<string, number>>;

interface PageSetup {
  runs: Attrs[];
  runTypes?: RunType[];
  elementChanges?: Map<string, Set<string>>;
}

const LABELS = ["initial", "after-reload", "repeat"] as const;

function classified({ runs, runTypes, elementChanges }: PageSetup) {
  const policy = noisePolicy();
  const flats = runs.map((attrs, i) =>
    flattenRun(
      run(LABELS[Math.min(i, 2)]!, profile(attrs), {
        ...(runTypes?.[i] ? { runType: runTypes[i] } : {}),
      }),
      policy,
    ),
  );
  const page = classifyPage(
    "p1",
    "p1",
    flats,
    diffPageRuns(flats, policy),
    policy,
    undefined,
    elementChanges ? { elementChanges } : {},
  );
  const item = (name: string, value: string) =>
    page.items.find((i) => i.name === name && i.value === value);
  return { page, item, bucketOf: (n: string, v: string) => item(n, v)?.bucket };
}

const once = (attrs: Attrs): PageSetup => ({ runs: [attrs] });
const twice = (attrs: Attrs, second: Attrs = attrs): PageSetup => ({
  runs: [attrs, second],
});
const GUID = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";

describe("classifyPage: bucket precedence (design 5.1, first match wins)", () => {
  it.each<[string, PageSetup, string, string, string]>([
    [
      "noise outranks a change",
      twice({ class: values("apty-widget-frame") }, {}),
      "class",
      "apty-widget-frame",
      "noise",
    ],
    [
      "Apty's defaults outrank a change",
      twice({ id: values("provCheck_1009116120") }, {}),
      "id",
      "provCheck_1009116120",
      "covered-by-defaults",
    ],
    [
      "an element-level change outranks a value present in every run",
      {
        ...twice({ "data-state": values("open", "closed") }),
        elementChanges: new Map([["data-state", new Set(["open", "closed"])]]),
      },
      "data-state",
      "open",
      "element-observed-change",
    ],
    [
      "a set-level change outranks a PII shape",
      twice(
        { title: values("555-123-4567") },
        { title: values("555-123-9999") },
      ),
      "title",
      "555-123-4567",
      "set-observed-change",
    ],
    [
      "verified stable outranks a build-hash shape",
      twice({ class: values("css-1a2b3c") }),
      "class",
      "css-1a2b3c",
      "verified-stable",
    ],
    [
      "verified stable outranks a digit pattern",
      twice({ class: values("col-md-6", "col-md-4") }),
      "class",
      "col-md-6",
      "verified-stable",
    ],
    [
      "verified stable outranks a state attribute",
      twice({ "aria-expanded": values("false") }),
      "aria-expanded",
      "false",
      "verified-stable",
    ],
    [
      "verified stable outranks a GUID",
      twice({ "data-key": values(GUID) }),
      "data-key",
      GUID,
      "verified-stable",
    ],
    [
      "a counter seen unchanged in one build's reloads is only predicted",
      twice({ "data-view-id": values("ember123") }),
      "data-view-id",
      "ember123",
      "predicted-dynamic",
    ],
    [
      "a counter seen unchanged in a new session is verified",
      {
        runs: [
          { "data-view-id": values("ember123") },
          { "data-view-id": values("ember123") },
        ],
        runTypes: ["initial", "new-session"],
      },
      "data-view-id",
      "ember123",
      "verified-stable",
    ],
    [
      "an unverified build hash is predicted dynamic, before its digit pattern",
      once({ class: values("css-1a2b3c", "css-9z8y7x") }),
      "class",
      "css-1a2b3c",
      "predicted-dynamic",
    ],
    [
      "digit patterns no run verified",
      once({ id: values("step1", "step2") }),
      "id",
      "step1",
      "pattern",
    ],
    [
      "a record in any attribute, not only URLs and data-*",
      once({ title: values(`order ${GUID}`) }),
      "title",
      `order ${GUID}`,
      "record-specific",
    ],
    [
      "a state attribute no run verified",
      once({ "aria-expanded": values("true") }),
      "aria-expanded",
      "true",
      "state-driven",
    ],
    [
      "a state class no run verified",
      once({ class: values("ui-state-active") }),
      "class",
      "ui-state-active",
      "state-driven",
    ],
    [
      "a layout attribute no run verified",
      once({ width: values("100%") }),
      "width",
      "100%",
      "layout-only",
    ],
    [
      "a PII value",
      once({ title: values("jane.doe@example.com") }),
      "title",
      "jane.doe@example.com",
      "pii",
    ],
    [
      "a PII value is never kept as verified stable",
      twice({ title: values("jane.doe@example.com") }),
      "title",
      "jane.doe@example.com",
      "pii",
    ],
    [
      "a record number (5+ digits, PII-shaped) is never verified stable",
      twice({ href: values("/patients/1234567/chart") }),
      "href",
      "/patients/1234567/chart",
      "record-specific",
    ],
    [
      "everything else",
      once({ id: values("home-table") }),
      "id",
      "home-table",
      "stable",
    ],
    [
      "aria-label is identity, not state (B18)",
      once({ "aria-label": values("Save") }),
      "aria-label",
      "Save",
      "stable",
    ],
  ])("%s", (_name, setup, name, value, bucket) => {
    expect(classified(setup).bucketOf(name, value)).toBe(bucket);
  });

  it("keeps a name-shaped generated attribute a pattern even when its value is unchanged", () => {
    const { item } = classified(
      twice({ "_ngcontent-ng-c2000688275": values("") }),
    );
    expect(item("_ngcontent-ng-c2000688275", "")).toMatchObject({
      bucket: "pattern",
      namePattern: true,
    });
  });

  it("records the counter's runs and the shape that predicted it", () => {
    const { item } = classified(twice({ "data-view-id": values("ember123") }));
    expect(item("data-view-id", "ember123")).toMatchObject({
      frameworkCounter: true,
      verifiedRuns: ["initial", "after-reload"],
      dynamicShape: { id: "ember", tag: "counter" },
    });
  });

  it("names the query parameter that changed for the same link", () => {
    const { page } = classified(
      twice(
        { href: values("/visits?visitDate=10/22/2026&tab=open") },
        { href: values("/visits?visitDate=10/23/2026&tab=open") },
      ),
    );
    expect(page.items.map((i) => i.changedParams)).toEqual([
      ["visitDate"],
      ["visitDate"],
    ]);
  });

  it("marks a value verified only when every compared run had it, and a repeat proves nothing new", () => {
    expect(classified(once({ id: values("a") })).item("id", "a")).toMatchObject(
      { bucket: "stable", verified: false },
    );
    expect(
      classified(twice({ id: values("a") })).item("id", "a"),
    ).toMatchObject({ bucket: "verified-stable", verified: true });
    expect(
      classified(twice({ id: values("a") }, { id: values("b") })).item(
        "id",
        "a",
      )?.bucket,
    ).toBe("set-observed-change");
  });

  it("reads element-level evidence through the elementConfirmed names of fingerprinted runs", () => {
    const fingerprinted = (value: string) =>
      run(
        "initial",
        profile(
          { "data-state": values(value) },
          {
            elementFingerprints: [
              { fingerprint: "f1", attributeHashes: { "data-state": value } },
            ],
          },
        ),
      );
    const policy = noisePolicy();
    const flats = [fingerprinted("open"), fingerprinted("closed")].map((r) =>
      flattenRun(r, policy),
    );
    const page = classifyPage(
      "p1",
      "p1",
      flats,
      diffPageRuns(flats, policy),
      policy,
    );
    expect(page.items.map((i) => i.bucket)).toEqual([
      "element-observed-change",
      "element-observed-change",
    ]);
  });
});

describe("elementObservedChanges", () => {
  const record = (key: string, ordinal: number, attrs: [string, string][]) =>
    ({
      key,
      group: { id: key, size: 1, ordinal },
      attributes: attrs.map(([name, value]) => ({ name, value })),
    }) as unknown as ElementRecord;

  it("pairs elements by correlation key and ordinal, class by token, across an independent run", () => {
    const changes = elementObservedChanges([
      {
        runType: "initial",
        records: [
          record("k1", 0, [
            ["id", ":r1:"],
            ["class", "MuiButton css-aaa111"],
          ]),
          record("k2", 0, [["id", "keep"]]),
        ],
      },
      {
        runType: "fresh-document",
        records: [
          record("k1", 0, [
            ["id", ":r7:"],
            ["class", "MuiButton css-aaa111"],
          ]),
          record("k2", 0, [["id", "keep"]]),
          record("k3", 0, [["id", "new"]]),
        ],
      },
    ]);
    expect(changes).toEqual(new Map([["id", new Set([":r1:", ":r7:"])]]));
  });

  it("takes no evidence from a repeat or from two initial runs", () => {
    const runs = (types: RunType[]) =>
      elementObservedChanges(
        types.map((runType, i) => ({
          runType,
          records: [record("k1", 0, [["id", `v${i}`]])],
        })),
      );
    expect(runs(["initial", "repeat"]).size).toBe(0);
    expect(runs(["initial", "initial"]).size).toBe(0);
    expect(runs(["fresh-document", "sibling-record"]).size).toBe(1);
  });
});

describe("recordKindOf", () => {
  it("recognises record numbers, GUIDs, timestamps and long hex ids", () => {
    expect(recordKindOf("/p/12345")).toBe("digits");
    expect(recordKindOf("3f2504e0-4f89-11d3-9a0c-0305e82c3301")).toBe("guid");
    expect(recordKindOf("at=2026-10-23T10:15")).toBe("timestamp");
    expect(recordKindOf("doc-a1b2c3d4e5f6a7b8c9")).toBe("hex");
    expect(recordKindOf("/p/1234")).toBeNull();
  });

  it("does not read a port as a record number, and still finds one in the same URL", () => {
    expect(recordKindOf("http://localhost:49321/frame.html")).toBeNull();
    expect(recordKindOf("http://[::1]:49321/frame.html")).toBeNull();
    expect(recordKindOf("open http://localhost:49321 first")).toBeNull();
    expect(recordKindOf("https://docs.example.test:49321/viewer/1234567")).toBe(
      "digits",
    );
    expect(recordKindOf("/patients/49321")).toBe("digits");
  });
});

describe("a frame src with a port", () => {
  it("is stable, not a record or a PII value, and gives no rule; a record id beside it still does", () => {
    const page = twoRuns({
      src: values("http://localhost:49321/frame.html"),
      href: values("/patients/1234567/chart"),
    });
    expect(page.bucketOf("src", "http://localhost:49321/frame.html")).toBe(
      "verified-stable",
    );
    expect(page.classified.items.find((i) => i.name === "src")?.pii).toBeNull();
    expect(page.bucketOf("href", "/patients/1234567/chart")).toBe(
      "record-specific",
    );
    const { rules } = generateRules([page.classified]);
    expect(rules.map((r) => r.conditions[0]?.attribute)).toEqual(["href"]);
  });
  it("marks a pattern-shaped value seen in every run as verified stable, never pattern (B13)", () => {
    const { classified, bucketOf } = twoRuns({
      class: values("col-md-6", "col-md-4"),
      id: values("step1", "step2"),
      "data-view-id": values("ember123"),
    });
    expect(bucketOf("class", "col-md-6")).toBe("verified-stable");
    expect(bucketOf("id", "step1")).toBe("verified-stable");
    expect(
      classified.items.find((i) => i.value === "step1")?.patternShape,
    ).toBe(true);
    expect(bucketOf("data-view-id", "ember123")).toBe("predicted-dynamic");
    expect(
      classified.items.find((i) => i.value === "ember123")?.verifiedRuns,
    ).toEqual(["initial", "after-reload"]);
  });
});
