import { describe, expect, it } from "vitest";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import { failedFiles4x, failedFiles5x } from "./failed-files";
import type { ClientEvidence, LoadedFile } from "./types";

const THEME = "0f100000-0000-7000-8000-000000000001";

const candidatesOf = (
  version: "4.x" | "5.x",
  files: Record<string, Partial<LoadedFile>>,
) => {
  const base = evidenceFrom(
    capture(version === "5.x" ? "content-5x" : "content-4x"),
  );
  const evidence: ClientEvidence = {
    ...base,
    files: {
      ...base.files,
      ...Object.fromEntries(
        Object.entries(files).map(([name, file]) => [
          name,
          { name, ...file } as LoadedFile,
        ]),
      ),
    },
  };
  const pack = version === "5.x" ? failedFiles5x : failedFiles4x;
  return pack
    .run({ evidence, symptoms: ["S-TOOLTIP"], page: {}, now: 0 })
    .causes.map(({ kind, summary }) => `${kind}: ${summary}`);
};

const SERVER_ERROR = { status: "http_error", httpStatus: 503 } as const;

describe("a file every item needs that answers an error", () => {
  it("is a possible cause, with what the player goes without", () => {
    expect(candidatesOf("5.x", { "rule.json": SERVER_ERROR })).toEqual([
      expect.stringMatching(/^candidate: .*rule\.json.*HTTP 503.*every rule/),
    ]);
    expect(
      candidatesOf("4.x", { "form.json": { status: "unparsable" } }),
    ).toEqual([expect.stringMatching(/^candidate: .*form\.json.*ever active/)]);
  });

  it("is not one that was never published, or that the Agent did not read", () => {
    for (const file of [
      { status: "http_error", httpStatus: 404 },
      { status: "not_read" },
      { status: "failed" },
    ] as const) {
      expect(candidatesOf("5.x", { "rule.json": file })).toEqual([]);
    }
  });

  it("says nothing of theme.json when the default theme is one of Apty's own", () => {
    const appData = {
      status: "ok",
      json: { defaultThemeId: THEME },
    } as const;
    const ask = (id: string) =>
      candidatesOf("5.x", {
        "app-data.json": appData,
        "theme.json": SERVER_ERROR,
        "themes/default-themes.json": { status: "ok", json: [{ id }] },
      });
    expect(ask(THEME)).toEqual([]);
    expect(ask("another")).toHaveLength(1);
  });
});
