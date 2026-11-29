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
          page: { mode },
          now: 0,
        } as never)
        .rows.map((r) => r.ruleId);
    expect(run("extension")).toEqual(["SCR-14"]);
    expect(run("injected")).toEqual(["SCR-OK"]);
  });
});
