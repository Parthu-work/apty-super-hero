import { describe, expect, it } from "vitest";
import { analyze, NOT_A_SETTING, namedPhrases } from "./terms.js";

describe("analyze", () => {
  it("keeps a file name whole, with its id normalized, and its parts", () => {
    expect(analyze("flow-123.json failed")).toEqual([
      "flow-id.json",
      "flow",
      "id",
      "json",
      "fail",
    ]);
    expect(analyze("app-urls.json")).toEqual([
      "app-urls.json",
      "app",
      "url",
      "json",
    ]);
    expect(
      analyze("workflow-0c000000-0000-7000-8000-000000000002.json")[0],
    ).toBe("workflow-id.json");
    expect(analyze("flow-ID.json")[0]).toBe("flow-id.json");
    expect(analyze("player.js")[0]).toBe("player.js");
  });

  it("stems words, and reads doesn't as does not", () => {
    expect(analyze("The tooltips doesn't open")).toEqual(["tooltip", "open"]);
  });

  it("reads a file name the same at the start, middle or end of a line", () => {
    expect(analyze("Tooltips\nrules.json\nfail")).toEqual([
      ...analyze("Tooltips"),
      ...analyze("rules.json"),
      ...analyze("fail"),
    ]);
  });
});

describe("F1: namedPhrases", () => {
  it("names a quoted phrase, and a Title Case run near a setting cue", () => {
    expect(namedPhrases("where is the Widget Activation toggle")).toEqual([
      "Widget Activation",
    ]);
    expect(namedPhrases("turn on the Allowed Domains setting")).toEqual([
      "Allowed Domains",
    ]);
    expect(namedPhrases("I turned off the Glow Pulse for it")).toEqual([
      "Glow Pulse",
    ]);
    expect(namedPhrases("the 'Smart Sync' option")).toEqual(["Smart Sync"]);
  });

  it("leaves a Title Case run with no setting cue nearby alone", () => {
    expect(
      namedPhrases("the balloon does not appear on the Admin Portal page"),
    ).toEqual([]);
    expect(
      namedPhrases(
        "the Admin Portal page loads; the toggle is far away from it",
      ),
    ).toEqual([]);
  });

  it("names every Title Case run when asked to, as an answer's grounding check does", () => {
    expect(
      namedPhrases("then check the Allowed Domains list", { everyRun: true }),
    ).toEqual(["Allowed Domains"]);
    expect(
      namedPhrases("see Google Chrome and Salesforce Lightning", {
        everyRun: true,
      }),
    ).toEqual([]);
  });

  it("never names browser, platform or customer application terms", () => {
    expect(
      namedPhrases("I turned on Developer Mode and the player freezes"),
    ).toEqual([]);
    expect(namedPhrases("enable Preserve Log in the Network Tab")).toEqual([]);
    expect(
      namedPhrases("the option is off in Salesforce Lightning on Windows"),
    ).toEqual([]);
    expect(namedPhrases("set the Salesforce Glow Mode option")).toEqual([
      "Salesforce Glow Mode",
    ]);
  });
});

describe("NOT_A_SETTING", () => {
  it("keeps NOT_A_SETTING exactly as before (the setting-name guard does not change)", () => {
    expect([...NOT_A_SETTING]).toEqual([
      "apty",
      "developer mode",
      "service worker",
      "preserve log",
      "inspect views",
      "network tab",
      "console",
      "elements",
      "devtools",
      "chrome",
      "edge",
      "google",
      "microsoft",
      "windows",
      "macos",
      "salesforce",
      "lightning",
      "workday",
      "sap",
      "servicenow",
      "oracle",
      "dynamics",
      "successfactors",
    ]);
  });
});
