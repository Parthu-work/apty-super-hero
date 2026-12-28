import { HANDOFF_IDS } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { HANDOFFS } from "./handoffs.js";
import { handoffIn } from "./router.js";

const idOf = (message: string) => handoffIn(message)?.id;

describe("HANDOFFS", () => {
  it("has one entry for each id the shared list names", () => {
    expect(HANDOFFS.map((h) => h.id).sort()).toEqual([...HANDOFF_IDS].sort());
  });
});

describe("handoffIn", () => {
  it.each([
    ["the guide is cut off on the tablet after we rotate it", "MOBILE"],
    ["the recorder for native apps closes itself", "DESKTOP_STUDIO"],
    ["our authors get logged out in the middle of an edit", "STUDIO_SESSION"],
    ["the invitation email never arrived", "ADMIN_ACCESS"],
    ["please remove the contractors' access to Studio", "ADMIN_ACCESS"],
    ["has editor permissions, but publish is greyed out", "ADMIN_ACCESS"],
    ["redis keeps crashing on our own servers", "ONPREM_INFRA"],
    ["pushing the folder to production fails with a 500", "PUBLISH_ERRORS"],
    ["adding a short mp4 clip to a balloon errors out", "MEDIA_UPLOAD"],
    ["moved to v5 and 9 launchers are missing", "MIGRATION_SKIPS"],
    ["we want the help over our sap gui", "DESKTOP_WIDGET"],
    ["tablet users get no help in the native app", "MOBILE"],
    ["the extension is managed by your organization", "POLICY_ROLLOUT"],
    ["since we have apty the page needs 9 seconds to load", "PERF"],
  ])("%s: %s", (message, id) => {
    expect(idOf(message)).toBe(id);
  });

  it.each([
    "the beacon on the audit log table jumps when I scroll",
    "tooltips are gone inside the video upload popup",
    "workflow called Audit Trail Review gets stuck on step 3",
    "Migration Checklist workflow skips step 4",
    "content on the Docker dashboard page is not appearing",
    "the Image Upload step still points to the old button",
    "we uploaded a new logo image and now the widget is not visible",
    "after pushing to production the workflow fails to show",
  ])("leaves page content to its check: %s", (message) => {
    expect(idOf(message)).toBeUndefined();
  });

  it("answers no how-to", () => {
    expect(idOf("how do I set up SSO when it fails?")).toBeUndefined();
  });
});
