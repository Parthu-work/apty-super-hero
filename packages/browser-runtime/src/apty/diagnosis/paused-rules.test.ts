import type { OrgPolicyState } from "@apty/agent-core";
import { afterEach, describe, expect, it } from "vitest";
import {
  resetOrgPolicyForTests,
  setOrgPolicySource,
} from "../../runtime/org-policy.js";
import { diagnoseContentNotVisible } from "./content-not-visible.js";
import { capture, evidenceFrom } from "./diagnosis-test-utils.js";
import { withPausedRules } from "./paused-rules.js";
import { runPack, transcriptOf } from "./responder.js";

const paused = (...disabledRules: string[]): OrgPolicyState => ({
  kind: "active",
  policy: { disabledRules },
});
const hidden = () =>
  diagnoseContentNotVisible(evidenceFrom(capture()), "workflow", "Take a tour");

afterEach(resetOrgPolicyForTests);

describe("withPausedRules", () => {
  it("names no cause when the only one is paused, and says what to collect", () => {
    const result = hidden();
    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["CNV-03"]);
    const out = withPausedRules(result, paused("CNV-03"));
    expect(out.verdict).toMatchObject({
      status: "no_cause_in_data",
      causes: [],
      nextCheck: "sendSupport",
    });
    expect(out.verdict.headline).toMatch(/^This check is paused; collect: /);
    expect(out.gates.find((g) => g.ruleId === "CNV-03")).toMatchObject({
      status: "unknown",
      reason: "rulePaused",
      evidence: [],
    });
  });

  it("leaves a cause of another rule, and a result with no paused rule as it is", () => {
    const result = hidden();
    expect(
      withPausedRules(result, paused("CNV-02")).verdict.causes[0]?.ruleId,
    ).toBe("CNV-03");
    expect(withPausedRules(result, paused("AN4-A4-11"))).toBe(result);
    expect(withPausedRules(result, { kind: "none" })).toBe(result);
  });
});

describe("runPack under the policy", () => {
  it("applies the managed policy's paused rules to what the model reads", async () => {
    setOrgPolicySource({
      read: async () => ({ disabledRules: ["CNV-03"] }),
      watch: () => () => {},
    });
    const result = await runPack(
      { packId: "content-not-visible", kind: "workflow", query: "Take a tour" },
      undefined,
      {
        pageUrl: async () => undefined,
        pageConsole: async () => undefined,
        probeElement: async () => ({ ok: false, reason: "no_page" }) as never,
        domHealth: async () => undefined,
        files: async () => ({
          ...evidenceFrom(capture()),
          playerRelease: "5.2.5",
        }),
      },
    );
    expect(result.verdict.causes).toEqual([]);
    expect(result.playerRelease).toBe("5.2.5");
    expect(transcriptOf(result)).toContain("This check is paused");
  });
});
