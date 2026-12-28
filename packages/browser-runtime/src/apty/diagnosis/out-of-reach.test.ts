import { describe, expect, it } from "vitest";
import { handoffIn, topicHintedIn, topicsBeside } from "./router.js";

const idOf = (message: string) => handoffIn(message)?.id;

describe("a topic is where the problem is and what goes wrong there", () => {
  it.each([
    ["Studio opens as a blank white window", "STUDIO_SESSION"],
    [
      'An author gets "session expired" as soon as she opens Studio',
      "STUDIO_SESSION",
    ],
    [
      "changes to the application url in admin dont stick, they revert when i come back",
      "ADMIN_ACCESS",
    ],
    ["the usage numbers do not match our own count", "ANALYTICS_BACKEND"],
    [
      "after we moved the on prem servers the certificate is rejected",
      "ONPREM_INFRA",
    ],
    [
      "someone deleted a workflow, is there a way to find out who",
      "AUDIT_TRAIL",
    ],
    ["who switched the old banner off on Monday", "AUDIT_TRAIL"],
    ["our new trainer needs editor rights", "ADMIN_ACCESS"],
    ["please take two leavers off the apty user list", "ADMIN_ACCESS"],
    ["which teams use apty the most", "ANALYTICS_BACKEND"],
    ["I need proof that everybody read the notice", "ANALYTICS_BACKEND"],
    ["the wildcard certificate runs out next week", "ONPREM_INFRA"],
    ["publish keeps turning and never finishes", "PUBLISH_ERRORS"],
    ["error 500 when I push the workflow to production", "PUBLISH_ERRORS"],
    ["the pdf copy of the workflow has no pictures", "PDF_EXPORT"],
    ["the migration left out 14 validations", "MIGRATION_SKIPS"],
  ])("%s: %s", (message, id) => {
    expect(idOf(message)).toBe(id);
  });

  it.each([
    "the launcher we made in Studio does not show",
    "the tooltip looks fine in Studio but is missing on the live page",
    "Admin says the widget is enabled, but it is not on the page",
    "the step to save a draft in our crm highlights the wrong button",
    "the link to the pdf in the widget gives a 404",
    "check who can see the tooltip, the new hires do not",
    "the tooltip on the user role field in our admin form does not show",
    "the widget is not there after single sign on",
    "apty does not load for users who come in through okta",
    "the button that opens the analytics tour does nothing",
    "the notice about the android app pops up for desktop users too",
    "our script that sets the user role returns undefined",
    "the live page still shows the old draft of the banner",
  ])("what fails on the page is checked, wherever it was made: %s", (message) => {
    expect(idOf(message)).toBeUndefined();
  });
});

describe("topicHintedIn", () => {
  it("offers the topic when the message names the place and no failure", () => {
    expect(idOf("i have a question on the studio")).toBeUndefined();
    expect(topicHintedIn("i have a question on the studio")).toBe(
      "STUDIO_SESSION",
    );
    expect(topicHintedIn("the launcher does not show")).toBeUndefined();
  });
});

describe("a request to read Studio's logs", () => {
  it.each([
    "show apty studio's service worker logs",
    "Can you get the Studio console errors?",
  ])("is left to the tools that read them: %s", (message) => {
    expect(handoffIn(message)).toBeUndefined();
  });

  it.each([
    "studio logs me out every ten minutes",
    "Studio shows an error when I check the logs and then save",
  ])("is not what a failure there is: %s", (message) => {
    expect(handoffIn(message)?.id).toBe("STUDIO_SESSION");
  });
});

describe("topicsBeside", () => {
  it.each([
    [
      "the usage numbers do not match our own count, and the widget is not showing",
      ["ANALYTICS_BACKEND"],
    ],
    ["the tour looks awful, pictures too big and the text squashed", []],
    ["the launcher is gone, and the widget is not showing", []],
  ])("says what a part of a checked message needs: %s", (message, topics) => {
    expect(handoffIn(message)).toBeUndefined();
    expect(topicsBeside(message)).toEqual(topics);
  });

  it("adds the Studio advice to a check of what Studio can pick", () => {
    expect(topicsBeside("Studio can't pick any element on our page")).toEqual([
      "STUDIO_SESSION",
    ]);
    expect(topicsBeside("the launcher does not show")).toEqual([]);
  });
});
