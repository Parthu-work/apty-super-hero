import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  cardProblems,
  checkRepository,
  readCardFile,
  readHandoffs,
} from "./check-kb-cards.mjs";
import { metadataOf, refreshReport } from "./kb-refresh.mjs";

const FIVE = "1000000001";
const OWN = "1000000002";
const FOUR = "1000000003";
const card = (pageId, version, citedBy, extra = {}) => ({
  pageId,
  space: version === "4.x" ? "A4PKH" : "A5PKH",
  version,
  verifiedAt: "2026-01-02",
  citedBy,
  ...extra,
});
const input = (change = {}) => ({
  list: {
    roots: { "4.x": "1000000008", "5.x": "1000000009" },
    routingPages: ["1000000007"],
    cards: [
      card(FIVE, "5.x", ["WNV-01"]),
      card(OWN, "5.x", ["ST5-01"]),
      card(FOUR, "4.x", ["W4X-01"]),
    ],
    unmapped: { "4.x": ["FL4-01"], "5.x": ["ST5-02"] },
    ...change.list,
  },
  cardFiles: {
    "4.x": { rules: { "W4X-01": FOUR }, pages: [FOUR] },
    "5.x": { rules: { "ST5-01": OWN }, pages: [FIVE] },
    ...change.cardFiles,
  },
  ruleIds: change.ruleIds ?? ["WNV-01", "ST5-01", "ST5-02", "W4X-01", "FL4-01"],
  handoffs: change.handoffs,
  strayIds: change.strayIds,
});
const cards = (...changed) => ({
  list: {
    cards: [...input().list.cards.slice(0, 3 - changed.length), ...changed],
  },
});

describe("check-kb-cards", () => {
  it("passes on this repository", () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
    assert.deepEqual(checkRepository(root), []);
  });

  it("passes when citations and list agree", () => {
    assert.deepEqual(cardProblems(input()), []);
  });

  describe("hand-offs", () => {
    const page = "1000000004";
    const listed = (extra = {}) => ({
      list: {
        handoffs: [
          {
            pageId: page,
            space: "A5PKH",
            handoff: "SSO",
            verifiedAt: "2026-01-02",
            ...extra,
          },
        ],
      },
    });
    const source = `
  {
    id: "SSO",
    kbPageIds: ["${page}"],
  },
  {
    id: "PERF",
    kbPageIds: [],
  },`;

    it("passes when the hand-off's pages and the list agree", () => {
      const handoffs = readHandoffs(source);
      assert.deepEqual(handoffs, [`SSO ${page}`]);
      assert.deepEqual(cardProblems(input({ ...listed(), handoffs })), []);
    });

    it("fails a page only one side has, and one never checked", () => {
      assert.match(
        cardProblems(input({ handoffs: [`SSO ${page}`] })).join(),
        /is not listed/,
      );
      assert.match(
        cardProblems(input(listed())).join(),
        /handoffs.ts does not name it/,
      );
      assert.match(
        cardProblems(
          input({ ...listed({ verifiedAt: null }), handoffs: [`SSO ${page}`] }),
        ).join(),
        /never checked/,
      );
    });
  });

  it("fails a cited page that is not listed for the rule's version", () => {
    const problems = cardProblems(
      input({
        cardFiles: {
          "4.x": { rules: { "W4X-01": FOUR }, pages: [FOUR, FIVE] },
        },
      }),
    );
    assert.deepEqual(problems, [`4.x: page ${FIVE} is cited but not listed`]);
  });

  it("fails a card in the other version's space", () => {
    const problems = cardProblems(
      input(cards(card(FOUR, "4.x", ["W4X-01"], { space: "A5PKH" }))),
    );
    assert.match(problems.join(), /space A5PKH is not one of 4\.x/);
  });

  it("fails a rule that has a card of its own and cites the fallback", () => {
    const problems = cardProblems(
      input({ cardFiles: { "5.x": { rules: {}, pages: [FIVE] } } }),
    );
    assert.match(
      problems.join(),
      /5\.x ST5-01: its card is 1000000002, but it cites the fallback 1496842241/,
    );
  });

  it("fails a card with no rule and no reason, and one with both", () => {
    const bare = card("1000000004", "5.x", []);
    const list = input().list;
    assert.match(
      cardProblems(input({ list: { cards: [...list.cards, bare] } })).join(),
      /no rule cites it and it gives no noRow reason/,
    );
    assert.deepEqual(
      cardProblems(
        input({
          list: { cards: [...list.cards, { ...bare, noRow: "how-to" }] },
        }),
      ),
      [],
    );
    assert.match(
      cardProblems(
        input(cards(card(FOUR, "4.x", ["W4X-01"], { noRow: "how-to" }))),
      ).join(),
      /both citedBy and noRow/,
    );
  });

  it("fails a rule that is neither cited nor unmapped", () => {
    const problems = cardProblems(
      input({
        ruleIds: ["WNV-01", "ST5-01", "ST5-02", "W4X-01", "FL4-01", "ST5-03"],
      }),
    );
    assert.deepEqual(problems, [
      "5.x ST5-03: no card cites it and it is not under unmapped",
    ]);
  });

  it("fails KB text in the list, and a page id outside the card files", () => {
    assert.match(
      cardProblems(
        input(cards(card(FOUR, "4.x", ["W4X-01"], { title: "x" }))),
      ).join(),
      /unknown field title/,
    );
    assert.match(
      cardProblems(input({ strayIds: ["a.ts:1 1000000001"] })).join(),
      /a page id outside the card files/,
    );
  });

  it("reads rules mapped by literal, constant and page name", () => {
    assert.deepEqual(
      readCardFile(
        [
          `const SPLIT = "${OWN}";`,
          "export const PAGE_5X = {",
          `  workflow: "${FIVE}",`,
          "};",
          "export const CARD_5X = {",
          '  "ST5-01": SPLIT,',
          '  "ST5-02": PAGE_5X.workflow,',
          `  "ST5-03": "${FOUR}",`,
          "};",
        ].join("\n"),
      ),
      {
        rules: { "ST5-01": OWN, "ST5-02": FIVE, "ST5-03": FOUR },
        pages: [FIVE, OWN],
      },
    );
  });
});

describe("kb-refresh", () => {
  it("keeps only the id, space and date of a page", () => {
    assert.deepEqual(
      metadataOf({
        id: 1000000001,
        title: "never kept",
        space: { key: "A5PKH", name: "never kept" },
        history: { lastUpdated: { when: "2026-02-03T04:05:06.000Z" } },
      }),
      { pageId: FIVE, space: "A5PKH", modified: "2026-02-03" },
    );
  });

  it("names changed, moved, missing, unchecked and unlisted pages", () => {
    const { list } = input();
    const live = [
      { pageId: FIVE, space: "A5PKH", modified: "2026-01-03" },
      { pageId: OWN, space: "JA", modified: "2026-01-02" },
      { pageId: "1000000005", space: "A5PKH", modified: "2026-01-01" },
    ];
    list.cards.push(
      card("1000000005", "5.x", [], { verifiedAt: null, noRow: "how-to" }),
    );
    list.handoffs = [
      {
        pageId: FIVE,
        space: "A5PKH",
        handoff: "SSO",
        verifiedAt: "2026-01-01",
      },
    ];
    assert.deepEqual(
      refreshReport(list, live, [
        live[0],
        { pageId: "1000000006", space: "A5PKH", modified: "2026-01-05" },
        { pageId: "1000000007", space: "A5PKH", modified: "2026-01-05" },
      ]),
      [
        `changed ${FIVE}: 2026-01-02 -> 2026-01-03 (WNV-01)`,
        `moved ${OWN}: A5PKH -> JA (ST5-01)`,
        `missing ${FOUR}: no such page, or not readable (W4X-01)`,
        "unchecked 1000000005: modified 2026-01-01",
        `changed ${FIVE}: 2026-01-01 -> 2026-01-03 (SSO)`,
        "new 1000000006: in A5PKH, modified 2026-01-05, not listed",
      ],
    );
  });
});
