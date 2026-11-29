import { describe, expect, it } from "vitest";
import type { ClientEvidence, LoadedFile } from "../diagnosis/types";
import { scripts4x, scripts5x } from "./scripts-group";

const evidence = (...files: LoadedFile[]): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: Object.fromEntries(files.map((f) => [f.name, f])),
});

describe("the Scripts group", () => {
  it("asks for the rule files, and the item's steps for a launch or step symptom", () => {
    expect(scripts5x.files("5.x", "S-LIST", { itemId: "w" })).toEqual([
      "rule.json",
    ]);
    expect(scripts5x.files("5.x", "S-STEP", { itemId: "w" })).toEqual([
      "rule.json",
      "workflow-w.json",
    ]);
    expect(scripts4x.files("4.x", "S-LAUNCH", { itemId: "12" })).toEqual([
      "rules.json",
      "segment-js.js",
      "custom-css.css",
      "activities.json",
      "flow-12.json",
    ]);
    expect(scripts4x.files("5.x", "S-LIST")).toEqual([]);
  });

  it("names each script by owner and field, with its problem as an issue, and never prints it", () => {
    const out = scripts5x.run({
      evidence: evidence({
        name: "rule.json",
        status: "ok",
        json: [
          {
            id: "r1",
            name: "Is manager",
            definition: {
              type: "condition",
              left: {
                kind: "var",
                source: "customScript",
                key: "return window.user.isManager",
              },
            },
          },
        ],
      }),
      symptoms: ["S-LIST"],
      now: 0,
    });
    expect(out.rows).toMatchObject([
      { group: "Scripts", status: "fail", ruleId: "SCR-06", version: "5.x" },
    ]);
    expect(out.causes).toMatchObject([{ ruleId: "SCR-06", kind: "issue" }]);
    expect(JSON.stringify(out)).not.toContain("isManager");
  });

  it("reads 4.x segment-js.js by the page's mode", () => {
    const run = (mode: "extension" | "injected") =>
      scripts4x
        .run({
          evidence: evidence({
            name: "segment-js.js",
            status: "ok",
            text: "return () => 1",
          }),
          symptoms: ["S-LIST"],
          // A known CSP that allows everything, so only the script's own rows show.
          page: {
            mode,
            cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
          },
          now: 0,
        } as never)
        .rows.map((r) => r.ruleId);
    expect(run("extension")).toEqual(["SCR-14"]);
    expect(run("injected")).toEqual(["SCR-OK"]);
  });

  it("SCR-12: fails where the page CSP blocks what the 4.x script type needs, passes where it allows it, and is ? with no CSP", () => {
    const files = evidence(
      { name: "segment-js.js", status: "ok", text: "return { a: 1 }" },
      { name: "custom-css.css", status: "ok", text: "a { color: red }" },
      {
        name: "rules.json",
        status: "ok",
        json: [
          {
            id: 1,
            name: "VIP",
            ruleContextPool: {
              customScriptPool: { k: { script: "return true" } },
            },
          },
        ],
      },
    );
    const csp = (
      mode: "extension" | "injected",
      cspAllows?: Record<string, boolean>,
    ) =>
      scripts4x
        .run({
          evidence: files,
          symptoms: ["S-LIST"],
          page: { mode, ...(cspAllows ? { cspAllows } : {}) },
          now: 0,
        } as never)
        .rows.filter((r) => r.ruleId === "SCR-12")
        .map((r) => r.status);
    const blocked = { eval: false, inlineScript: false, inlineStyle: false };
    const open = { eval: true, inlineScript: true, inlineStyle: true };
    expect(csp("extension", blocked)).toEqual(["fail", "fail"]);
    expect(csp("injected", blocked)).toEqual(["fail", "fail"]);
    expect(csp("extension", open)).toEqual([]);
    expect(csp("injected", open)).toEqual([]);
    expect(csp("extension")).toEqual(["unknown", "unknown"]);
  });

  it("SCR-10: fails for a key a rule or the user ID reads that the page's augmentation lacks, passes when present", () => {
    const files = evidence(
      {
        name: "rule.json",
        status: "ok",
        json: [
          {
            id: "r1",
            name: "Is VIP",
            definition: {
              type: "condition",
              left: { kind: "var", source: "augmentation", key: "tier.level" },
            },
          },
        ],
      },
      {
        name: "app-data.json",
        status: "ok",
        json: {
          config: {
            userIdentificationConfig: {
              type: "Augmentation",
              value: "employee",
            },
          },
        },
      },
    );
    const run = (page: Record<string, unknown>) =>
      scripts5x
        .run({ evidence: files, symptoms: ["S-LIST"], page, now: 0 } as never)
        .rows.filter((r) => r.ruleId === "SCR-10")
        .map((r) => [r.status, r.label]);
    expect(
      run({ augmentation: { state: "keys", keys: ["employee"] } }),
    ).toEqual([["fail", 'Augmentation key "tier" is missing on this page']]);
    expect(
      run({ augmentation: { state: "keys", keys: ["tier", "employee"] } }),
    ).toEqual([]);
    expect(
      run({ augmentation: { state: "absent" }, widgetPresent: true }).map(
        (r) => r[0],
      ),
    ).toEqual(["fail", "fail", "info"]);
    expect(
      run({ augmentation: { state: "unreadable" } }).map((r) => r[0]),
    ).toEqual(["unknown"]);
    expect(run({})).toEqual([]);
  });
});
