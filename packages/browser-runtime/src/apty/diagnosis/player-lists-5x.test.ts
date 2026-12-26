import { describe, expect, it } from "vitest";
import type { PageInputFacts } from "../probes/page-inputs.js";
import type { DevModePanel } from "../probes/tab-page.js";
import { diagnoseContentNotVisible } from "./content-not-visible";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import { runPlayerLists5x } from "./player-lists-5x.js";
import { withRuleResults } from "./rule-results";
import type { ClientEvidence } from "./types";

const PAGE = "https://crm.example.com/leads/42";
const facts = (role: string, storageBlocked = false) =>
  ({
    page: {
      url: PAGE,
      origin: "https://crm.example.com",
      host: "crm.example.com",
      path: "/leads/42",
      search: "",
      hash: "",
      params: {},
    },
    userAgent: "Chrome/130",
    timezone: "Europe/London",
    window: {},
    localStorage: { role },
    sessionStorage: {},
    cookie: {},
    augmentation: null,
    ...(storageBlocked ? { storageBlocked } : {}),
  }) as PageInputFacts;

const evaluated = (
  role: string,
  panel: Omit<DevModePanel, "devMode"> | undefined,
  storageBlocked?: boolean,
) =>
  withRuleResults(evidenceFrom(capture()), 7, PAGE, {
    readPage: async () => facts(role, storageBlocked),
    regex: { test: async () => "no_match", close: () => {} },
    readPanel: async () => (panel ? { devMode: true, ...panel } : undefined),
  });

const rows = (evidence: ClientEvidence) =>
  runPlayerLists5x({ evidence, symptoms: ["S-LIST"], now: 0 }).rows;
const segmentsGate = (evidence: ClientEvidence) =>
  diagnoseContentNotVisible(evidence, "workflow", "Create a lead").gates.find(
    (g) => g.id === "segments",
  );

describe("the player's connected segments and rules (DV5-01, DV5-02)", () => {
  it("match the Agent's results", async () => {
    const evidence = await evaluated("sales", {
      segments: ["Sales team"],
      rules: ["Sales users"],
    });
    expect(rows(evidence).map((r) => [r.ruleId, r.status])).toEqual([
      ["DV5-01", "pass"],
      ["DV5-02", "pass"],
    ]);
    expect(segmentsGate(evidence)?.status).toBe("pass");
  });

  it("a rule the player decides otherwise is named, and is no definite cause", async () => {
    const evidence = await evaluated("hr", {
      segments: ["Sales team"],
      rules: ["Sales users"],
    });
    const [segments, rules] = rows(evidence);
    expect(segments).toMatchObject({
      status: "unknown",
      evidence: [
        'segment "Sales team": the player says true, the Agent says false',
      ],
    });
    expect(rules?.evidence).toEqual([
      'rule "Sales users": the player says true, the Agent says false',
    ]);
    const gate = segmentsGate(evidence);
    expect(gate?.status).toBe("unknown");
    expect(gate?.evidence.join()).toContain(
      "the player's dev-mode panel says true; the Agent finds it false",
    );
  });

  it("decides a rule the Agent could not, unless the player lists none at all", async () => {
    const listed = await evaluated("sales", { rules: ["Sales users"] }, true);
    expect(segmentsGate(listed)?.status).toBe("pass");
    const none = await evaluated("sales", { rules: [] }, true);
    expect(segmentsGate(none)?.status).toBe("unknown");
    expect(none.ruleEval?.player).toEqual({});
  });

  it("gives no row with the panel closed", async () => {
    expect(rows(await evaluated("sales", undefined))).toEqual([]);
  });
});
