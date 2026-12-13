import type { ElementRecord } from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import {
  type ImportedRun,
  matchImportedStates,
  parseImportedRun,
} from "./imported-run.js";

function record(overrides: Partial<ElementRecord> = {}): ElementRecord {
  return {
    key: "top||button||n:1k2j3h|l:main:|h:9x8y|t:",
    keyParts: {
      frameKey: "top",
      hostChain: [],
      tag: "button",
      role: "",
      name: "1k2j3h",
      landmark: "main:",
      heading: "9x8y",
      testAttribute: "",
    },
    frameKey: "top",
    hostChainKeys: [],
    tag: "button",
    type: null,
    role: null,
    attributes: [
      { name: "id", value: "save-btn" },
      { name: "class", value: "btn #h:abc12:text" },
    ],
    ancestors: [{ tag: "main", id: null, stableClasses: ["page"], role: null }],
    reach: {
      shadow: "none",
      inert: false,
      ariaHiddenClickable: false,
      inCanvasOverlay: false,
    },
    visible: true,
    hitTest: null,
    importance: "control",
    group: {
      id: "top||button||n:1k2j3h|l:main:|h:9x8y|t:",
      size: 1,
      ordinal: 0,
    },
    accessibleName: { quality: "good", hash: "1k2j3h" },
    ...overrides,
  };
}

function run(overrides: Partial<ImportedRun> = {}): ImportedRun {
  return {
    schemaVersion: 1,
    runType: "new-session",
    capturedAt: "2026-12-01T09:30:00.000Z",
    states: [
      {
        routeKey: "orders",
        frames: [{ frameKey: "top", records: [record()] }],
      },
      { routeKey: "customers", frames: [] },
    ],
    ...overrides,
  };
}

function errorOf(input: unknown) {
  const result = parseImportedRun(input);
  if (result.ok) throw new Error("expected a rejection");
  return result.error;
}

describe("parseImportedRun", () => {
  it("accepts a well-formed capture file, as text or parsed", () => {
    const value = run();

    expect(parseImportedRun(JSON.stringify(value))).toEqual({
      ok: true,
      value,
    });
    expect(parseImportedRun(value)).toEqual({ ok: true, value });
  });

  it("rejects another schema version", () => {
    expect(errorOf({ ...run(), schemaVersion: 2 })).toMatchObject({
      code: "unsupported-schema",
      path: "run.schemaVersion",
    });
  });

  it.each([
    "schemaVersion",
    "runType",
    "capturedAt",
    "states",
  ])("names the missing top-level field %s", (name) => {
    const value: Record<string, unknown> = { ...run() };
    delete value[name];

    expect(errorOf(value)).toMatchObject({
      code: "missing-field",
      path: `run.${name}`,
    });
  });

  it("names the path of a missing record field", () => {
    const { accessibleName: _dropped, ...partial } = record();
    const value = run({
      states: [
        {
          routeKey: "orders",
          frames: [{ frameKey: "top", records: [partial as ElementRecord] }],
        },
      ],
    });

    expect(errorOf(value)).toEqual({
      code: "missing-field",
      path: "run.states[0].frames[0].records[0].accessibleName",
      message:
        "Missing field run.states[0].frames[0].records[0].accessibleName.",
    });
  });

  it("rejects run types that are not imported and malformed times", () => {
    expect(errorOf(run({ runType: "fresh-document" as never })).path).toBe(
      "run.runType",
    );
    expect(errorOf(run({ capturedAt: "yesterday" })).path).toBe(
      "run.capturedAt",
    );
  });

  it("rejects a record holding a value that was not minimised, without quoting it", () => {
    const value = run({
      states: [
        {
          routeKey: "orders",
          frames: [
            {
              frameKey: "top",
              records: [
                record({
                  attributes: [{ name: "title", value: "jane@example.com" }],
                }),
              ],
            },
          ],
        },
      ],
    });

    const error = errorOf(JSON.stringify(value));

    expect(error.code).toBe("not-minimised");
    expect(error.path).toBe(
      "run.states[0].frames[0].records[0].attributes[0].value",
    );
    expect(error.message).not.toContain("jane");
  });

  it("rejects duplicate states and invalid JSON without echoing the input", () => {
    expect(
      errorOf(
        run({
          states: [
            { routeKey: "a", frames: [] },
            { routeKey: "a", frames: [] },
          ],
        }),
      ).code,
    ).toBe("duplicate-state");
    const invalid = errorOf('{"schemaVersion": 1, "patient": "Jane');
    expect(invalid.code).toBe("invalid-json");
    expect(invalid.message).not.toContain("Jane");
  });

  it("rejects wrong types deep in a record", () => {
    expect(
      errorOf(
        run({
          states: [
            {
              routeKey: "o",
              frames: [
                {
                  frameKey: "top",
                  records: [record({ importance: "vital" as never })],
                },
              ],
            },
          ],
        }),
      ).path,
    ).toBe("run.states[0].frames[0].records[0].importance");
    expect(
      errorOf(
        run({
          states: [
            {
              routeKey: "o",
              frames: [
                {
                  frameKey: "top",
                  records: [record({ hitTest: { points: -1, reached: 0 } })],
                },
              ],
            },
          ],
        }),
      ).path,
    ).toBe("run.states[0].frames[0].records[0].hitTest.points");
  });
});

describe("matchImportedStates", () => {
  it("pairs states by route key in the audit's order and reports both leftovers", () => {
    const imported = run({
      states: [
        { routeKey: "orders", frames: [] },
        { routeKey: "settings", frames: [] },
        { routeKey: "customers", frames: [] },
      ],
    });

    const match = matchImportedStates(imported, [
      "customers",
      "orders",
      "reports",
    ]);

    expect(match.matched.map((m) => m.routeKey)).toEqual([
      "customers",
      "orders",
    ]);
    expect(match.unmatched.map((s) => s.routeKey)).toEqual(["settings"]);
    expect(match.missing).toEqual(["reports"]);
  });
});
