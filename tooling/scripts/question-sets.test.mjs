/**
 * The questions already read and worked on, so what they reach cannot get
 * worse: `seen.json`, and `retired.json`, two sets that were scored once
 * unread and then read. They say nothing about new wordings: those are
 * measured on sets nobody has read.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { scoreSet } from "./question-sets.mjs";

const readSet = (name) =>
  JSON.parse(
    readFileSync(new URL(`../golden/sets/${name}`, import.meta.url), "utf8"),
  );

for (const [name, floor] of [
  ["seen.json", 0.98],
  ["retired.json", 0.97],
])
  describe(`the questions of ${name}, with no AI key`, () => {
    let rows;
    before(async () => {
      rows = await scoreSet(readSet(name));
    });
    const none = (test) =>
      assert.deepEqual(
        rows.filter(test).map((r) => `${r.id} ${r.text}`),
        [],
      );

    it("never state a false cause", () => {
      none((r) => r.causes.some((id) => !id.startsWith("OVR-")));
    });

    it("never call a published item unpublished, nor name an item nobody has", () => {
      none((r) => r.unpublished);
    });

    it("never hand off to the wrong topic", () => {
      none(
        (r) =>
          r.expect.start === "handoff" && r.got.start === "handoff" && !r.right,
      );
    });

    it(`start the right check for every item named, and for ${floor * 100}% of the page problems`, () => {
      none((r) => r.expect.item && !r.right);
      const page = rows.filter((r) => r.expect.start !== "handoff");
      const right = page.filter((r) => r.right).length;
      assert.ok(right / page.length >= floor, `${right} of ${page.length}`);
    });
  });

/**
 * What no page shows, and the sentences that only sound like it. Nothing
 * here says which check the second kind starts, only that it is not handed off.
 */
describe("the questions about what no page shows", () => {
  let rows;
  before(async () => {
    rows = await scoreSet(readSet("out-of-reach.json"));
  });

  it("never hand off a problem of the page", () => {
    assert.deepEqual(
      rows
        .filter((r) => r.expect.start === "check" && r.got.start === "handoff")
        .map((r) => `${r.got.topic} ${r.text}`),
      [],
    );
  });

  it("reach the right topic for 90% of the rest, and a wrong one for 2% at most", () => {
    const out = rows.filter((r) => r.expect.start === "handoff");
    const right = out.filter((r) => r.right).length;
    const wrong = out.filter((r) => r.got.start === "handoff" && !r.right);
    assert.ok(right / out.length >= 0.9, `${right} of ${out.length}`);
    assert.ok(
      wrong.length / out.length <= 0.02,
      wrong.map((r) => `${r.got.topic} ${r.text}`).join("\n"),
    );
  });
});
