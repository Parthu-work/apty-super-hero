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

  it("runs nothing for a 4.x reminder and names the closest feature as not verified", () => {
    const { symptoms, notes } = symptomsForVersion(["S-REMIND"], "4.x");
    expect(symptoms).toEqual([]);
    expect(notes[0]).toMatchObject({
      kind: "notInVersion",
      feature: "reminders",
      closest: "recurringAnnouncements",
    });
    expect(versionNoteText(notes[0]!)).toBe(
      "Apty 4.x has no reminders. The closest 4.x feature is recurring announcements (NOT VERIFIED as the same).",
    );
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
