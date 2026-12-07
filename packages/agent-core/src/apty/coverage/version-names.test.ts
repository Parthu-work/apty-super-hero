import { describe, expect, it } from "vitest";
import {
  symptomsForVersion,
  VERSION_NAMES,
  versionNoteText,
} from "./version-names.js";

describe("symptomsForVersion (owner C15 step 4)", () => {
  it("runs the checklist checks for onboarding on 5.x, with the 5.x name", () => {
    const { symptoms, notes } = symptomsForVersion(["S-ONBOARD"], "5.x");
    expect(symptoms).toEqual(["S-CHECKLIST"]);
    expect(notes).toEqual([
      {
        kind: "renamed",
        version: "5.x",
        asked: "S-ONBOARD",
        feature: "onboarding",
        name: "checklists",
      },
    ]);
    expect(versionNoteText(notes[0]!)).toBe(
      "In Apty 5.x this is called checklists.",
    );
  });

  it("runs the onboarding checks for a checklist on 4.x, with the 4.x name", () => {
    const { symptoms, notes } = symptomsForVersion(["S-CHECKLIST"], "4.x");
    expect(symptoms).toEqual(["S-ONBOARD"]);
    expect(versionNoteText(notes[0]!)).toBe(
      "In Apty 4.x this is called onboarding.",
    );
  });

  it("runs nothing for a 4.x reminder and names both close features, auto-trigger frequency first, as not verified", () => {
    const { symptoms, notes } = symptomsForVersion(["S-REMIND"], "4.x");
    expect(symptoms).toEqual([]);
    expect(notes[0]).toMatchObject({
      kind: "notInVersion",
      feature: "reminders",
      closest: ["autoTriggerFrequency", "recurringAnnouncements"],
      suggest: "S-AUTO",
    });
    expect(versionNoteText(notes[0]!)).toBe(
      "Apty 4.x has no reminders. Close 4.x features, each NOT VERIFIED as the same: workflow auto-trigger frequency, then recurring announcements. For a workflow that keeps coming back, ask about it as a workflow that starts by itself.",
    );
  });

  it("runs nothing for the widget's Ask Dapty chat on 4.x: the 4.x player has no AI chat, and no close feature is claimed", () => {
    const { symptoms, notes } = symptomsForVersion(["S-DAPTY"], "4.x");
    expect(symptoms).toEqual([]);
    expect(notes).toEqual([
      {
        kind: "notInVersion",
        version: "4.x",
        asked: "S-DAPTY",
        feature: "widgetAiChat",
        closest: [],
      },
    ]);
    // Owner P4-Q2: the Agent's own Ask Dapty runs on 4.x, so never "no Ask Dapty".
    const text = versionNoteText(notes[0]!);
    expect(text).toBe(
      "The released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49).",
    );
    expect(text).not.toMatch(/no Ask Dapty/);
    expect(symptomsForVersion(["S-DAPTY"], "5.x")).toEqual({
      symptoms: ["S-DAPTY"],
      notes: [],
    });
  });

  it("keeps each version's own features, the other symptoms, and an unknown version as asked", () => {
    expect(symptomsForVersion(["S-CHECKLIST", "S-REMIND"], "5.x")).toEqual({
      symptoms: ["S-CHECKLIST", "S-REMIND"],
      notes: [],
    });
    expect(symptomsForVersion(["S-ONBOARD"], "4.x").notes).toEqual([]);
    expect(symptomsForVersion(["S-ONBOARD", "S-SAVE"], "unknown")).toEqual({
      symptoms: ["S-ONBOARD", "S-SAVE"],
      notes: [],
    });
  });

  it("does not run one symptom twice when both names are asked on one version", () => {
    expect(
      symptomsForVersion(["S-CHECKLIST", "S-ONBOARD"], "5.x").symptoms,
    ).toEqual(["S-CHECKLIST"]);
  });

  it("cites both players for every entry", () => {
    for (const table of Object.values(VERSION_NAMES)) {
      for (const entry of Object.values(table)) {
        expect(entry?.evidence.some((e) => e.includes("@bbb4cbc5"))).toBe(true);
        expect(entry?.evidence.some((e) => e.includes("@3f3adba8"))).toBe(true);
      }
    }
  });
});
