import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import stepsFixture from "./fixtures/content-5x/workflow-0c000000-0000-7000-8000-000000000002.json";
import type { Rec } from "./pack-kit";
import type { LoadedFile } from "./types";
import {
  type PageFacts5x,
  permalink5x,
  runWorkflow5x,
  workflow5x,
} from "./workflow-5x";

const WF2 = "0c000000-0000-7000-8000-000000000002";
const STEPS = `workflow-${WF2}.json`;
type Files = Record<string, unknown>;

function run(
  symptoms: SymptomId[],
  query: string | undefined,
  change?: (f: Files) => void,
  page: PageFacts5x = {},
  extra: LoadedFile[] = [],
): GroupOutput {
  const files = capture("content-5x");
  files["application-locales.json"] = [{ localeCode: "en", enabled: true }];
  files[STEPS] = JSON.parse(JSON.stringify(stepsFixture));
  change?.(files);
  let evidence = evidenceFrom(files);
  for (const f of extra)
    evidence = { ...evidence, files: { ...evidence.files, [f.name]: f } };
  return runWorkflow5x({ evidence, symptoms, query, page, now: 0 });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const wf2Name = (f: Files) => {
  const w = (f["workflow.json"] as Rec[]).find(
    (x) => x.sourceId === WF2,
  ) as Rec;
  return String((w.locales as Rec[])[0]?.name);
};
const nameOf2 = () => wf2Name(capture("content-5x"));
const steps = (f: Files) => f[STEPS] as Rec[];

describe("5.x workflow rows (WP8, finished in phase1-4x)", () => {
  it("never decides a condition session A's groups decide (one implementation per condition)", () => {
    const owned = [
      "W5-05",
      "W5-07",
      "G5-06",
      "W5-35",
      "W5-36",
      "W5-37",
      "W5-38",
      "W5-40",
      "W5-43",
      "W5-44",
      "W5-45",
      "W5-46",
      "W5-49",
      "W5-50",
      "W5-51",
      "W5-66",
      "W5-67",
      "W5-74",
      "K5-07",
    ];
    const all: SymptomId[] = ["S-LIST", "S-AUTO", "S-LAUNCH", "S-STEP"];
    const out = run(
      all,
      nameOf2(),
      (f) => {
        const s = steps(f);
        (s[0] as Rec).element = { iframesPath: ["#frame"] };
        (s[0] as Rec).stepType = "ATTACHED";
        (s[0] as Rec).advanceOn = ["DOUBLE_CLICK"];
      },
      {
        url: "https://crm.example.com/?aptyref=WF:x",
        mode: "injected",
        widgetHidden: true,
      },
    );
    const conditions = out.causes.map((c) => c.condition);
    const rowConditions = out.rows.map((r) =>
      String(r.ruleId).replace(/^[A-Z0-9]+-/, ""),
    );
    for (const id of owned) {
      expect(conditions).not.toContain(id);
      expect(rowConditions).not.toContain(id);
    }
    expect(new Set(out.rows.map((r) => r.id)).size).toBe(out.rows.length);
  });

  it("W5-75 and W5-34: a workflow link on the page is a candidate start-up race; the widget click is info", () => {
    const linked = run(["S-LAUNCH"], nameOf2(), undefined, {
      url: "https://crm.example.com/x?aptyref=WF:abc",
    });
    expect(row(linked, "LC5-W5-75")?.status).toBe("unknown");
    expect(linked.causes.find((c) => c.ruleId === "LC5-W5-75")?.kind).toBe(
      "candidate",
    );
    expect(row(linked, "LC5-W5-34")?.status).toBe("info");
    const plain = run(["S-LAUNCH"], nameOf2(), undefined, {
      url: "https://crm.example.com/x",
    });
    expect(row(plain, "LC5-W5-75")).toBeUndefined();
    const other = run(["S-LAUNCH"], nameOf2(), undefined, {
      url: "https://crm.example.com/x?aptyref=KC:abc",
    });
    expect(row(other, "LC5-W5-75")).toBeUndefined();
  });

  it("W5-48 and W5-76: attached steps need a visible balloon; one in a frame may not recover", () => {
    const out = run(["S-STEP"], nameOf2(), (f) => {
      const s = steps(f);
      (s[0] as Rec).element = { iframesPath: ["#frame"] };
      (s[1] as Rec).showWhenOutsideViewPort = true;
    });
    expect(out.rows.filter((r) => r.ruleId === "ST5-W5-48")).toHaveLength(2);
    expect(row(out, "ST5-W5-76")?.status).toBe("unknown");
  });

  it("W5-02: the storage frame row is for injected mode only", () => {
    expect(
      row(
        run(["S-LIST"], undefined, undefined, { mode: "injected" }),
        "LD5-W5-02",
      )?.status,
    ).toBe("unknown");
    expect(
      row(
        run(["S-LIST"], undefined, undefined, { mode: "extension" }),
        "LD5-W5-02",
      ),
    ).toBeUndefined();
  });

  it("W5-56: with the widget hidden, a run is invisible", () => {
    expect(
      row(
        run(["S-STEP"], nameOf2(), undefined, { widgetHidden: true }),
        "ST5-W5-56",
      )?.status,
    ).toBe("fail");
    expect(row(run(["S-STEP"], nameOf2()), "ST5-W5-56")).toBeUndefined();
  });

  it("G5-22: a user file the player rejects forgets completions", () => {
    const rejected: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: { favorites: [] },
      wholeFileRejected: { field: "x", reason: "y" } as never,
    };
    expect(
      row(run(["S-AUTO"], nameOf2(), undefined, {}, [rejected]), "UH5-G5-22")
        ?.status,
    ).toBe("fail");
    const fine: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: { favorites: [], toolsCompletionProgress: {}, reminders: [] },
    };
    expect(
      row(run(["S-AUTO"], nameOf2(), undefined, {}, [fine]), "UH5-G5-22")
        ?.status,
    ).toBe("pass");
    const missingField: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: { favorites: [], toolsCompletionProgress: {} },
    };
    expect(
      row(
        run(["S-AUTO"], nameOf2(), undefined, {}, [missingField]),
        "UH5-G5-22",
      )?.status,
    ).toBe("fail");
    const none: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: {},
    };
    expect(
      row(run(["S-AUTO"], nameOf2(), undefined, {}, [none]), "UH5-G5-22")
        ?.status,
    ).toBe("info");
  });

  it("lists its files per symptom", () => {
    expect(workflow5x.files("5.x", "S-AUTO")).toContain("workflow.json");
    expect(workflow5x.files("5.x", "S-STEP", { itemId: WF2 })).toContain(STEPS);
    expect(workflow5x.files("5.x", "S-LIST")).toEqual([
      "app-data.json",
      "workflow.json",
    ]);
    expect(workflow5x.files("4.x", "S-LIST")).toEqual([]);
  });

  it("names what the files cannot decide: hidden tabs, a stored error run, queued triggers", () => {
    const tabs = run(["S-LIST"], undefined, (f) => {
      const data = f["app-data.json"] as Rec;
      data.config = {
        ...(data.config as Rec),
        widgetConfig: { features: { aiAssistant: false } },
      };
    });
    expect(row(tabs, "LI5-G5-11")?.label).toBe("Widget tabs hidden: Ask Dapty");
    const auto = run(["S-AUTO"], nameOf2());
    expect(
      auto.causes.filter((c) => c.kind === "candidate").map((c) => c.ruleId),
    ).toEqual(expect.arrayContaining(["AT5-W5-65", "AT5-W5-69", "AT5-W5-70"]));
    expect(row(auto, "LI5-G5-11")).toBeUndefined();
  });
});
