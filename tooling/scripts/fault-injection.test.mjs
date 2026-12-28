/**
 * The fast part of `npm run faults` (fault-injection.mjs): every healthy
 * question, every fault of a whole file, a page or a release, one in twenty
 * of the others, and one in ten wordings. CI runs all of it.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runFaults, VERSIONS, whyNothing } from "../golden/fault-answers.mjs";
import {
  changes,
  healthyProblems,
  reviewed,
  wordingProblems,
} from "./fault-injection.mjs";

const hash = (text) =>
  [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

for (const version of VERSIONS) {
  describe(`fault injection, ${version}`, () => {
    it("states no cause on a tenant with nothing wrong", async () => {
      assert.deepEqual(await healthyProblems(version), []);
    });

    it("answers each fault as it was reviewed", async () => {
      const run = await runFaults(
        version,
        (fault) => !fault.field || hash(fault.id) % 20 === 0,
      );
      assert.ok(Object.keys(run.stated).length > 10);
      assert.deepEqual(changes(run, reviewed()[version], true), []);
    });

    it("has a reason for each fault it says nothing about", () => {
      assert.deepEqual(
        Object.keys(reviewed()[version].nothing).filter(
          (place) => !whyNothing(version, place),
        ),
        [],
      );
    });

    it("starts the same check however the problem is worded", async () => {
      assert.deepEqual(await wordingProblems(version, (n) => n % 10 === 3), []);
    });
  });
}
