import { describe, expect, it } from "vitest";
import { kindFiles, kindsOf, namedItemsIn } from "./named-item";
import type { ClientEvidence, ContentKind } from "./types";

const ALL_KINDS: ContentKind[] = [
  "workflow",
  "tooltip",
  "launcher",
  "announcement",
  "validation",
  "checklist",
  "knowledgeContent",
];

function published(
  version: "4.x" | "5.x",
  items: Partial<Record<ContentKind, Array<Record<string, unknown>>>>,
): ClientEvidence {
  const files: ClientEvidence["files"] = {};
  for (const [kind, rows] of Object.entries(items)) {
    const { file } = kindFiles(version, kind as ContentKind);
    files[file] = { name: file, status: "ok", json: rows };
  }
  return {
    connection: { ok: true },
    observedNames: Object.keys(files),
    files,
  };
}

const item = (version: "4.x" | "5.x", id: number, name: string) =>
  version === "5.x"
    ? { sourceId: `src-${id}`, name }
    : { id, name: { en: name } };

describe("namedItemsIn", () => {
  describe.each(["4.x", "5.x"] as const)("%s", (version) => {
    it.each(
      ALL_KINDS,
    )("finds a %s by a name the message has, with no kind word", (kind) => {
      const evidence = published(version, {
        [kind]: [item(version, 7, "Quarter Close Review")],
      });
      expect(
        namedItemsIn(
          "why is quarter close review not visible on the ledger page?",
          evidence,
          version,
        ),
      ).toEqual([
        {
          kind,
          name: "Quarter Close Review",
          id: version === "5.x" ? "src-7" : "7",
        },
      ]);
    });

    it("finds the same name in two kinds, for the SE to choose", () => {
      const evidence = published(version, {
        workflow: [item(version, 1, "Open Vendor Claim")],
        launcher: [item(version, 2, "Open Vendor Claim")],
      });
      const found = namedItemsIn(
        "the entry point rule for open vendor claim is wrong",
        evidence,
        version,
      );
      expect(kindsOf(found)).toEqual(["workflow", "launcher"]);
    });

    it("keeps the kinds the widget lists for a message about the widget", () => {
      const evidence = published(version, {
        workflow: [item(version, 1, "Open Vendor Claim")],
        launcher: [item(version, 2, "Open Vendor Claim")],
      });
      const found = namedItemsIn(
        "why is open vendor claim not visible in the widget",
        evidence,
        version,
      );
      expect(kindsOf(found)).toEqual(["workflow"]);
    });

    it("reads a one-word name only when the wording gives it as the name", () => {
      const evidence = published(version, {
        tooltip: [item(version, 3, "Save")],
      });
      expect(
        namedItemsIn(
          "I cannot save the form, nothing shows",
          evidence,
          version,
        ),
      ).toEqual([]);
      expect(
        namedItemsIn('"Save" is not showing', evidence, version),
      ).toMatchObject([{ kind: "tooltip", name: "Save" }]);
    });

    it("takes the longest name when one holds another", () => {
      const evidence = published(version, {
        workflow: [
          item(version, 1, "Vendor Claim"),
          item(version, 2, "Vendor Claim Approval"),
        ],
      });
      expect(
        namedItemsIn(
          "vendor claim approval does not show",
          evidence,
          version,
        ).map((i) => i.name),
      ).toEqual(["Vendor Claim Approval"]);
    });

    it("searches one kind only when the words name it", () => {
      const evidence = published(version, {
        workflow: [item(version, 1, "Open Vendor Claim")],
        launcher: [item(version, 2, "Open Vendor Claim")],
      });
      expect(
        kindsOf(
          namedItemsIn(
            "open vendor claim launcher is missing",
            evidence,
            version,
            "launcher",
          ),
        ),
      ).toEqual(["launcher"]);
    });

    it("reads nothing from a file that did not load", () => {
      const evidence = published(version, {});
      const { file } = kindFiles(version, "tooltip");
      evidence.files[file] = { name: file, status: "too_large_to_redact" };
      expect(
        namedItemsIn("quarter close review is not showing", evidence, version),
      ).toEqual([]);
    });
  });
});
