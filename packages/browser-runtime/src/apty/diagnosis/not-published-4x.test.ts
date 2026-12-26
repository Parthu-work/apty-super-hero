import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { runAnnouncement4x } from "./announcement-4x";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import { runKc4x } from "./kc-4x";
import { runLauncher4x } from "./launcher-4x";
import { runOnboarding4x } from "./onboarding-4x";
import type { Rec } from "./pack-kit";
import { runTooltip4x } from "./tooltip-4x";
import { runValidation4x } from "./validation-4x";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const ON = { publishingSystem: { status: true } };
const OFF = { publishingSystem: { status: false } };

interface Kind {
  family: string;
  noun: string;
  file: string;
  symptom: SymptomId;
  item: Rec;
  run: (input: never) => GroupOutput;
}

const KINDS: Kind[] = [
  {
    family: "TP4",
    noun: "tooltip",
    file: "tooltip.json",
    symptom: "S-TOOLTIP",
    item: { id: 5101, name: "Lead source help" },
    run: runTooltip4x,
  },
  {
    family: "LN4",
    noun: "launcher",
    file: "launcher.json",
    symptom: "S-LAUNCHER",
    item: { id: 5201, name: "Help centre" },
    run: runLauncher4x,
  },
  {
    family: "VD4",
    noun: "validation",
    file: "validation.json",
    symptom: "S-VALIDATION",
    item: { id: 5301, name: "Lead email check" },
    run: runValidation4x,
  },
  {
    family: "AN4",
    noun: "announcement",
    file: "announcement.json",
    symptom: "S-ANNOUNCE",
    item: { id: 7001, name: "Quarter close reminder" },
    run: runAnnouncement4x,
  },
  {
    family: "KC4",
    noun: "knowledge content",
    file: "knowledge-content.json",
    symptom: "S-KC",
    item: { id: 9101, locales: { "1": { message: "Sales playbook" } } },
    run: runKc4x,
  },
  {
    family: "ON4",
    noun: "onboarding task",
    file: "onboarding.json",
    symptom: "S-ONBOARD",
    item: { id: 77, name: { "1": "New starter" } },
    run: runOnboarding4x,
  },
];

function run(
  kind: Kind,
  query: string,
  files: Record<string, unknown> = {},
): GroupOutput {
  return kind.run({
    evidence: evidenceFrom({
      [kind.file]: [kind.item],
      "segments.json": [],
      "langs.json": [{ id: 1, code: "en" }],
      "app-data.json": { playerDefaultLocaleId: 1 },
      "feature-flag.json": ON,
      ...files,
    }),
    symptoms: [kind.symptom],
    query,
    page: { storedLocale: "" },
    now: NOW,
  } as never);
}

const notPublished = (out: GroupOutput, kind: Kind) =>
  out.rows.find((r) => r.ruleId === `${kind.family}-D-42`);

const FROM_SERVER = ["KC4", "ON4", "LN4", "TP4", "VD4"];

describe("owner 3b-Q1: a 4.x item named in no row of its file", () => {
  it.each(
    KINDS,
  )("$noun: “Getting started” is not published in this environment ($file read)", (kind) => {
    const out = run(kind, "Getting started");
    expect(notPublished(out, kind)).toMatchObject({
      status: "fail",
      group: "Item",
      reason: `No ${kind.noun} named “Getting started” is published in this environment: ${kind.file} holds none.`,
    });
    expect(
      out.causes.find((c) => c.ruleId === `${kind.family}-D-42`),
    ).toMatchObject({
      kind: "issue",
    });
  });

  it.each(
    KINDS,
  )("$noun: a name several rows only contain asks which one, not silence (hand test 2026-12-08)", (kind) => {
    const renamed = (value: unknown): unknown =>
      typeof value === "string"
        ? `${value} archive`
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value).map(([k, v]) => [
                k,
                k === "id" ? v : renamed(v),
              ]),
            )
          : value;
    const second = { ...(renamed(kind.item) as Rec), id: 4242 };
    const out = run(kind, "", { [kind.file]: [kind.item, second] });
    const name = String(
      kind.item.name && typeof kind.item.name === "object"
        ? Object.values(kind.item.name)[0]
        : (kind.item.name ?? ((kind.item.locales as Rec)["1"] as Rec).message),
    );
    const typed = name.slice(0, 5).trim();
    const several = run(kind, typed, { [kind.file]: [kind.item, second] });
    expect(
      out.rows.find((r) => r.ruleId === `${kind.family}-D-42`),
    ).toBeUndefined();
    expect(notPublished(several, kind)).toMatchObject({
      status: "unknown",
      group: "Item",
      reason: `2 rows of ${kind.file} match “${typed}”: ${name}, ${name} archive. Say which ${kind.noun} you mean, and the check runs on it.`,
    });
    expect(
      several.causes.find((c) => c.ruleId === `${kind.family}-D-42`),
    ).toBeUndefined();
  });

  it.each(
    KINDS,
  )("$noun: an empty $file is read too, so the row is definite", (kind) => {
    const out = run(kind, "Getting started", { [kind.file]: [] });
    expect(notPublished(out, kind)?.status).toBe("fail");
  });

  it.each(
    KINDS,
  )("$noun: the workflow check's name rule: no row by id, by exact name or by part of a name", (kind) => {
    const name = String(
      kind.item.name && typeof kind.item.name === "object"
        ? Object.values(kind.item.name)[0]
        : (kind.item.name ?? ((kind.item.locales as Rec)["1"] as Rec).message),
    );
    for (const query of [
      String(kind.item.id),
      name.toUpperCase(),
      name.slice(0, 4),
    ]) {
      expect(notPublished(run(kind, query), kind), query).toBeUndefined();
    }
  });

  it.each(
    KINDS,
  )("$noun: no row when $file was not read (the C14 no-data rule decides)", (kind) => {
    const out = kind.run({
      evidence: {
        ...evidenceFrom({ "feature-flag.json": ON }),
        files: {
          "feature-flag.json": evidenceFrom({ "feature-flag.json": ON }).files[
            "feature-flag.json"
          ],
          [kind.file]: { name: kind.file, status: "failed", httpStatus: 500 },
        },
      },
      symptoms: [kind.symptom],
      query: "Getting started",
      page: { storedLocale: "" },
      now: NOW,
    } as never);
    expect(notPublished(out, kind)).toBeUndefined();
  });

  it.each(KINDS)("$noun: no row when the SE named nothing", (kind) => {
    expect(notPublished(run(kind, ""), kind)).toBeUndefined();
  });

  // resolver.effects.ts:185-203@bbb4cbc5: with publishing off, a locale change
  // loads the flows, knowledge content and onboarding tasks from the Assist server;
  // badges.effects.ts:46-84 does so for launchers, tooltips and validations.
  it.each(
    KINDS.filter((k) => FROM_SERVER.includes(k.family)),
  )("$noun: with the publishing flag off or unread, the row is an open candidate, never a definite ✗", (kind) => {
    for (const flags of [
      { "feature-flag.json": OFF },
      { "feature-flag.json": undefined },
    ]) {
      const files = flags["feature-flag.json"] ? flags : {};
      const out = kind.run({
        evidence: evidenceFrom({
          [kind.file]: [kind.item],
          "segments.json": [],
          "langs.json": [{ id: 1, code: "en" }],
          "app-data.json": { playerDefaultLocaleId: 1 },
          ...files,
        }),
        symptoms: [kind.symptom],
        query: "Getting started",
        page: { storedLocale: "" },
        now: NOW,
      } as never);
      expect(notPublished(out, kind)).toMatchObject({ status: "unknown" });
      expect(
        out.causes.find((c) => c.ruleId === `${kind.family}-D-42`)?.kind,
      ).toBe("candidate");
    }
  });

  // resolver.effects.ts:122-126@bbb4cbc5: these always load from the CDN.
  it.each(
    KINDS.filter((k) => !FROM_SERVER.includes(k.family)),
  )("$noun: the publishing flag does not change the row", (kind) => {
    const out = run(kind, "Getting started", { "feature-flag.json": OFF });
    expect(notPublished(out, kind)?.status).toBe("fail");
  });
});
