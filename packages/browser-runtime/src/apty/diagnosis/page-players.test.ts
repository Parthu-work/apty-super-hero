import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { runWidgetPage } from "../case-run/case-answer.js";
import type { Page4xRead } from "../probes/page-4x.js";
import {
  type PlayerOnPage,
  playerConfigOf,
  playersOf,
} from "../probes/page-players.js";
import type { AptyPageConfig } from "../probes/tab-page.js";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import { load4x } from "./load-4x.js";
import { pagePlayers4x, pagePlayers5x } from "./page-players.js";
import { workflow5x } from "./workflow-5x.js";

const FOUR: PlayerOnPage = {
  version: "4.x",
  mode: "injected",
  tenantId: "tenFour",
};
const FIVE: PlayerOnPage = {
  version: "5.x",
  mode: "injected",
  tenantId: "tenFive",
};

const run5x = (players: PlayerOnPage[], symptom: SymptomId = "S-LIST") =>
  pagePlayers5x.run({
    evidence: evidenceFrom(capture()),
    symptoms: [symptom],
    page: { players },
    now: 0,
  });

const config = (more: Partial<AptyPageConfig>): AptyPageConfig =>
  ({
    version: "5.x",
    mode: "extension",
    contentURL: "https://client.app.apty.ai",
    tenantId: "t",
    pageUrl: "https://crm.example.com/",
    ...more,
  }) as AptyPageConfig;

describe("COEXIST: two players of different versions on one page", () => {
  it("is a possible cause that names each player and how its own Admin takes it off", () => {
    const out = run5x([FIVE, FOUR]);
    expect(out.causes).toHaveLength(1);
    expect(out.causes[0]).toMatchObject({
      ruleId: "LD5-COEX-01",
      kind: "candidate",
      evidence: [
        "player: 4.x Injected (tenant tenFour)",
        "player: 5.x Injected (tenant tenFive)",
      ],
    });
    expect(out.causes[0]?.fix).toContain("injected-hook.js");
    expect(out.causes[0]?.fix).toContain("“Injected widget”");

    const four = pagePlayers4x.run({
      evidence: evidenceFrom(capture("content-4x")),
      symptoms: ["S-STEP"],
      page: { players: [{ ...FIVE, mode: "extension" }, FOUR] },
      now: 0,
    });
    expect(four.causes[0]).toMatchObject({
      ruleId: "LD4-COEX-01",
      group: "Element",
    });
    expect(four.causes[0]?.fix).toContain("the 5.x Apty Client: remove");
  });

  it("needs one of each: two Clients of one version are not it", () => {
    expect(run5x([FIVE, { ...FIVE, tenantId: "other" }]).rows).toEqual([]);
    expect(run5x([FIVE]).rows).toEqual([]);
  });

  it("counts a Client that is installed but not on the page as no player, and finds each version's own config", () => {
    const four = config({ version: "4.x", tenantId: "four" });
    const both = {
      ok: true as const,
      config: config({ players: [config({}), four] }),
    };
    expect(playersOf(both).map((p) => p.version)).toEqual(["5.x", "4.x"]);
    expect(playerConfigOf(both, "4.x")?.tenantId).toBe("four");
    expect(
      playersOf({
        ok: true,
        config: config({
          players: [config({}), { ...four, notOnPage: true }],
        }),
      }),
    ).toHaveLength(1);
  });
});

describe("FRM5-01: the 5.x Injected config only in a child frame", () => {
  it("is an issue: the snippet loads the widget only in the top page", () => {
    const out = run5x([{ ...FIVE, inFrame: true }], "S-TOOLTIP");
    expect(out.causes[0]).toMatchObject({
      ruleId: "LD5-FRM5-01",
      kind: "issue",
    });
    expect(out.causes[0]?.fix).toContain("top page's document");
  });
});

describe("beside the widget check", () => {
  const PAGE = "https://crm.example.com/leads/new";
  const load = async () => evidenceFrom(capture("content-4x"));
  const widget4x = (read: Partial<Page4xRead>) =>
    runWidgetPage("4.x", {
      load,
      readPage4x: async () =>
        ({ url: PAGE, mode: "extension", ...read }) as Page4xRead,
      readPage5x: async () => undefined,
      pageUrl: PAGE,
    });

  it("ADM4-02: says that the Client's own app-urls list no longer matches the page", async () => {
    const ran = await widget4x({
      embeddedAppUrls: [
        {
          id: 301,
          environments: { 1: { url: "https://old-crm.example.com/*" } },
        },
      ],
    });
    expect(ran?.issues.map((c) => c.ruleId)).toEqual(["LD4-ADM4-02"]);
  });

  it("adds nothing when the page facts show nothing wrong", async () => {
    const files = capture("content-4x");
    expect(
      await widget4x({ embeddedAppUrls: files["app-urls.json"] }),
    ).toBeUndefined();
  });
});

describe("a cross-origin frame question (S-PAGE)", () => {
  const frame = "https://pay.example.org/form";

  it.each([
    ["4.x", "LD4-ADM4-01"],
    ["5.x", "LD5-ADM5-01"],
  ] as const)("on %s reads the URLs the Client is built from and answers with %s", (version, ruleId) => {
    const pack = version === "4.x" ? load4x : workflow5x;
    const names = pack.files(version, "S-PAGE");
    expect(names).toContain("app-urls.json");
    const files = capture(version === "4.x" ? "content-4x" : undefined);
    const out = (pack as typeof load4x).run({
      evidence: evidenceFrom(
        Object.fromEntries(names.map((name) => [name, files[name]])),
      ),
      symptoms: ["S-PAGE"],
      page: { mode: "extension", frameUrls: [frame] },
      now: 0,
    });
    const row = out.rows.find((r) => r.ruleId === ruleId);
    expect(row?.group).toBe("Element");
    expect(row?.evidence?.join()).toContain(frame);
  });
});
