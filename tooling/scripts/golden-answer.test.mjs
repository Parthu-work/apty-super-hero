/**
 * WP8: how an answer is put together, on both golden tenants: the cause that
 * hides the others leads, the verdict never contradicts the case, and a case
 * with no cause ends in what is fine and what to do. With a key the model is
 * never asked.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ask as askEngine } from "../golden/engine.mjs";
import { world4x, world5x } from "../golden/worlds.mjs";

const TOOLTIP = 'the "Owner help" tooltip is not showing';
const ELSEWHERE = "https://other.example.com/x";
const breakItem = {
  "5.x": (w) => {
    w.files["tooltip.json"][0].visibilityRuleId =
      "0f000000-0000-7000-8000-00000000dead";
  },
  "4.x": (w) => {
    w.files["tooltip.json"][0].hoverMessage = {};
  },
};
const NO_ENVIRONMENT = { "5.x": "WNV-02", "4.x": "W4X-02" };

const never = async () => {
  throw new Error("a rule-based answer asked the model");
};

for (const [key, options] of [
  ["without a key", {}],
  ["with a key", { model: never }],
]) {
  describe(key, () => {
    const ask = (question, world) => askEngine(question, world, options);
    for (const [version, make] of [
      ["5.x", world5x],
      ["4.x", world4x],
    ]) {
      describe(version, () => {
        it("a page no environment covers is the cause, for one item too", async () => {
          const { result } = await ask(
            TOOLTIP,
            Object.assign(make(), { pageUrl: ELSEWHERE }),
          );
          assert.equal(result.verdict.status, "cause_found");
          assert.equal(
            result.caseRun.issues[0].ruleId,
            NO_ENVIRONMENT[version],
          );
          assert.equal(result.caseRun.hidesTheRest, undefined);
        });

        it("of two causes the one that hides the other leads, and the answer says so", async () => {
          const world = Object.assign(make(), { pageUrl: ELSEWHERE });
          breakItem[version](world);
          const { result, transcript } = await ask(TOOLTIP, world);
          const [first, ...others] = result.caseRun.issues;
          assert.equal(first.ruleId, NO_ENVIRONMENT[version]);
          assert.ok(others.length > 0);
          assert.equal(result.verdict.headline, first.summary);
          assert.equal(result.caseRun.hidesTheRest, first.summary);
          assert.match(transcript, /Fix this first: /);
        });

        it("a content host this computer cannot reach is no cause, and says what to do", async () => {
          const world = make();
          for (const name of Object.keys(world.files)) {
            world.files[name] = { $status: "failed" };
          }
          for (const question of [TOOLTIP, "the widget is missing"]) {
            const { result, transcript } = await ask(question, world);
            assert.equal(result.verdict.status, "no_data");
            assert.deepEqual(result.verdict.causes, []);
            assert.deepEqual(result.caseRun?.issues ?? [], []);
            assert.match(result.verdict.headline, /The request for .+ failed/);
            assert.match(
              transcript,
              /the content host is blocked or down here/,
            );
          }
        });

        it("the item's own cause leads when nothing hides it", async () => {
          const world = make();
          breakItem[version](world);
          const { result, transcript } = await ask(TOOLTIP, world);
          assert.equal(result.verdict.status, "cause_found");
          assert.doesNotMatch(transcript, /Result: (?:out of scope|no cause)/);
        });
      });
    }

    it("no cause ends in what is fine, what was not decided and why, and the next step", async () => {
      const { result, transcript } = await ask(TOOLTIP, world5x());
      assert.equal(result.caseRun.status, "clear");
      assert.match(result.caseRun.leftToDo, /Bring the page to the moment/);
      assert.match(transcript, /Checked and fine: Load, /);
      assert.match(transcript, /Not decided: .+\. .+/);
      assert.match(transcript, /Do this next: Bring the page/);
    });

    it("a 4.x item the case checks is never called out of scope", async () => {
      const { result } = await ask(TOOLTIP, world4x());
      assert.equal(result.verdict.status, "candidates");
      assert.equal(result.verdict.nextCheck, undefined);
    });
  });
}
