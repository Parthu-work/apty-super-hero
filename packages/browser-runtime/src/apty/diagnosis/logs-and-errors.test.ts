import { describe, expect, it } from "vitest";
import { diagnoseLogsAndErrors } from "./logs-and-errors";
import type { LogEvidence, LogLine } from "./types";

const CLIENT_HOST = "client.apty.example";

function evidence(change: Partial<LogEvidence> = {}): LogEvidence {
  return {
    connection: { ok: true },
    clientLogs: { ok: true, lines: [] },
    calls: [
      { name: "app-urls.json", host: CLIENT_HOST, status: 200 },
      { name: "workflow.json", host: CLIENT_HOST, status: 200 },
    ],
    page: { ok: true, lines: [], framesRead: 1, framesDisabled: 0 },
    ...change,
  };
}

const pageLines = (lines: LogLine[]): Partial<LogEvidence> => ({
  page: { ok: true, lines, framesRead: 1, framesDisabled: 0 },
});

const gateOf = (
  result: ReturnType<typeof diagnoseLogsAndErrors>,
  reason: string,
) => result.gates.find((g) => g.reason === reason);

describe("logs-and-errors", () => {
  it("names the environment problem the Client's logs report, citing its card", () => {
    const result = diagnoseLogsAndErrors(
      evidence({
        clientLogs: {
          ok: true,
          lines: [
            {
              level: "debug",
              message: "Error registering IoC: No active application found",
            },
            { level: "debug", message: "No active application found" },
          ],
        },
      }),
    );

    expect(result.packId).toBe("logs-and-errors");
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "LOG-01",
      cardPageId: "1496645690",
      evidence: ['Apty Client logs: "Error registering IoC" (2×)'],
    });
  });

  it("finds the messages the cards name in the page's console too", () => {
    const fetchError = diagnoseLogsAndErrors(
      evidence(
        pageLines([{ level: "error", message: "Error parsing response" }]),
      ),
    );
    expect(fetchError.verdict.causes[0]).toMatchObject({
      ruleId: "LOG-02",
      cardPageId: "1496253321",
    });

    const injected = diagnoseLogsAndErrors(
      evidence(
        pageLines([
          {
            level: "warn",
            message: "[Apty] No matching version found for the current URL: …",
          },
        ]),
      ),
    );
    expect(injected.verdict.causes[0]).toMatchObject({
      ruleId: "LOG-03a",
      cardPageId: "1496678479",
    });

    const unread = diagnoseLogsAndErrors(
      evidence(
        pageLines([
          {
            level: "error",
            message:
              "[Apty] Failed to load widget snippet: TypeError: Failed to fetch",
          },
        ]),
      ),
    );
    expect(unread.verdict.causes.map((c) => c.ruleId)).toEqual(["LOG-03b"]);
    expect(unread.verdict.causes[0]?.summary).toContain("app-urls.json");
    expect(unread.verdict.causes[0]?.fix).not.toContain("URL patterns");
  });

  it("finds a failed content request of the Client, and lists its other failed calls apart", () => {
    const result = diagnoseLogsAndErrors(
      evidence({
        calls: [
          { name: "segment.json", host: CLIENT_HOST, status: 403 },
          {
            name: "workflow.json",
            host: CLIENT_HOST,
            failed: true,
            errorText: "net::ERR_FAILED",
          },
          { name: "theme.css", host: CLIENT_HOST, status: 404 },
        ],
      }),
    );

    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "LOG-05",
      cardPageId: "1496351651",
      evidence: ["segment.json: HTTP 403", "workflow.json: net::ERR_FAILED"],
    });
    expect(gateOf(result, "otherCallsFailed")?.evidence).toEqual([
      "theme.css: HTTP 404",
    ]);
  });

  it("finds a CSP block of Apty's hosts, and leaves other hosts' blocks open", () => {
    const apty = diagnoseLogsAndErrors(
      evidence(
        pageLines([
          {
            level: "error",
            source: "csp-violation",
            message: `CSP violation: script-src-elem blocked https://${CLIENT_HOST}/player.js (effective directive: script-src-elem)`,
          },
        ]),
      ),
    );
    expect(apty.verdict.causes[0]).toMatchObject({
      ruleId: "LOG-04",
      cardPageId: "1496612958",
      params: { count: 1, directives: "script-src-elem" },
    });
    expect(JSON.stringify(apty)).not.toContain("player.js");

    const cspLines = pageLines([
      {
        level: "error",
        source: "csp-violation",
        message: `CSP violation: script-src-elem blocked https://${CLIENT_HOST}/player.js (effective directive: script-src-elem)`,
      },
    ]);
    const of4x = diagnoseLogsAndErrors(
      evidence({
        ...cspLines,
        calls: [{ name: "flow.json", host: CLIENT_HOST, status: 200 }],
      }),
    );
    expect(of4x.verdict.causes[0]).toMatchObject({
      ruleId: "LOG-04",
      cardPageId: "1509786123",
      fix: expect.stringContaining("Client 4.29.5 or later"),
    });

    const other = diagnoseLogsAndErrors(
      evidence(
        pageLines([
          {
            level: "error",
            source: "csp-violation",
            message:
              "CSP violation: img-src blocked https://ads.example.net/p.gif (effective directive: img-src)",
          },
        ]),
      ),
    );
    expect(gateOf(other, "cspBlockedOther")?.status).toBe("unknown");
    expect(other.verdict).toMatchObject({
      status: "candidates",
      nextCheck: "readConsoleText",
    });
  });

  it("finds an Apty resource that failed to load in the page", () => {
    const result = diagnoseLogsAndErrors(
      evidence(
        pageLines([
          {
            level: "error",
            source: "resource-error",
            message: `Resource failed to load: <script> https://${CLIENT_HOST}/loader.js`,
          },
        ]),
      ),
    );

    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "LOG-06",
      cardPageId: "1496678479",
    });
  });

  it("names each source it could not read and does not conclude from the rest", () => {
    const result = diagnoseLogsAndErrors(
      evidence({
        clientLogs: {
          ok: false,
          failure: "no_response",
          message: "The Apty Client received the message but answered nothing.",
        },
        page: undefined,
      }),
    );

    expect(gateOf(result, "logsUnavailable")?.detail).toBe(
      "The Apty Client's logs could not be read: The Apty Client received the message but answered nothing.",
    );
    expect(gateOf(result, "noPageConsole")?.status).toBe("unknown");
    expect(result.verdict).toMatchObject({
      status: "candidates",
      nextCheck: "openAppPage",
    });
  });

  it("answers a suspicion of Apty 404s from the Client's own calls", () => {
    const none = diagnoseLogsAndErrors(evidence(), true);
    expect(gateOf(none, "no404FromApty")).toMatchObject({
      status: "unknown",
      cardPageId: "1496645781",
    });
    expect(none.verdict.nextCheck).toBe("removalTest");

    const some = diagnoseLogsAndErrors(
      evidence({
        calls: [{ name: "users.json", host: CLIENT_HOST, status: 404 }],
      }),
      true,
    );
    expect(gateOf(some, "apty404s")?.evidence).toEqual([
      "users.json: HTTP 404",
    ]);
  });

  it("lists other errors without calling them a cause, and says when everything is clean", () => {
    const errors = diagnoseLogsAndErrors(
      evidence(
        pageLines([
          { level: "error", message: "TypeError: x is undefined" },
          {
            level: "error",
            message:
              "TypeError: x is undefined at https://crm.example.com/app.js",
          },
          { level: "log", message: "ready" },
        ]),
      ),
    );
    expect(gateOf(errors, "errorsLogged")).toMatchObject({
      status: "info",
      evidence: [
        "page console: TypeError: x is undefined",
        "page console: TypeError: x is undefined at [url]",
      ],
    });
    expect(errors.verdict.causes).toEqual([]);

    const clean = diagnoseLogsAndErrors(evidence());
    expect(clean.verdict).toMatchObject({
      status: "no_cause_in_data",
      nextCheck: "sendSupport",
    });
    expect(clean.notChecked).toEqual(["extension-page-console", "cors"]);
  });

  it("asks to fix the Agent's own read when no Client was asked (owner C14)", () => {
    const result = diagnoseLogsAndErrors(
      evidence({
        page: undefined,
        connection: {
          ok: false,
          failure: "apty_files_unread",
          message: "Apty's published files were not read.",
        },
      }),
    );

    expect(result.verdict.nextCheck).toBe("fixOwnRead");
  });

  describe("with no Apty Client connected", () => {
    const pageOnly = (lines: LogLine[], more: Partial<LogEvidence> = {}) =>
      evidence({
        connection: { ok: false, failure: "client_off", message: "Off." },
        clientLogs: { ok: false, failure: "client_off", message: "Off." },
        calls: [],
        page: { ok: true, lines, framesRead: 1, framesDisabled: 0 },
        ...more,
      });

    it("states the cause the page's console names, and that the Client's logs were not read", () => {
      const result = diagnoseLogsAndErrors(
        pageOnly(
          [
            {
              level: "error",
              message:
                "[Apty] No matching version found for the current URL: x",
            },
          ],
          { version: "4.x" },
        ),
      );

      expect(result.verdict).toMatchObject({
        status: "cause_found",
        causes: [{ ruleId: "LOG-03a" }],
      });
      expect(gateOf(result, "logsUnavailable")?.status).toBe("unknown");
      expect(result.gates.map((g) => g.id)).not.toContain("client-calls");
    });

    it("does not call a quiet page fine", () => {
      const result = diagnoseLogsAndErrors(pageOnly([]), true);

      expect(result.verdict).toMatchObject({
        status: "candidates",
        causes: [],
        nextCheck: "removalTest",
      });
    });

    it("reads only the messages of the tab's version", () => {
      const lines = [
        { level: "error", message: "@Apty: Cannot Detect Active Segments" },
      ];

      expect(
        diagnoseLogsAndErrors(pageOnly(lines, { version: "5.x" })).verdict
          .causes,
      ).toEqual([]);
      expect(
        diagnoseLogsAndErrors(pageOnly(lines, { version: "4.x" })).verdict
          .causes,
      ).toMatchObject([{ ruleId: "LOG-17" }]);
    });

    it("knows a blocked load from Apty's own content domain", () => {
      const result = diagnoseLogsAndErrors(
        pageOnly([
          {
            level: "error",
            source: "csp-violation",
            message:
              "CSP violation: connect-src https://content.apty.ai/tenant-1/app-urls.json",
          },
        ]),
      );

      expect(result.verdict.causes).toMatchObject([{ ruleId: "LOG-04" }]);
    });
  });

  it("reports an unreachable Client and an unread page as no data", () => {
    const result = diagnoseLogsAndErrors(
      evidence({
        page: undefined,
        connection: {
          ok: false,
          failure: "no_receiver",
          message: "Nothing listening.",
        },
      }),
    );

    expect(result.verdict).toMatchObject({
      status: "no_data",
      nextCheck: "fixConnection",
    });
  });
});

describe("error text from the Client's calls", () => {
  it("reaches the card with no URL and no token (15)", () => {
    const result = diagnoseLogsAndErrors(
      evidence({
        calls: [
          {
            name: "workflow.json",
            host: CLIENT_HOST,
            failed: true,
            errorText:
              "net::ERR_FAILED https://crm.example.com/patient?mrn=12345 bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlc2lnbmF0dXJl",
          },
          {
            name: "users.json",
            host: CLIENT_HOST,
            failed: true,
            errorText: "blocked: https://crm.example.com/patient?mrn=12345",
          },
        ],
      }),
    );

    const shown = JSON.stringify(result);
    expect(shown).toContain("net::ERR_FAILED");
    expect(shown).not.toContain("mrn=12345");
    expect(shown).not.toContain("eyJhbGciOiJIUzI1NiJ9");
  });

  const CALLS = {
    "4.x": [{ name: "flow.json", host: CLIENT_HOST, status: 200 }],
    "5.x": [{ name: "workflow.json", host: CLIENT_HOST, status: 200 }],
  };
  const causesOf = (version: "4.x" | "5.x", message: string) =>
    diagnoseLogsAndErrors(
      evidence({
        calls: CALLS[version],
        ...pageLines([{ level: "warn", message }]),
      }),
    ).verdict.causes;

  it.each([
    [
      "5.x",
      "LOG-08",
      "[WorkflowEngine] Workflow wf-1 is unavailable (missing content or visibility rules not satisfied) — activation from LAUNCHER aborted",
    ],
    [
      "5.x",
      "LOG-09",
      "User preference not saved: the stored one could not be read",
    ],
    [
      "5.x",
      "LOG-10",
      "Window script is not responding; page window variables are unavailable",
    ],
    ["5.x", "LOG-11", "Uncaught Error: Operation failed after 15 attempts'"],
    [
      "5.x",
      "LOG-12",
      "[ScriptRunner] Application script failed {script: return a.b, error: TypeError: a is null}",
    ],
    [
      "5.x",
      "LOG-13",
      "[ScriptRunner] Application script failed {script: letzNavApi.flow.next(), error: ReferenceError: letzNavApi is not defined}",
    ],
    [
      "5.x",
      "LOG-14",
      "[ScriptRunner] Application script failed {script: return poll(), error: Error: Script did not finish within 5000 ms}",
    ],
    [
      "4.x",
      "LOG-15",
      "error while compiling script for rule SyntaxError: Unexpected token",
    ],
    [
      "4.x",
      "LOG-15",
      "error while executing script for rule TypeError: x is null",
    ],
    [
      "4.x",
      "LOG-16",
      "Error while segmentation script execution:  TypeError: x is null",
    ],
    [
      "4.x",
      "LOG-17",
      "@Apty: Cannot Detect Active Segments! TypeError: x is null",
    ],
    [
      "4.x",
      "LOG-18",
      "[Apty Player Logs] workflow step failed: element not found within threshold",
    ],
    [
      "4.x",
      "LOG-19",
      "[Apty Player Logs] workflow steps unavailable at play time",
    ],
    [
      "4.x",
      "LOG-20",
      "[Apty Player Logs] CDN request failed, using fallback content",
    ],
    ["4.x", "LOG-21", "[Apty Player Logs] player root saga crashed"],
  ] as const)("%s %s: reads its message, and only for that player", (version, ruleId, message) => {
    expect(causesOf(version, message).map((c) => c.ruleId)).toEqual([ruleId]);
    expect(causesOf(version === "4.x" ? "5.x" : "4.x", message)).toEqual([]);
  });

  it("says what asked for the workflow, and from which release a message is logged", () => {
    const line =
      "Workflow wf-1 is unavailable (missing content or visibility rules not satisfied) — activation from LAUNCHER aborted";
    expect(causesOf("5.x", line)[0]?.evidence).toEqual([
      `page console: "${line}" (1×)`,
    ]);
    expect(
      causesOf(
        "5.x",
        "User preference not saved: the stored one could not be read",
      )[0]?.evidence[0],
    ).toMatch(/logged from player 5\.2\.5 on$/);
  });

  it("names a player's message when the files do not tell the version", () => {
    const { causes } = diagnoseLogsAndErrors(
      evidence({
        calls: [],
        ...pageLines([
          {
            level: "warn",
            message: "@Apty: Cannot Detect Active Segments! TypeError",
          },
        ]),
      }),
    ).verdict;
    expect(causes.map((c) => c.ruleId)).toEqual(["LOG-17"]);
  });
});
