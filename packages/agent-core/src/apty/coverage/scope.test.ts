import { describe, expect, it } from "vitest";
import { checkedTopics, HANDOFF_IDS, handoffTopics } from "./scope.js";
import { ENABLED_SYMPTOMS } from "./symptoms.js";

describe("the panel's topics", () => {
  it("are every symptom the router enables, each in at least one version", () => {
    const topics = checkedTopics();
    expect(topics.map((topic) => topic.symptom)).toEqual([...ENABLED_SYMPTOMS]);
    expect(topics.filter((topic) => topic.versions.length === 0)).toEqual([]);
  });

  it("name one version only for a feature the other does not have", () => {
    const versionsOf = (symptom: string) =>
      checkedTopics().find((topic) => topic.symptom === symptom)?.versions;
    expect(versionsOf("S-ONBOARD")).toEqual(["4.x"]);
    expect(versionsOf("S-WIDGET")).toEqual(["4.x", "5.x"]);
  });

  it("are ready only for the hand-offs the caller says it answers", () => {
    expect(handoffTopics().some((topic) => topic.ready)).toBe(false);
    const topics = handoffTopics(new Set(["SSO"]));
    expect(topics).toHaveLength(HANDOFF_IDS.length);
    expect(topics.filter((topic) => topic.ready)).toEqual([
      { id: "SSO", ready: true },
    ]);
  });
});
