import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";
import type { PageFacts4x } from "./page-facts-4x";
import { runUserHistory4x, userHistory4x } from "./user-history-4x";

const ON = { status: true };
const FLOW = { id: 18515, name: { "1": "Create a lead" } };
const KC = {
  id: 9101,
  name: "Expense policy",
  locales: { "1": { message: "Expense policy" } },
};

const fractions = (userId: string) =>
  JSON.stringify({
    fractions: [{ path: "userDetailsState.userData", state: { id: userId } }],
  });

interface Run {
  flags?: Rec | null;
  user?: Rec | null;
  query?: string;
  page?: PageFacts4x;
}

function run({
  flags = { clientFavoriteContent: ON },
  user = { favorites: { workflows: [18515], knowledgeCenter: [] } },
  query = "Create a lead",
  page = {},
}: Run = {}): GroupOutput {
  const files: Record<string, unknown> = {
    "flow.json": [FLOW],
    "knowledge-content.json": [KC],
  };
  if (flags) files["feature-flag.json"] = flags;
  if (user) files["users/{userId}.json"] = user;
  return runUserHistory4x({
    evidence: evidenceFrom(files),
    symptoms: ["S-SAVE"],
    query,
    page,
    now: 0,
  });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const kind = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId)?.kind;

describe("4.x save for later (UH4)", () => {
  it("reads the flags and the lists for S-SAVE on 4.x only", () => {
    expect(userHistory4x.files("4.x", "S-SAVE")).toEqual([
      "feature-flag.json",
      "flow.json",
      "knowledge-content.json",
    ]);
    expect(userHistory4x.files("5.x", "S-SAVE")).toEqual([]);
    expect(userHistory4x.files("4.x", "S-KC")).toEqual([]);
    expect(run({ query: "" }).rows.length).toBeGreaterThan(0);
  });

  it("U4-01: with the favourites flag off (its default) there is no star, and that is the cause", () => {
    for (const flags of [{}, { clientFavoriteContent: { status: false } }]) {
      const out = run({ flags });
      expect(row(out, "UH4-U4-01")?.status).toBe("fail");
      expect(kind(out, "UH4-U4-01")).toBe("issue");
      expect(out.rows.map((r) => r.ruleId)).toEqual(["UH4-U4-01"]);
    }
    expect(row(run(), "UH4-U4-01")?.status).toBe("pass");
  });

  it("U4-01: unread flags leave the star a candidate", () => {
    const out = run({ flags: null });
    expect(row(out, "UH4-U4-01")?.status).toBe("unknown");
    expect(kind(out, "UH4-U4-01")).toBe("candidate");
    expect(row(out, "UH4-U4-01")?.reason).toContain(
      "The feature flags could not be read",
    );
  });

  it("U4-04: a starred flow or knowledge content is in the user's file by id", () => {
    expect(row(run(), "UH4-U4-04")?.status).toBe("pass");
    const kc = run({
      query: "Expense policy",
      user: { favorites: { workflows: [], knowledgeCenter: ["9101"] } },
    });
    expect(row(kc, "UH4-U4-04")?.status).toBe("pass");
  });

  it("U4-04: a star missing from the file is a candidate: the save fails silently", () => {
    const out = run({ user: { favorites: { workflows: [77] } } });
    expect(row(out, "UH4-U4-04")?.status).toBe("unknown");
    expect(kind(out, "UH4-U4-04")).toBe("candidate");
    expect(row(out, "UH4-U4-04")?.reason).toContain("failed silently");
    expect(row(run({ user: {} }), "UH4-U4-04")?.status).toBe("unknown");
  });

  it("U4-04: with no user file read the row stays open and is no candidate", () => {
    const out = run({ user: null });
    expect(row(out, "UH4-U4-04")?.status).toBe("unknown");
    expect(kind(out, "UH4-U4-04")).toBeUndefined();
  });

  it("U4-04: no row when the SE named no item or one in neither list", () => {
    expect(row(run({ query: "" }), "UH4-U4-04")).toBeUndefined();
    expect(row(run({ query: "Unknown item" }), "UH4-U4-04")).toBeUndefined();
  });

  it("U4-02: self-hosted, the user's file is never loaded back: a candidate", () => {
    const out = run({
      flags: { clientFavoriteContent: ON, selfHosted: ON },
    });
    expect(row(out, "UH4-U4-02")?.status).toBe("unknown");
    expect(kind(out, "UH4-U4-02")).toBe("candidate");
    expect(row(run(), "UH4-U4-02")).toBeUndefined();
  });

  it("U4-03: the player's default user saves under a shared ID and never loads a file", () => {
    const out = run({
      page: { persistentFractions: fractions("defaultLetznavUser") },
    });
    expect(row(out, "UH4-U4-03")?.status).toBe("fail");
    expect(kind(out, "UH4-U4-03")).toBe("issue");
    expect(JSON.stringify(out)).not.toContain("defaultLetznavUser");
    for (const page of [
      { persistentFractions: fractions("user-0001") },
      { persistentFractions: null },
      {},
    ]) {
      expect(row(run({ page }), "UH4-U4-03")).toBeUndefined();
    }
  });

  it("runs only for S-SAVE", () => {
    expect(
      runUserHistory4x({
        evidence: evidenceFrom({}),
        symptoms: ["S-KC"],
        page: {},
        now: 0,
      }).rows,
    ).toEqual([]);
  });
});
