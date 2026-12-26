import { describe, expect, it } from "vitest";
import {
  keptVerdictCounts,
  parseVerdictCounts,
  type VerdictFacts,
  type VerdictKey,
  verdictKey,
  verdictReport,
  withVote,
  wrongVerdictReport,
} from "./verdict-counts.js";

const NOW = new Date("2026-03-10T09:00:00Z");
const DAY_MS = 86_400_000;

function key(over: Partial<VerdictFacts> = {}): VerdictKey {
  const made = verdictKey({
    id: "CNV-03",
    status: "issue",
    aptyMajor: "5.x",
    agentVersion: "0.2.3",
    clientVersion: "5.2.5",
    ...over,
  });
  if (!made) throw new Error("no key");
  return made;
}

describe("verdictKey", () => {
  it.each([
    ["a rule the Agent does not have", { id: "XYZ-99" }],
    ["a rule id with text after it", { id: "CNV-03 for jane@example.com" }],
    ["a status it does not have", { status: "it was wrong" }],
  ])("refuses %s", (_what, over) => {
    expect(
      verdictKey({ id: "CNV-03", status: "issue", ...over }),
    ).toBeUndefined();
  });

  it("keeps a version only when it is one, and takes a hand-off's id", () => {
    expect(
      key({
        id: "MOBILE",
        status: "handoff",
        aptyMajor: "crm.example.com",
        clientVersion: "5.2.5-acme",
        agentVersion: "https://crm.example.com",
      }),
    ).toEqual({
      id: "MOBILE",
      status: "handoff",
      aptyMajor: "unknown",
      clientVersion: "unknown",
      agentVersion: "unknown",
    });
  });
});

/** Words that must never reach a counter or a report, put in every field at once. */
const SECRETS = [
  "jane.doe@example.com",
  "https://crm.example.com/account/42",
  "Bearer abc.def",
  "Create a lead",
  "4111 1111 1111 1111",
];

describe("the counters hold no free text", () => {
  const alphabet = "abcXYZ0189 .@/:-_|\n\t<>{}é漢";
  let seed = 7;
  const next = (n: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % n;
  };
  const noise = () =>
    next(2)
      ? (SECRETS[next(SECRETS.length)] ?? "")
      : Array.from({ length: next(24) }, () => alphabet[next(28)] ?? "").join(
          "",
        );
  const pick = (good: string) => (next(3) ? good : noise());
  const LINE =
    /^[A-Z0-9_]+(?:-[A-Za-z0-9]+)*\t[a-z_]+\t(?:4\.x|5\.x|unknown)\t(?:[\d.]+|unknown)\t(?:[\d.]+|unknown)\t\d+\t\d+$/;

  it("whatever 2,000 random answers and stored rows hold", () => {
    const stored = Array.from({ length: 2_000 }, () => ({
      id: pick("AN4-A4-11"),
      status: pick("candidate"),
      aptyMajor: pick("4.x"),
      agentVersion: pick("0.2.3"),
      clientVersion: pick("4.29.17"),
      day: pick("2026-03-09"),
      up: next(3) ? next(5) : noise(),
      down: next(5),
      note: noise(),
      query: noise(),
    }));
    const counts = parseVerdictCounts(stored);
    const voted = stored.reduce((all, facts) => {
      const made = verdictKey(facts);
      return made ? withVote(all, [made], "down", NOW) : all;
    }, counts);

    expect(voted.length).toBeGreaterThan(5);
    const lines = verdictReport(voted).split("\n").slice(1);
    expect(lines.filter((line) => !LINE.test(line))).toEqual([]);
    const everything = JSON.stringify(voted) + lines.join("\n");
    for (const secret of SECRETS) expect(everything).not.toContain(secret);
    expect(new Set(voted.flatMap((c) => Object.keys(c)))).toEqual(
      new Set([
        "id",
        "status",
        "aptyMajor",
        "agentVersion",
        "clientVersion",
        "day",
        "up",
        "down",
      ]),
    );
  });
});

describe("the counters over time", () => {
  it("add up per key and day, and the report adds the days", () => {
    const yesterday = new Date(NOW.getTime() - DAY_MS);
    let counts = withVote([], [key()], "up", yesterday);
    counts = withVote(counts, [key(), key({ id: "CNV-09" })], "down", NOW);
    counts = withVote(counts, [key()], "down", NOW);

    expect(counts).toHaveLength(3);
    expect(verdictReport(counts).split("\n")).toEqual([
      "id\tstatus\tapty\tclient\tagent\tright\twrong",
      "CNV-03\tissue\t5.x\t5.2.5\t0.2.3\t1\t2",
      "CNV-09\tissue\t5.x\t5.2.5\t0.2.3\t0\t1",
    ]);
  });

  it("are gone after the retention days, and a day in the future is not kept", () => {
    const at = (days: number) => new Date(NOW.getTime() - days * DAY_MS);
    const counts = [29, 30, 31, -2].flatMap((days) =>
      withVote([], [key()], "up", at(days)),
    );
    expect(
      keptVerdictCounts(counts, NOW, 30).map((count) => count.day),
    ).toEqual(["2026-02-09"]);
  });
});

it("reports one wrong verdict by its ids and versions", () => {
  expect(wrongVerdictReport([key()])).toBe(
    "Wrong verdict\nCNV-03 (issue)\nApty 5.x, Client 5.2.5, Agent 0.2.3",
  );
});
