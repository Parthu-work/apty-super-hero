import { describe, expect, it } from "vitest";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import { withSchemaDrops } from "./schema-drops";

describe("withSchemaDrops (SE flow WP4)", () => {
  it("marks what the 5.x player drops on the loaded files, and leaves the rest as read", () => {
    const evidence = withSchemaDrops(evidenceFrom(capture()));

    expect(evidence.files["workflow.json"]?.dropped).toMatchObject([
      {
        index: 6,
        name: "Update an account",
        field: "locales.0.feedbackMessage",
        reason: "empty HTML",
      },
    ]);
    expect(evidence.files["segment.json"]).not.toHaveProperty("dropped");
    expect(evidence.files["app-urls.json"]).not.toHaveProperty(
      "wholeFileRejected",
    );
  });

  it("uses the 4.x rules for a 4.x tenant's files", () => {
    const files = capture("content-4x");
    const appData = files["app-data.json"] as Record<string, unknown>;
    files["app-data.json"] = { ...appData, config: {} };

    expect(
      withSchemaDrops(evidenceFrom(files)).files["app-data.json"]?.defaulted,
    ).toEqual({
      field: "config.customConfig",
      reason: "missing, so every custom setting is at its default",
    });
  });

  it("marks nothing when the files do not tell which player read them", () => {
    const evidence = evidenceFrom({ "app-urls.json": [{ id: 1 }] });
    expect(withSchemaDrops(evidence)).toBe(evidence);
  });
});
