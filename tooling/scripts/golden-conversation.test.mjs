/**
 * WP8: a message with two problems, and follow-ups that lean on the last
 * question, on both golden tenants, with and without an AI key.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ask } from "../golden/engine.mjs";
import { world4x, world5x } from "../golden/worlds.mjs";

let chats = 0;
const never = async () => {
  throw new Error("the classifier was asked");
};

/** One chat: each message in turn, answered from the same tenant. */
async function chat(world, messages, options = {}) {
  chats += 1;
  const answers = [];
  for (const message of messages) {
    answers.push(
      await ask(message, world, {
        guided: true,
        conversation: `chat-${chats}`,
        ...options,
      }),
    );
  }
  return answers;
}

function withSecondTooltip(world) {
  const list = world.files["tooltip.json"];
  const copy = structuredClone(list[0]);
  list.push(
    world.version === "4.x"
      ? { ...copy, id: 5102, name: "Stage help" }
      : {
          ...copy,
          id: "0f000000-0000-7000-8000-0000000000aa",
          sourceId: "0f000000-0000-7000-8000-0000000000aa",
          name: "Stage help",
          locales: copy.locales.map((l) => ({
            ...l,
            ...("name" in l ? { name: "Stage help" } : {}),
          })),
        },
  );
  return world;
}

const states = (answer) => Object.values(answer.rules).flat().includes("issue");

const keys = [
  ["with no key", {}],
  ["with a key", { model: never }],
];

for (const [version, make] of [
  ["5.x", world5x],
  ["4.x", world4x],
]) {
  for (const [key, options] of keys) {
    describe(`${version}, ${key}`, () => {
      it("two problems: answers one and offers the other", async () => {
        const [answer] = await chat(
          make(),
          ["the Owner help tooltip shows twice and the widget is missing"],
          options,
        );
        assert.equal(answer.route, "widget-not-visible");
        assert.deepEqual(answer.params.alsoAsked, [
          "the Owner help tooltip shows twice",
        ]);
      });

      it("the other tooltip: the same problem, of the only other one", async () => {
        const [, other] = await chat(
          withSecondTooltip(make()),
          [
            "the Owner help tooltip is not showing",
            "what about the other tooltip?",
          ],
          options,
        );
        assert.equal(other.route, "content-not-visible");
        assert.equal(other.item, "Stage help");
        assert.equal(
          other.params.takenAs,
          'the "Stage help" tooltip is not showing',
        );
      });

      it("published, check again: reads the files again and finds it fixed", async () => {
        const world = make();
        const conversation = `published-${version}-${key}`;
        const say = (message) =>
          ask(message, world, { guided: true, conversation, ...options });
        const tooltips = world.files["tooltip.json"];
        world.files["tooltip.json"] = [];
        const before = await say('the "Owner help" tooltip is not showing');
        assert.ok(states(before), "it is not published");
        world.files["tooltip.json"] = tooltips;
        const again = await say("I published it, check again");
        assert.equal(again.item, "Owner help");
        assert.ok(!states(again), "it is published now");
      });

      it("on this page: the same item again, not a new question", async () => {
        const [, here] = await chat(
          make(),
          ["the Create a lead workflow does not start", "and on this page?"],
          options,
        );
        assert.equal(here.item, "Create a lead");
      });

      it("a name typed as the answer to Which item? runs its check", async () => {
        const [asked, answer] = await chat(
          withSecondTooltip(make()),
          ["the tooltip is not showing", "Stage help"],
          options,
        );
        assert.equal(asked.route, "which_item");
        assert.equal(answer.item, "Stage help");
      });
    });
  }
}
