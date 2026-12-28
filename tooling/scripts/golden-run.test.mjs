import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CASES } from "../golden/cases.mjs";
import { ask, loadEngine } from "../golden/engine.mjs";
import { scoreAnswer, summarize, worstOf } from "../golden/score.mjs";
import { runGolden, tableOf, worldOf } from "./golden-run.mjs";

const source = (path) =>
  readFileSync(
    fileURLToPath(new URL(`../../packages/${path}`, import.meta.url)),
    "utf8",
  );
const RULE_LABELS = source("agent-core/src/apty/coverage/rule-labels.ts");
const PAGE_READERS = source("browser-runtime/src/apty/probes/page-readers.ts");
const ready = CASES.filter((c) => !c.needs);

describe("the golden cases", () => {
  it("are at least 60, with at least 25 for each Apty version", () => {
    assert.ok(ready.length >= 60);
    for (const version of ["4.x", "5.x"]) {
      assert.ok(ready.filter((c) => c.version === version).length >= 25);
    }
  });

  it("have a unique id that names the version, two wordings and a checkable answer", () => {
    assert.equal(new Set(CASES.map((c) => c.id)).size, CASES.length);
    for (const c of CASES) {
      assert.match(c.id, /^[45]x-[a-z0-9.-]+$/);
      assert.equal(c.id[0], c.version[0], c.id);
      assert.ok(new Set(c.wordings).size >= 2, c.id);
      assert.ok(c.family && c.expect.route, c.id);
      assert.ok((c.pageIds ?? []).every((id) => /^\d{10}$/.test(id)));
      assert.equal(
        c.expect.ruleId === undefined,
        c.expect.status === undefined,
      );
      if (c.needs) assert.match(c.needs, /^PR\d$/);
    }
  });

  it("expect only rules the Agent has", () => {
    for (const { id, expect } of CASES) {
      for (const rule of [expect.ruleId, ...(expect.also ?? [])]) {
        if (rule) assert.ok(RULE_LABELS.includes(`"${rule}"`), `${id} ${rule}`);
      }
    }
  });

  it("are about items the player keeps, but where the drop is the fault", async () => {
    const { withSchemaDrops } = await loadEngine();
    const dropped = ready.flatMap((c) => {
      const world = worldOf(c);
      const read = withSchemaDrops({
        connection: { ok: true },
        observedNames: Object.keys(world.files),
        replayVersion: world.version,
        files: Object.fromEntries(
          Object.entries(world.files)
            .filter(([, json]) => typeof json === "object" && !json.$status)
            .map(([name, json]) => [name, { name, status: "ok", json }]),
        ),
      });
      return Object.values(read.files).some(
        (f) => f.dropped || f.wholeFileRejected,
      )
        ? [c.id]
        : [];
    });
    assert.deepEqual(dropped, [
      "4x-flow-without-steps",
      "4x-onboarding-no-items",
      "5x-migrated-step-not-valid",
      "5x-migrated-step-not-valid-on-launch",
    ]);
  });

  it("describe the page only by what the product reads from it", () => {
    const presence = /export interface PagePresence \{([\s\S]*?)\n\}/.exec(
      PAGE_READERS,
    )?.[1];
    const read = [...presence.matchAll(/^ {2}(\w+)\??:/gm)].map(
      ([, key]) => key,
    );
    assert.ok(read.includes("widgetHosts"));
    assert.deepEqual(
      ready.filter((c) =>
        Object.keys(worldOf(c).presence ?? {}).some((k) => !read.includes(k)),
      ),
      [],
    );
  });

  it("name no host but the reserved ones, Apty's public AI host and a video site", () => {
    const hosts = ready.flatMap((c) =>
      [
        ...`${JSON.stringify(worldOf(c))} ${c.wordings.join(" ")}`.matchAll(
          /https?:\/\/([a-z0-9.-]+)/g,
        ),
      ].map(([, host]) => host),
    );
    assert.deepEqual(
      [...new Set(hosts)].filter(
        (h) => !/(^|\.)(example\.(com|net)|invalid)$/.test(h),
      ),
      ["api.app.apty.ai", "www.youtube.com"],
    );
  });
});

describe("the answers to the golden cases", () => {
  const answers = new Map();
  before(async () => {
    for (const c of ready) {
      const world = worldOf(c);
      answers.set(c, await ask(c.wordings[0], world, { guided: true }));
    }
  });

  it("show only rows of the page's own Apty version", () => {
    const mixed = [...answers].filter(([c, { result }]) =>
      result?.caseRun?.rows.some((row) => row.version !== c.version),
    );
    assert.deepEqual(
      mixed.map(([c]) => c.id),
      [],
    );
  });

  it("never say that nothing was found beside a cause", () => {
    const contradicting = [];
    for (const [c, { result, transcript = "" }] of answers) {
      const caseRun = result?.caseRun;
      if (!caseRun) continue;
      const found = [...caseRun.issues, ...caseRun.candidates];
      const { causes } = result.verdict;
      if (
        (causes.length > 0 && caseRun.status === "clear") ||
        (result.verdict.status === "candidates" &&
          found.length > 0 &&
          (/^No cause/.test(result.verdict.headline) ||
            !found.every((f) => transcript.includes(f.ruleId))))
      ) {
        contradicting.push(c.id);
      }
    }
    assert.deepEqual(contradicting, []);
  });
});

describe("scoring an answer", () => {
  const issue = { route: "a", ruleId: "R-1", status: "issue", also: ["R-2"] };
  const outcome = (expected, rules, route = "a") =>
    scoreAnswer(expected, { route, rules }).outcome;

  it("is right only with the expected route, rule and status", () => {
    assert.equal(outcome(issue, { "R-1": ["fail", "issue"] }), "right");
    assert.equal(
      outcome(issue, { "R-1": ["issue"], "R-2": ["issue"] }),
      "right",
    );
    assert.equal(outcome(issue, { "R-1": ["candidate"] }), "safe miss");
    assert.equal(outcome(issue, {}), "safe miss");
    assert.equal(outcome(issue, { "R-1": ["issue"] }, "model"), "safe miss");
  });

  it("is confidently wrong when another rule is stated as the issue, or the expected one says the opposite", () => {
    assert.equal(
      outcome(issue, { "R-1": ["issue"], "R-9": ["issue"] }),
      "confidently wrong",
    );
    assert.equal(outcome(issue, { "R-1": ["pass"] }), "confidently wrong");
    const passes = { route: "a", ruleId: "R-1", status: "pass" };
    assert.equal(outcome(passes, { "R-1": ["fail"] }), "confidently wrong");
    assert.equal(
      outcome({ route: "a" }, { "R-1": ["issue"] }),
      "confidently wrong",
    );
  });

  it("is confidently wrong when it offers a rule that does not apply, even as possible", () => {
    const fixed = { route: "a", not: ["R-1"] };
    assert.equal(
      outcome(fixed, { "R-1": ["candidate", "unknown"] }),
      "confidently wrong",
    );
    assert.equal(outcome(fixed, { "R-1": ["pass"] }), "right");
    assert.equal(outcome(fixed, {}), "right");
  });

  it("does not take a possible cause for an open question", () => {
    const open = { route: "a", ruleId: "R-1", status: "unknown" };
    assert.equal(outcome(open, { "R-1": ["unknown"] }), "right");
    assert.equal(outcome(open, { "R-1": ["pass"] }), "confidently wrong");
    assert.equal(
      outcome(open, { "R-1": ["candidate", "unknown"] }),
      "safe miss",
    );
  });

  it("is confidently wrong when it hands off as another topic, and a safe miss when it does not hand off", () => {
    const expected = { route: "handoff", handoffId: "SSO" };
    const said = (answer) =>
      scoreAnswer(expected, { rules: {}, ...answer }).outcome;
    assert.equal(said({ route: "handoff", handoffId: "SSO" }), "right");
    assert.equal(
      said({ route: "handoff", handoffId: "MOBILE" }),
      "confidently wrong",
    );
    assert.equal(said({ route: "model" }), "safe miss");
  });

  it("needs the words the case asks for", () => {
    const expected = { route: "a", mentions: ["Rebuild & Push"] };
    const said = (fix) =>
      scoreAnswer(expected, { route: "a", rules: {}, result: { fix } }).outcome;
    assert.equal(said("Choose Rebuild & Push"), "right");
    assert.equal(said("Publish"), "safe miss");
  });

  it("takes the worst wording", () => {
    assert.equal(
      worstOf([{ outcome: "right" }, { outcome: "safe miss" }]).outcome,
      "safe miss",
    );
  });
});

describe("the bar", () => {
  const rows = (right, miss, wrong, notRun = 0) => [
    ...Array(right).fill({ outcome: "right" }),
    ...Array(miss).fill({ outcome: "safe miss" }),
    ...Array(wrong).fill({ outcome: "confidently wrong" }),
    ...Array(notRun).fill({ outcome: "not yet run" }),
  ];

  it("fails on one confidently wrong answer, and under 90% right", () => {
    assert.equal(summarize(rows(9, 1, 0)).ok, true);
    assert.equal(summarize(rows(99, 0, 1)).ok, false);
    assert.equal(summarize(rows(8, 2, 0)).ok, false);
    assert.equal(summarize([]).ok, false);
  });

  it("fails when a known trap is only missed", () => {
    const trap = { outcome: "safe miss", trap: "why" };
    assert.equal(summarize([...rows(99, 0, 0), trap]).ok, false);
  });

  it("never counts a case that did not run", () => {
    const total = summarize(rows(8, 2, 0, 50));
    assert.equal(total.ok, false);
    assert.equal(total.notRun, 50);
    assert.equal(total.ran, 10);
  });
});

describe("a run", () => {
  it("reports a case that waits for a later change as not yet run", async () => {
    const waiting = CASES.find((c) => c.family === "Hand-offs");
    const [row] = await runGolden([{ ...waiting, needs: "PR9" }]);
    assert.equal(row.outcome, "not yet run");
    assert.match(tableOf([row]), /Hand-offs/);
  });

  it("catches a wrong expectation, so a case can fail", async () => {
    const hidden = CASES.find((c) => c.id === "5x-hidden-item");
    const [right, wrong] = await runGolden([
      hidden,
      { ...hidden, expect: { ...hidden.expect, ruleId: "CNV-07" } },
    ]);
    assert.equal(right.outcome, "right");
    assert.equal(wrong.outcome, "confidently wrong");
  });
});
