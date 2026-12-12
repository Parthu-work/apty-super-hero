import { describe, expect, it } from "vitest";

// Importing the tool registry barrel transitively loads
// `InterventionManager.getInstance()` at module scope, which wires up
// `chrome.tabs` listeners. Stub just enough of `chrome` for that
// module-level side effect to no-op — this test never drives interventions.
(globalThis as { chrome?: unknown }).chrome = {
  tabs: {
    onActivated: { addListener: () => {} },
    onUpdated: { addListener: () => {} },
    onRemoved: { addListener: () => {} },
  },
  runtime: { onMessage: { addListener: () => {} } },
};

const { allBrowserTools, browserToolGroups } = await import("./index.js");
const { hasSymptomWord } = await import("../kb/kb-intent.js");
const {
  createStickyToolSelector,
  selectRelevantTools,
  TOOL_ROUTE_BUDGETS,
  toolRouteOf,
} = await import("./tool-relevance.js");

function names(tools: { name: string }[]): string[] {
  return tools.map((t) => t.name).sort();
}

describe("selectRelevantTools", () => {
  it("never offers the model a tool that can approve a risky action", () => {
    for (const tool of allBrowserTools) {
      expect(tool.name).not.toBe("confirm_risky_action");
      expect(JSON.stringify(tool)).not.toMatch(/userConfirmed|approvalId/);
    }
  });

  it("returns no tools for casual chat", () => {
    for (const message of ["hi", "thanks!", "hello", "ok"]) {
      expect(selectRelevantTools(message)).toEqual([]);
    }
  });

  it("returns page + selector tools for a DOM/page question", () => {
    const result = selectRelevantTools(
      "what is the DOM structure of this page and can you highlight the submit button element",
    );
    const resultNames = new Set(names(result));
    for (const tool of browserToolGroups.page) {
      expect(resultNames.has(tool.name)).toBe(true);
    }
  });

  it("returns apty + investigation tools for an Apty debugging question", () => {
    const result = selectRelevantTools(
      "the Apty widget tooltip isn't showing up, can you investigate why",
    );
    const resultNames = new Set(names(result));
    for (const tool of browserToolGroups.apty) {
      expect(resultNames.has(tool.name)).toBe(true);
    }
    for (const tool of browserToolGroups.investigation) {
      expect(resultNames.has(tool.name)).toBe(true);
    }
  });

  it("returns network/devtools tools for a network debugging question", () => {
    const result = selectRelevantTools(
      "why is this network request failing, check the console error too",
    );
    const resultNames = new Set(names(result));
    for (const tool of browserToolGroups.devtools) {
      expect(resultNames.has(tool.name)).toBe(true);
    }
    for (const tool of browserToolGroups.networkCapture) {
      expect(resultNames.has(tool.name)).toBe(true);
    }
  });

  it("returns extension-network tools for an Apty Client resource request, generically for any resource name", () => {
    for (const message of [
      "get segments.json",
      "get app.json",
      "get flow.json",
      "what resources did Apty Client load?",
    ]) {
      const result = selectRelevantTools(message);
      const resultNames = new Set(names(result));
      for (const tool of browserToolGroups.extensionNetwork) {
        expect(resultNames.has(tool.name)).toBe(true);
      }
    }
  });

  it("offers no investigation tools for a request that only fetches a file", () => {
    const investigationNames = new Set(
      names(browserToolGroups.investigation as { name: string }[]),
    );
    for (const message of [
      "get config.json",
      "Please show segments.json from the Apty Client",
      "can you read app.json",
    ]) {
      const offered = names(selectRelevantTools(message));
      expect(offered.filter((n) => investigationNames.has(n))).toEqual([]);
    }

    const debugging = names(
      selectRelevantTools("get config.json and investigate why it fails"),
    );
    expect(debugging.some((n) => investigationNames.has(n))).toBe(true);
    const question = names(selectRelevantTools("why is segments.json empty"));
    expect(question.some((n) => investigationNames.has(n))).toBe(true);
  });

  it("falls back to a minimal grounding set for an ambiguous non-casual message", () => {
    const result = selectRelevantTools(
      "can you help me understand what is happening right now",
    );
    expect(result.length).toBeGreaterThan(0);
    const resultNames = new Set(names(result));
    for (const tool of browserToolGroups.tabs) {
      expect(resultNames.has(tool.name)).toBe(true);
    }
  });

  it("never returns duplicate tools across overlapping categories", () => {
    const result = selectRelevantTools(
      "investigate why the Apty widget's network requests are failing and check devtools",
    );
    const resultNames = names(result);
    expect(new Set(resultNames).size).toBe(resultNames.length);
  });

  it("only ever returns tools that exist in the full registry", () => {
    const allNames = new Set(names(allBrowserTools));
    const result = selectRelevantTools(
      "get segments.json from Apty Client and investigate the widget",
    );
    for (const tool of result) {
      expect(allNames.has(tool.name)).toBe(true);
    }
  });
});

describe("tool order", () => {
  it("is the registry's, however the groups were matched, so equal sets send equal schemas", () => {
    const implied = createStickyToolSelector({
      investigationStarted: () => true,
    })("check the apty client service worker", "s-order");
    const keyword = selectRelevantTools(
      "investigate the apty client service worker",
    );

    expect(names(implied)).toEqual(names(keyword));
    expect(implied.map((t) => t.name)).toEqual(keyword.map((t) => t.name));
  });
});

describe("createStickyToolSelector", () => {
  const investigation = "investigate why the apty widget is broken here";

  it("keeps the chat's earlier tools for a short follow-up such as 'ok go ahead'", () => {
    const select = createStickyToolSelector();

    const first = select(investigation, "s-1");
    const followUp = select("ok go ahead", "s-1");

    expect(selectRelevantTools("ok go ahead")).toEqual([]);
    expect(names(followUp)).toEqual(names(first));
  });

  it("adds the current message's tools to the remembered ones", () => {
    const select = createStickyToolSelector();
    select(investigation, "s-1");

    const both = names(select("now take a screenshot", "s-1"));

    expect(both).toEqual(
      expect.arrayContaining(["capture_screenshot", "start_investigation"]),
    );
  });

  it("remembers only the last three tool-using turns", () => {
    const select = createStickyToolSelector();
    select(investigation, "s-1");
    select("take a screenshot", "s-1");
    select("switch to the other tab", "s-1");
    select("highlight the save button", "s-1");

    const followUp = names(select("ok", "s-1"));

    expect(followUp).not.toContain("start_investigation");
    expect(followUp).toEqual(
      expect.arrayContaining(["capture_screenshot", "switch_to_tab"]),
    );
  });

  it("keeps each chat's memory apart, and has none without a session", () => {
    const select = createStickyToolSelector();
    select(investigation, "s-1");

    expect(select("ok go ahead", "s-2")).toEqual([]);
    expect(select("ok go ahead", null)).toEqual([]);
    select(investigation, null);
    expect(select("ok go ahead", null)).toEqual([]);
  });

  it("forgets the oldest chat once it holds the most it keeps", () => {
    const select = createStickyToolSelector({ maxSessions: 2 });
    select(investigation, "s-1");
    select(investigation, "s-2");
    select(investigation, "s-3");

    expect(select("ok", "s-1")).toEqual([]);
    expect(select("ok", "s-3").length).toBeGreaterThan(0);
  });
});

describe("run_diagnosis for selector and page questions (N8)", () => {
  it("is offered when a message says an element is not found, a selector broke or nothing can be selected", () => {
    for (const message of [
      "investigate why the Save tooltip selector stopped working",
      "Apty cannot find the element for the Save tooltip",
      "investigate why Apty cannot select any elements on this page",
      "the workflow fails at step 3, investigate",
    ]) {
      expect(names(selectRelevantTools(message))).toContain("run_diagnosis");
    }
  });
});

describe("run_diagnosis for Ask Dapty questions", () => {
  it("is offered when a message is about the Widget's AI assistant", () => {
    for (const message of [
      "Ask Dapty suggested a workflow that does not exist",
      "why did dapty answer with the wrong article",
      "the AI assistant in the widget gives no sources",
      "the ai chat shows an error after my question",
      "check the widget chat for this user",
      "the chatbot recommends a deleted flow",
      "为什么助手推荐的流程打不开",
    ]) {
      expect(names(selectRelevantTools(message))).toContain("run_diagnosis");
    }
  });

  it("is not offered for a chat about something else", () => {
    expect(
      names(selectRelevantTools("please summarize the chat history above")),
    ).not.toContain("run_diagnosis");
  });
});

describe("a file request after an investigation (P1-1)", () => {
  it("gets the file tools only, not the investigation it follows", () => {
    const select = createStickyToolSelector();
    select("investigate why the apty widget is broken here", "s-1");

    const fetch = names(select("get the data from segments.json", "s-1"));

    expect(fetch).toEqual(
      names(selectRelevantTools("get the data from segments.json")),
    );
    expect(fetch).not.toContain("start_investigation");
  });
});

describe("search_kb, removed with the local KB packs (owner U-3)", () => {
  it("is in no tool group and is offered for no message", () => {
    expect(names(allBrowserTools as { name: string }[])).not.toContain(
      "search_kb",
    );
    const select = createStickyToolSelector();
    for (const message of [
      "the widget is not showing for this user",
      "which setting in Admin hides it",
      "what does flow.json mean",
      "the tooltip flickers on the page",
      "how do I add a workflow to a segment",
    ]) {
      expect(names(selectRelevantTools(message)), message).not.toContain(
        "search_kb",
      );
      expect(names(select(message, "s-kb")), message).not.toContain(
        "search_kb",
      );
    }
  });
});

describe("tool routes (KB-RAG K27, F1)", () => {
  const investigationNames = new Set(
    names(browserToolGroups.investigation as { name: string }[]),
  );

  it("offers a file-meaning question the Client file-read tools, within the file budget", () => {
    for (const message of [
      "what does flow.json mean",
      "from flows.json check if workflow Alpha is in segment Beta",
    ]) {
      const offered = names(selectRelevantTools(message));
      expect(toolRouteOf(message)).toBe("file");
      expect(offered.length).toBeLessThanOrEqual(TOOL_ROUTE_BUDGETS.file ?? 0);
      expect(offered).toEqual(
        expect.arrayContaining(["inspect_extension_network"]),
      );
      expect(offered.filter((n) => investigationNames.has(n))).toEqual([]);
    }
  });

  it("offers the published-content tools when the SE gives Apty IDs, within the file budget", () => {
    const message =
      "get tooltip.json for tenant id 0f00 and environment id 0e02";
    const offered = names(selectRelevantTools(message));
    expect(toolRouteOf(message)).toBe("file");
    expect(offered.length).toBeLessThanOrEqual(TOOL_ROUTE_BUDGETS.file ?? 0);
    expect(offered).toEqual(
      expect.arrayContaining([
        "resolve_apty_context",
        "list_apty_files",
        "fetch_apty_file",
        "inspect_extension_network",
      ]),
    );
    expect(
      names(selectRelevantTools("what does flow.json mean")),
    ).not.toContain("fetch_apty_file");
  });

  it("offers a question about what the content holds the published files too, so it is answered without the Apty Client", () => {
    const message = "what is the rule present for the widget";
    const offered = names(selectRelevantTools(message));
    expect(toolRouteOf(message)).toBe("file");
    expect(offered.length).toBeLessThanOrEqual(TOOL_ROUTE_BUDGETS.file ?? 0);
    expect(offered).toEqual(
      expect.arrayContaining([
        "connect_apty_client",
        "resolve_apty_context",
        "list_apty_files",
        "fetch_apty_file",
      ]),
    );
  });

  it("offers a symptom question the investigation basics, 12 or fewer", () => {
    for (const message of [
      "the tooltip keeps flickering on this page",
      "why isn't my Apty widget showing",
      "workflow is published but not showing in the widget",
    ]) {
      const offered = names(selectRelevantTools(message));
      expect(toolRouteOf(message)).toBe("symptom");
      expect(offered.length).toBeLessThanOrEqual(
        TOOL_ROUTE_BUDGETS.symptom ?? 0,
      );
      expect(offered).toContain("start_investigation");
      expect(offered).not.toContain("record_verification_attempt");
    }
  });

  it("offers the whole investigation set once an investigation has started, and keeps it for the chat", () => {
    let started = false;
    const select = createStickyToolSelector({
      investigationStarted: () => started,
    });
    const before = names(select("why isn't my Apty widget showing", "s-1"));
    expect(before).not.toContain("record_verification_attempt");
    started = true;
    const after = names(select("and the tooltip too", "s-1"));
    for (const name of investigationNames) expect(after).toContain(name);
  });

  it("offers the whole set when the SE asks for an investigation", () => {
    const offered = names(
      selectRelevantTools("investigate why the apty widget is broken"),
    );
    expect(toolRouteOf("investigate why the apty widget is broken")).toBe(
      "investigation",
    );
    for (const name of investigationNames) expect(offered).toContain(name);
  });
});

describe("content lookups (KB-RAG K27, F5)", () => {
  it("offers the Client file-read tools for a question about a workflow in a segment, within the file budget", () => {
    for (const message of [
      "check if Alpha Ledger Page workflow is present in all-users segment",
      "does the Beta segment contain the onboarding flow",
      "which rules are assigned to this launcher",
      "show me what workflow.json says about Alpha",
      "is Gamma in segment.json",
    ]) {
      const offered = names(selectRelevantTools(message));
      expect(offered, message).toContain("inspect_extension_network");
      expect(offered.length, message).toBeLessThanOrEqual(
        TOOL_ROUTE_BUDGETS.file ?? 0,
      );
    }
  });

  it("does not for a casual message or one about something else", () => {
    for (const message of [
      "thanks, that helps",
      "the weather in the region is nice",
      "click the button in the header",
    ]) {
      expect(names(selectRelevantTools(message)), message).not.toContain(
        "inspect_extension_network",
      );
    }
  });
});

describe("a symptom takes the symptom route (KB-RAG K28, F4)", () => {
  it.each([
    "widget is missing",
    "workflow not working",
    "the tooltip balloon flickers",
    "the widget is not showing",
  ])("within the symptom budget: %s", (message) => {
    const offered = names(selectRelevantTools(message));
    expect(toolRouteOf(message)).toBe("symptom");
    expect(offered.length).toBeLessThanOrEqual(TOOL_ROUTE_BUDGETS.symptom ?? 0);
    expect(hasSymptomWord(message)).toBe(true);
  });
});

describe("an Apty question gets the tools that read the published content", () => {
  it.each([
    "why quarter close review is not visible in the widget?",
    "why code hint tooltip is not appearing on ledger page?",
    "explain the entry point rule for Open Vendor Claim",
    "why I am not able to see worklfow error review in finance segment",
    "the tooltip balloon flickers",
  ])("within the symptom budget: %s", (message) => {
    const offered = names(selectRelevantTools(message));
    expect(toolRouteOf(message)).toBe("symptom");
    expect(offered.length).toBeLessThanOrEqual(TOOL_ROUTE_BUDGETS.symptom ?? 0);
    expect(offered).toEqual(
      expect.arrayContaining([
        "run_diagnosis",
        "resolve_apty_context",
        "list_apty_files",
        "fetch_apty_file",
      ]),
    );
  });

  it("and the whole set when the SE asks for an investigation", () => {
    expect(
      names(
        selectRelevantTools("investigate why the code hint tooltip is missing"),
      ),
    ).toEqual(expect.arrayContaining(["list_apty_files", "fetch_apty_file"]));
  });

  it("not a message about something other than Apty", () => {
    expect(
      names(selectRelevantTools("the weather in the region is nice")),
    ).not.toContain("fetch_apty_file");
  });
});

describe("questions the 2026-12-08 hand test asked with page-reading tools missing", () => {
  it.each([
    "why create report button is disabled on this page?",
    "why is the save button greyed out",
    "the submit button is not clickable",
  ])("an element's state reads the element and the console, offering no action tool: %s", (message) => {
    const offered = names(selectRelevantTools(message));
    expect(toolRouteOf(message)).toBe("symptom");
    expect(offered.length).toBeLessThanOrEqual(TOOL_ROUTE_BUDGETS.symptom ?? 0);
    expect(offered).toEqual(
      expect.arrayContaining([
        "search_elements",
        "analyze_element_selectors",
        "get_runtime_diagnostics",
      ]),
    );
    expect(offered).not.toContain("click");
    expect(offered).not.toContain("fill_form");
  });

  it.each([
    "could you check if any custom script is being applied",
    "is there a custom script on this page",
    "is any custom javascript injected here",
  ])("a custom script question reads the application script and the Apty logs: %s", (message) => {
    const offered = names(selectRelevantTools(message));
    expect(toolRouteOf(message)).toBe("symptom");
    expect(offered.length).toBeLessThanOrEqual(TOOL_ROUTE_BUDGETS.symptom ?? 0);
    expect(offered).toEqual(
      expect.arrayContaining([
        "run_diagnosis",
        "fetch_apty_file",
        "get_apty_page_logs",
      ]),
    );
  });

  it("a request to press a button still gets the action tools", () => {
    expect(names(selectRelevantTools("click the save button"))).toContain(
      "click",
    );
  });
});

describe("a tool that says to page with get_evidence_json comes with it (hand test 2026-12-08)", () => {
  const PAGES_WITH = [
    "fetch_apty_file",
    "inspect_extension_network",
    "get_investigation_timeline",
  ];
  it.each([
    "How to plan quarterly reports workflow is not visible in widget",
    "why code hint tooltip is not appearing on ledger page?",
    "could you check if any custom script is being applied",
    "explain the entry point rule for Open Vendor Claim",
    "get segments.json",
    "investigate why the code hint tooltip is missing",
  ])("%s", (message) => {
    const offered = names(selectRelevantTools(message));
    expect(offered.some((n) => PAGES_WITH.includes(n))).toBe(true);
    expect(offered).toContain("get_evidence_json");
    const budget = TOOL_ROUTE_BUDGETS[toolRouteOf(message)];
    if (budget !== null) expect(offered.length).toBeLessThanOrEqual(budget);
  });
});

describe("the pager is sent only once a body is recorded (request budget)", () => {
  it("is off for a conversation with no evidence and on after a paged tool records one", async () => {
    const { clearEvidence, recordEvidence } = await import(
      "../apty/evidence-store.js"
    );
    const pager = selectRelevantTools("why isn't my Apty widget showing").find(
      (t) => t.name === "get_evidence_json",
    );
    const enabled = (conversationId: string) =>
      (
        pager?.isEnabled as unknown as (ctx: {
          context: { conversationId: string };
        }) => Promise<boolean>
      )({ context: { conversationId } });
    expect(await enabled("pager-conv")).toBe(false);
    recordEvidence({
      conversationId: "pager-conv",
      source: "network",
      type: "response",
      timestamp: 1,
      data: { body: "[]" },
    });
    expect(await enabled("pager-conv")).toBe(true);
    expect(await enabled("other-conv")).toBe(false);
    clearEvidence("pager-conv");
  });
});

describe("the sticky selector records what the SE typed (hand test 2026-12-08)", () => {
  it("for a turn the local answers did not see, such as one sent past them", async () => {
    const { saidIn } = await import("../apty/case-run/said-ids.js");
    const select = createStickyToolSelector({
      investigationStarted: () => false,
    });
    select("use env 0e000000-0000-7000-8000-0000000000cc", "sticky-said");
    expect(
      saidIn("sticky-said")?.has("0e000000-0000-7000-8000-0000000000cc"),
    ).toBe(true);
    select("hello", null);
    expect(saidIn("null")).toBeUndefined();
  });
});
