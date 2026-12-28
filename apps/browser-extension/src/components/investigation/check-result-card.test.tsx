import { diagnoseContentNotVisible } from "@apty/browser-runtime/apty/diagnosis/content-not-visible";
import {
  capture,
  evidenceFrom,
} from "@apty/browser-runtime/apty/diagnosis/diagnosis-test-utils";
import { diagnoseElementNotFound } from "@apty/browser-runtime/apty/diagnosis/element-not-found";
import tourSteps from "@apty/browser-runtime/apty/diagnosis/fixtures/content-5x/workflow-0c000000-0000-7000-8000-000000000002.json";
import { withStartStepElement5x } from "@apty/browser-runtime/apty/diagnosis/launch-element-5x";
import { diagnoseLogsAndErrors } from "@apty/browser-runtime/apty/diagnosis/logs-and-errors";
import { diagnosePageReadiness } from "@apty/browser-runtime/apty/diagnosis/page-readiness";
import { withPausedRules } from "@apty/browser-runtime/apty/diagnosis/paused-rules";
import type { ClientEvidence } from "@apty/browser-runtime/apty/diagnosis/types";
import { diagnoseWidgetNotVisible } from "@apty/browser-runtime/apty/diagnosis/widget-not-visible";
import { diagnoseWidgetNotVisible4x } from "@apty/browser-runtime/apty/diagnosis/widget-not-visible-4x";
import type { UIToolPart } from "@apty/ui/types";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// The card's steps come from a loaded pack; here, where they are placed.
vi.mock("./no-cause-card-layers", () => ({
  NoCauseCardLayers: ({ pageId }: { pageId: string }) => (
    <div data-testid="no-cause-card">{pageId}</div>
  ),
}));

import { AptyToolDisplay } from "./apty-tool-display";
import { CheckResultCard } from "./check-result-card";

function tool(output: unknown): UIToolPart {
  return {
    type: "tool",
    toolName: "run_diagnosis",
    toolCallId: "call-1",
    input: { kind: "workflow" },
    output,
    state: "completed",
  };
}

const check = (query?: string, evidence = evidenceFrom(capture())) =>
  diagnoseContentNotVisible(evidence, "workflow", query);

const CHECKLIST = [
  {
    id: "context",
    group: "Context" as const,
    label: "Apty 5.x",
    status: "pass" as const,
    source: "page" as const,
    version: "5.x" as const,
  },
  {
    id: "item",
    group: "Item" as const,
    label: "Hidden from the widget",
    status: "fail" as const,
    source: "agent" as const,
    version: "5.x" as const,
  },
];

describe("CheckResultCard", () => {
  it("shows the cause with its fix, evidence, rule and KB card", () => {
    render(<CheckResultCard tool={tool(check("Take a tour"))} />);

    const card = screen.getByRole("region", {
      name: "Why “Take a tour” may not be visible",
    });
    expect(within(card).getByText("Cause found")).toBeInTheDocument();
    expect(
      within(card).getAllByText("“Hide from widget” is on for “Take a tour”."),
    ).toHaveLength(2);
    expect(
      within(card).getByText(
        "In Studio, clear “Hide from widget” in its settings and publish.",
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("workflow.json: hideFromWidget = true"),
    ).toBeInTheDocument();
    expect(within(card).getByText("Rule CNV-03")).toBeInTheDocument();
    const links = within(card).getAllByRole("link", {
      name: /KB card 1496842241/,
    });
    expect(links[0]).toHaveAttribute(
      "href",
      "https://apty.atlassian.net/wiki/spaces/A5PKH/pages/1496842241",
    );
  });

  it("says a paused check is paused and what to collect, and nothing about its cause", () => {
    render(
      <CheckResultCard
        tool={tool(
          withPausedRules(check("Take a tour"), {
            kind: "active",
            policy: { disabledRules: ["CNV-03"] },
          }),
        )}
      />,
    );

    expect(screen.getByTestId("verdict-result")).toHaveTextContent(
      /^This check is paused; collect: the item's name, its settings in Studio/,
    );
    expect(screen.queryByText(/“Hide from widget” is on/)).toBeNull();
  });

  it("says what is left to the browser when the files show no blocker", () => {
    render(<CheckResultCard tool={tool(check("Create a lead"))} />);

    expect(
      screen.getByText("Needs a check in the browser"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "The files show no blocker. What is left is decided in the browser.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Test as a user known to match the segment, and confirm the widget shows for that user.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The user must match one of: Sales team", {
        exact: false,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not checked from the files")).toBeInTheDocument();
    expect(
      screen.getByText("Whether this user matches a segment's rule"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "From 5.x code, commit 3f3adba, compared with rc-5.2.5 (7136bd4); from code, not runtime-verified. Confidence: likely.",
      ),
    ).toBeInTheDocument();
  });

  describe("Ask Dapty (SE flow WP11)", () => {
    const nothingFound = () => {
      const result = check("Create a lead");
      return {
        ...result,
        cardPageId: result.cardPageId || "123",
        verdict: { ...result.verdict, status: "no_cause_in_data" as const },
      };
    };

    it("shows a KB answer as guidance, outside the issues, and holds the card back", () => {
      const result = {
        ...nothingFound(),
        askDapty: {
          kind: "kb_answer",
          label: "Ask Dapty asked: answered from the KB",
          guidance: {
            title: "Ask Dapty guidance · KB",
            text: "Open the tab [1]. ![x](https://img.example.com/a.png)",
          },
          cardsGateOpen: false,
        },
      };
      render(<CheckResultCard tool={tool(result)} />);

      const guidance = screen.getByRole("region", {
        name: "Ask Dapty guidance · KB",
      });
      expect(guidance).toHaveTextContent("Open the tab [1].");
      expect(within(guidance).queryByRole("img")).toBeNull();
      expect(within(guidance).queryByRole("link")).toBeNull();
      expect(screen.queryByTestId("no-cause-card")).toBeNull();
    });

    it("shows no KB card and no pack hint when Ask Dapty gave up, whatever it carries (owner U-3)", () => {
      render(
        <CheckResultCard
          tool={tool({
            ...nothingFound(),
            askDapty: {
              kind: "gave_up",
              label: "Ask Dapty asked: gave up",
              cardsGateOpen: true,
              cardsUnavailable: "no_pack",
              card: {
                query: "workflow does not start",
                result: { status: "ok", source: "kb", results: [] },
              },
            },
          })}
        />,
      );
      expect(screen.getByTestId("ask-dapty-row")).toHaveTextContent(
        "Ask Dapty asked: gave up",
      );
      expect(
        screen.queryByRole("region", { name: "KB cards that match" }),
      ).toBeNull();
      expect(screen.queryByTestId("kb-cards-unavailable")).toBeNull();
    });

    it("after a timeout says so and offers Retry, which asks Ask Dapty again for the case (owner A4)", async () => {
      const { ChatContext } = await import("@apty/ui/components/chatbot");
      const sendMessage = vi.fn(async () => {});
      const timedOut = {
        kind: "error",
        label: "Ask Dapty didn't answer in time",
        cardsGateOpen: true,
        retry: true,
      };
      const { rerender } = render(
        <ChatContext.Provider value={{ status: "idle", sendMessage } as never}>
          <CheckResultCard
            tool={tool({
              ...nothingFound(),
              caseRun: {
                status: "clear",
                headline: "No issue found in Apty's data",
                version: "5.x",
                symptoms: ["S-LIST"],
                issues: [],
                candidates: [],
                notChecked: [],
                rows: [],
                question: "Create a lead is missing",
              },
              askDapty: timedOut,
            })}
          />
        </ChatContext.Provider>,
      );
      expect(screen.getByTestId("ask-dapty-row")).toHaveTextContent(
        "Ask Dapty didn't answer in time",
      );
      fireEvent.click(screen.getByRole("button", { name: "Retry Ask Dapty" }));
      expect(sendMessage).toHaveBeenCalledWith(
        "Create a lead is missing",
        undefined,
        undefined,
        { runCheck: { packId: "ask-dapty" } },
      );

      rerender(
        <ChatContext.Provider value={{ status: "idle", sendMessage } as never}>
          <AptyToolDisplay
            tool={{
              ...tool({
                askDapty: {
                  kind: "kb_answer",
                  label: "Ask Dapty asked: answered from the KB",
                  guidance: {
                    title: "Ask Dapty guidance · KB · Apty 5.x",
                    text: "Open the tab [1].",
                  },
                  cardsGateOpen: false,
                },
              }),
              toolName: "ask_dapty_retry",
            }}
          />
        </ChatContext.Provider>,
      );
      expect(
        screen.getByRole("region", { name: "Ask Dapty guidance · KB" }),
      ).toHaveTextContent("Open the tab [1].");
      expect(
        screen.queryByRole("button", { name: "Retry Ask Dapty" }),
      ).toBeNull();
    });

    it("names the outcome when Ask Dapty gave up, with no pack card (owner U-3)", () => {
      const plain = nothingFound();
      render(
        <CheckResultCard
          tool={tool({
            ...plain,
            askDapty: {
              kind: "gave_up",
              label: "Ask Dapty asked: gave up",
              cardsGateOpen: true,
            },
          })}
        />,
      );
      expect(screen.getByTestId("ask-dapty-row")).toHaveTextContent(
        "Ask Dapty asked: gave up",
      );
      expect(screen.queryByTestId("ask-dapty-guidance")).toBeNull();
      expect(screen.queryByTestId("no-cause-card")).toBeNull();
    });
  });

  describe("the case result (SE flow WP10)", () => {
    const caseRun = {
      status: "issues" as const,
      headline: "Issues found, please fix all of these",
      version: "4.x" as const,
      symptoms: ["S-LIST" as const],
      issues: [
        {
          ruleId: "FL4-F4-05",
          group: "Item" as const,
          kind: "issue" as const,
          summary:
            "“Close a deal” is hidden from the widget (flow.json hideInWidget).",
          fix: "In 4.x Studio, clear the flow's hide-in-widget option, publish and reload.",
          evidence: ["flow.json: hideInWidget = true"],
          subject: "18516",
        },
      ],
      candidates: [],
      notChecked: [],
      rows: [],
      question: "Close a deal is missing from the widget",
    };
    const fourX = {
      packId: "content-not-visible",
      cardPageId: "",
      verifiedOn: "4.x code",
      aptyVersion: "4.x",
      subject: { kind: "workflow", query: "Close a deal", matched: [] },
      gates: [],
      verdict: {
        status: "cause_found",
        headline: caseRun.headline,
        causes: [],
      },
      confidence: "likely",
      files: [],
      notChecked: [],
      caseRun,
    };

    it.each([
      [["S-LIST"], "Why “Close a deal” may not be visible"],
      [["S-AUTO"], "Why “Close a deal” may not start by itself"],
      [["S-LAUNCH"], "Why “Close a deal” may not open"],
      [["S-STEP"], "Why “Close a deal” may be stuck or end early"],
      [
        ["S-LAUNCH", "S-AUTO"],
        "Why “Close a deal” may not open or start by itself",
      ],
      [
        ["S-VALIDATION"],
        "Why the “Close a deal” validation may not check its field or hold its button",
      ],
      [["S-TOOLTIP", "S-LAUNCHER"], "Why “Close a deal” may not be visible"],
    ])("titles the card by the symptom %j (A-2)", (symptoms, name) => {
      render(
        <CheckResultCard
          tool={tool({ ...fourX, caseRun: { ...caseRun, symptoms } })}
        />,
      );
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    });

    it.each([
      [["S-LINK"], "Why “Close a deal” may not open from its link"],
      [["S-SAVE"], "Why “Close a deal” may not stay in Saved"],
      [["S-REMIND"], "Why the reminder for “Close a deal” may not show"],
      [
        ["S-LOCALE"],
        "Why “Close a deal” may not show in the reader's language",
      ],
      [
        ["S-ONBOARD"],
        "Why the onboarding task “Close a deal” may not show or tick",
      ],
      [["S-LAUNCH", "S-LINK"], "Why “Close a deal” may not open"],
    ])("titles a Phase 3 case by the symptom %j", (symptoms, name) => {
      render(
        <CheckResultCard
          tool={tool({ ...fourX, caseRun: { ...caseRun, symptoms } })}
        />,
      );
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    });

    it.each([
      ["shown", "Why “Close a deal” shows more widely than it should"],
      ["often", "Why “Close a deal” starts more often than it should"],
      ["script", "Why an Apty script runs again and again"],
    ])("titles a complaint of too much by what there is too much of: %s", (excess, name) => {
      render(
        <CheckResultCard tool={tool({ ...fourX, rulesAsked: true, excess })} />,
      );
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    });

    it("offers to read the Client's version when a row depends on it", async () => {
      vi.stubGlobal("chrome", {
        ...globalThis.chrome,
        permissions: { contains: vi.fn(async () => false) },
      });
      const row = {
        id: "AN4-A4-11",
        group: "Audience" as const,
        label: "Segments",
        status: "unknown" as const,
        source: "file" as const,
        version: "4.x" as const,
      };
      const card = (needsClientVersion?: boolean) => (
        <CheckResultCard
          tool={tool({
            ...fourX,
            caseRun: {
              ...caseRun,
              rows: [
                {
                  ...row,
                  ...(needsClientVersion ? { needsClientVersion } : {}),
                },
              ],
            },
          })}
        />
      );
      const button = {
        name: "Let the Agent read the Apty Client's version",
      };
      const { unmount } = render(card(true));
      expect(await screen.findByRole("button", button)).toBeInTheDocument();
      unmount();
      render(card());
      expect(screen.queryByRole("button", button)).toBeNull();
    });

    it.each([
      [["S-LINK"], "Why the Apty link may not open"],
      [["S-SAVE"], "Why saved items may not stay saved"],
      [["S-REMIND"], "Why the reminder may not show"],
      [["S-LOCALE"], "Why Apty may show the wrong language"],
      [["S-ONBOARD"], "Why the onboarding tasks may not show or tick"],
    ])("titles a Phase 3 case with no item named by the symptom %j", (symptoms, name) => {
      render(
        <CheckResultCard
          tool={tool({
            ...fourX,
            subject: { kind: "workflow", matched: [] },
            caseRun: { ...caseRun, symptoms },
          })}
        />,
      );
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    });

    it("titles a question that only asks for the rules as the item's rules, not as a failure", () => {
      render(
        <CheckResultCard
          tool={tool({
            ...fourX,
            rulesAsked: true,
            itemRules: [],
          })}
        />,
      );
      expect(
        screen.getByRole("region", { name: "The rules of “Close a deal”" }),
      ).toBeInTheDocument();
    });

    it("shows a rules question's rules with no verdict that no cause was found", () => {
      render(
        <CheckResultCard
          tool={tool({
            ...fourX,
            verdict: {
              status: "no_cause_in_data",
              headline: "No cause found in the files.",
              causes: [],
            },
            rulesAsked: true,
            itemRules: [],
          })}
        />,
      );
      expect(screen.getByTestId("verdict-result")).toHaveTextContent(
        "Its rules as published, with each one's result on this page:",
      );
      expect(
        screen.queryByText("No cause in the files"),
      ).not.toBeInTheDocument();
    });

    it("says no item has the name as typed when the item checked only contains it", () => {
      render(
        <CheckResultCard
          tool={tool({
            ...fourX,
            subject: { ...fourX.subject, name: "Close a deal" },
            namedAs: { typed: "deal", name: "Close a deal" },
          })}
        />,
      );
      expect(screen.getByTestId("named-as")).toHaveTextContent(
        "No workflow is named “deal”: this checks “Close a deal”, the only one whose name contains it. If “deal” is the exact name, it is not published in this environment.",
      );
    });

    it("says what the item is when the message calls it another kind", () => {
      render(
        <CheckResultCard
          tool={tool({
            ...fourX,
            subject: { ...fourX.subject, name: "Close a deal" },
            saidKind: "tooltip",
          })}
        />,
      );
      expect(screen.getByTestId("said-kind")).toHaveTextContent(
        "No tooltip is named “Close a deal”: it is a published workflow, and this checks it.",
      );
    });

    it("keeps the element check's own title for a validation case", () => {
      render(
        <CheckResultCard
          tool={tool({
            ...fourX,
            packId: "element-not-found",
            caseRun: { ...caseRun, symptoms: ["S-VALIDATION"] },
          })}
        />,
      );
      expect(
        screen.getByRole("region", {
          name: "Why Apty may not find the element of “Close a deal”",
        }),
      ).toBeInTheDocument();
    });

    it("shows the case result in the check's card, then the guidance once it arrives", () => {
      const { rerender } = render(<CheckResultCard tool={tool(fourX)} />);
      expect(screen.getByTestId("case-result")).toHaveAttribute(
        "data-status",
        "issues",
      );
      expect(
        screen.getByText("flow.json: hideInWidget = true"),
      ).toBeInTheDocument();
      expect(screen.queryByTestId("ask-dapty-guidance")).toBeNull();
      rerender(
        <CheckResultCard
          tool={tool({
            ...fourX,
            askDapty: {
              kind: "kb_answer",
              label: "Ask Dapty asked: answered from the KB",
              guidance: {
                title: "Ask Dapty guidance · KB",
                text: "Open Studio.",
              },
              cardsGateOpen: false,
            },
          })}
        />,
      );
      expect(screen.getByTestId("ask-dapty-guidance")).toHaveTextContent(
        "Open Studio.",
      );
    });

    it("copies the case for support with Copy answer: rule IDs, statuses and citations, with no item ID", async () => {
      const { ChatContext } = await import("@apty/ui/components/chatbot");
      const { waitFor } = await import("@testing-library/react");
      const writeText = vi.fn(async () => {});
      Object.assign(navigator, { clipboard: { writeText } });
      const checked = check("Take a tour");
      render(
        <ChatContext.Provider
          value={
            { status: "idle", sessionId: "s-1", sendMessage: vi.fn() } as never
          }
        >
          <CheckResultCard
            tool={tool({
              ...checked,
              caseRun: {
                ...caseRun,
                version: "5.x",
                issues: [
                  {
                    ...caseRun.issues[0],
                    ruleId: "ST5-W5-50",
                    cardPageId: "1496842241",
                    evidence: [
                      "workflow-0d000000-0000-7000-8000-000000000002.json: steps go 1, 2, 4",
                    ],
                  },
                ],
                rows: [
                  {
                    id: "r1",
                    group: "Step",
                    label: "Step order",
                    status: "fail",
                    source: "agent",
                    ruleId: "ST5-W5-50",
                    version: "5.x",
                  },
                ],
              },
            })}
          />
        </ChatContext.Provider>,
      );
      fireEvent.keyDown(
        screen.getAllByRole("button", {
          name: "More actions for this answer",
        })[0] as HTMLElement,
        { key: "Enter" },
      );
      fireEvent.click(
        within(screen.getByRole("menu")).getByRole("menuitem", {
          name: "Copy answer",
        }),
      );
      await waitFor(() => expect(writeText).toHaveBeenCalled());
      const text = String((writeText.mock.calls as unknown[][])[0]?.[0]);
      expect(text).toContain("Case: issues · Apty 5.x");
      expect(text).toContain("Issue ST5-W5-50 (kb://1496842241)");
      expect(text).toContain("Checks: ST5-W5-50 fail");
      expect(text).toContain("workflow-[id].json: steps go 1, 2, 4");
      expect(text).not.toContain("0d000000-0000-7000-8000-000000000002");
    });

    it("copies the kept checklist for support under its areas (owner U-1)", async () => {
      const { ChatContext } = await import("@apty/ui/components/chatbot");
      const { waitFor } = await import("@testing-library/react");
      const writeText = vi.fn(async () => {});
      Object.assign(navigator, { clipboard: { writeText } });
      render(
        <ChatContext.Provider
          value={
            { status: "idle", sessionId: "s-1", sendMessage: vi.fn() } as never
          }
        >
          <CheckResultCard
            tool={tool({
              ...check("Take a tour"),
              caseRun,
              checklist: CHECKLIST,
            })}
          />
        </ChatContext.Provider>,
      );
      fireEvent.keyDown(
        screen.getAllByRole("button", {
          name: "More actions for this answer",
        })[0] as HTMLElement,
        { key: "Enter" },
      );
      fireEvent.click(
        within(screen.getByRole("menu")).getByRole("menuitem", {
          name: "Copy answer",
        }),
      );
      await waitFor(() => expect(writeText).toHaveBeenCalled());
      const text = String((writeText.mock.calls as unknown[][])[0]?.[0]);
      expect(text).toContain("Checklist: Checked 2 areas: 1 ✓, 1 ✗, 0 ?");
      expect(text).toContain("    ✗ Hidden from the widget");
    });

    it("leaves out of the case section what the check's own card already shows", () => {
      const checked = check("Take a tour");
      const shown = checked.verdict.causes[0];
      render(
        <CheckResultCard
          tool={tool({
            ...checked,
            caseRun: {
              ...caseRun,
              version: "5.x",
              issues: [
                {
                  ...caseRun.issues[0],
                  ruleId: "LI5-X",
                  evidence: shown?.evidence ?? [],
                },
                {
                  ...caseRun.issues[0],
                  ruleId: "ST5-W5-50",
                  evidence: ["steps go 1, 2, 4"],
                },
              ],
            },
          })}
        />,
      );
      const section = screen.getByTestId("case-result");
      expect(section.querySelector('[data-rule-id="LI5-X"]')).toBeNull();
      expect(
        section.querySelector('[data-rule-id="ST5-W5-50"]'),
      ).not.toBeNull();
    });

    it("leads with the item's own cause: the case's other findings follow its What to do", () => {
      render(
        <CheckResultCard
          tool={tool({
            ...check("Take a tour"),
            caseRun: { ...caseRun, version: "5.x" },
          })}
        />,
      );
      const whatToDo = screen.getByTestId("verdict-what-to-do");
      const section = screen.getByTestId("case-result");
      expect(
        whatToDo.compareDocumentPosition(section) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("does not ask to fix all of the case's findings once the card shows the item's cause", () => {
      const checked = check("Take a tour");
      const shown = checked.verdict.causes[0];
      const generic = {
        ...caseRun.issues[0],
        ruleId: "ST5-C-18",
        kind: "candidate" as const,
        summary: "A step waits 15 s for its element on newer players.",
        evidence: ["app-data.json: widgetConfig.workflow.workflowWaitTime"],
      };
      const { unmount } = render(
        <CheckResultCard
          tool={tool({
            ...checked,
            caseRun: {
              ...caseRun,
              version: "5.x",
              issues: [
                { ...caseRun.issues[0], evidence: shown?.evidence ?? [] },
              ],
              candidates: [generic],
            },
          })}
        />,
      );
      expect(screen.getByTestId("case-result")).toHaveAttribute(
        "data-status",
        "candidates",
      );
      expect(
        screen.queryByText("Issues found, please fix all of these"),
      ).toBeNull();
      unmount();
      render(
        <CheckResultCard
          tool={tool({
            ...checked,
            caseRun: {
              ...caseRun,
              version: "5.x",
              issues: [
                { ...caseRun.issues[0], evidence: shown?.evidence ?? [] },
                {
                  ...caseRun.issues[0],
                  ruleId: "SCR-04",
                  summary: "A segment script returns nothing.",
                  evidence: ["segment-js.js: segment script"],
                },
              ],
            },
          })}
        />,
      );
      expect(
        screen.getByText(
          "Also found in the files: check whether each affects this item",
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Issues found, please fix all of these"),
      ).toBeNull();
    });

    it("adds the case to a 5.x check's own card", () => {
      render(
        <CheckResultCard
          tool={tool({
            ...check("Take a tour"),
            caseRun: { ...caseRun, version: "5.x" },
          })}
        />,
      );
      expect(screen.getByTestId("case-result")).toBeInTheDocument();
      expect(screen.getByTestId("verdict-what-to-do")).toBeInTheDocument();
    });
  });

  it("shows each of the item's rules as published, with its result on this page (PR 139 item 2)", () => {
    render(
      <CheckResultCard
        tool={tool({
          ...check("Take a tour"),
          itemRules: [
            {
              role: "visibility",
              name: "Finance users",
              result: true,
              conditions: [
                {
                  type: "localStorage.team",
                  operator: "eq",
                  value: '"finance"',
                  result: true,
                },
              ],
            },
            {
              role: "segment",
              name: "Sales",
              result: "unknown",
              why: "a 4.x segment's keys come from the tenant's segment script, which the Agent does not run",
              conditions: [],
            },
          ],
        })}
      />,
    );
    const rules = screen.getByTestId("item-rules");
    expect(
      within(rules).getByText('Visibility rule "Finance users":'),
    ).toBeInTheDocument();
    expect(
      within(rules).getByText('localStorage.team eq "finance"'),
    ).toBeInTheDocument();
    expect(within(rules).getAllByText(/true on this page/)).toHaveLength(2);
    expect(within(rules).getByText(/Segment "Sales":/)).toBeInTheDocument();
    expect(within(rules).getByText("not decided")).toBeInTheDocument();
    expect(
      within(rules).getByText(/Why: a 4.x segment's keys come from/),
    ).toBeInTheDocument();
  });

  it("lists every blocked item when no item was named", () => {
    render(<CheckResultCard tool={tool(check())} />);

    expect(
      screen.getByRole("region", { name: "Visibility check: every workflow" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("2 of 9 have a blocker in the files"),
    ).toBeInTheDocument();
    expect(screen.getByText("Take a tour")).toBeInTheDocument();
    expect(screen.getByText("Hidden from the widget")).toBeInTheDocument();
    expect(screen.getByText("Only in turned-off segments")).toBeInTheDocument();
  });

  it("says segments were not checked when segment.json could not be read (7)", () => {
    const evidence = evidenceFrom(capture());
    evidence.files["segment.json"] = { name: "segment.json", status: "failed" };

    render(<CheckResultCard tool={tool(check(undefined, evidence))} />);

    expect(
      screen.getByText(
        "1 of 9 have a blocker in the files read; segment.json could not be read, so inactive segments were not checked",
      ),
    ).toBeInTheDocument();
  });

  it("asks which one when several items match", () => {
    render(<CheckResultCard tool={tool(check("Request"))} />);

    expect(screen.getAllByText("2 items match “Request”")).toHaveLength(2);
    expect(
      screen.getByText("Request activities (0c000000)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Which one? Give the full name or the sourceId."),
    ).toBeInTheDocument();
  });

  it("names a Client it could not reach instead of a verdict", () => {
    const unreachable: ClientEvidence = {
      connection: {
        ok: false,
        failure: "no_receiver",
        message: "Chrome found nothing listening.",
      },
      observedNames: [],
      files: {},
    };

    render(<CheckResultCard tool={tool(check("x", unreachable))} />);

    expect(screen.getByText("No data to check")).toBeInTheDocument();
    expect(
      screen.getAllByText(
        "Could not reach the Apty Client: Chrome found nothing listening.",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(
        "Fix the connection to the Apty Client first; this says nothing about the content.",
      ),
    ).toBeInTheDocument();
  });

  it("shows a 4.x widget check with its rule text and its 4.x card (K14)", () => {
    const result = diagnoseWidgetNotVisible4x(
      evidenceFrom(capture("content-4x")),
      "https://other.example.org/x",
    );
    render(<CheckResultCard tool={tool(result)} />);
    const card = screen.getByRole("region", {
      name: "Why the widget may not be visible",
    });
    expect(
      within(card).getAllByText(
        "No environment's URL pattern matches this page, so the 4.x player loads nothing here.",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      within(card).getAllByRole("link", { name: /KB card 1509785878/ })[0],
    ).toHaveAttribute(
      "href",
      "https://apty.atlassian.net/wiki/spaces/A4PKH/pages/1509785878",
    );
    expect(within(card).getByText(/W4X-02/)).toBeInTheDocument();
  });

  it("links a 4.x check's cards in the 4.x space when no pack holds them (K12)", () => {
    const result = {
      ...diagnoseWidgetNotVisible(
        evidenceFrom(capture()),
        "https://other.example.org/x",
      ),
      aptyVersion: "4.x" as const,
    };
    render(<CheckResultCard tool={tool(result)} />);
    for (const link of screen.getAllByRole("link", { name: /KB card / })) {
      expect(link.getAttribute("href")).toMatch(
        /^https:\/\/apty\.atlassian\.net\/wiki\/spaces\/A4PKH\/pages\/\d+$/,
      );
    }
  });

  it("shows the widget check: a page no environment covers, with its fix and card", () => {
    const result = diagnoseWidgetNotVisible(
      evidenceFrom(capture()),
      "https://other.example.org/x",
    );
    render(<CheckResultCard tool={tool(result)} />);

    const card = screen.getByRole("region", {
      name: "Why the widget may not be visible",
    });
    expect(within(card).getByText("Cause found")).toBeInTheDocument();
    expect(
      within(card).getAllByText(
        "No environment's URL pattern matches this page, so nothing from Apty loads here.",
      ),
    ).toHaveLength(2);
    expect(
      within(card).getByText(
        "environments checked: Production (order 1), UAT (order 2)",
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getAllByRole("link", { name: /KB card 1496645690/ })[0],
    ).toHaveAttribute(
      "href",
      "https://apty.atlassian.net/wiki/spaces/A5PKH/pages/1496645690",
    );
    expect(
      within(card).getByText(
        "Whether the page's CSS hides the widget container",
      ),
    ).toBeInTheDocument();
  });

  it("words a widget limited to specific segments with none chosen, with no empty list (13)", () => {
    const files = capture() as Record<string, unknown>;
    const appData = files["app-data.json"] as {
      config: { widgetConfig: Record<string, unknown> };
    };
    appData.config.widgetConfig.enabledForOtherUser = false;
    appData.config.widgetConfig.selectedSegments = [];
    // The application-level audience decides only for players before 5.2.4.
    const result = diagnoseWidgetNotVisible(
      { ...evidenceFrom(files), playerRelease: "5.2.3" },
      "https://uat.crm.example.com/leads/42",
    );

    render(<CheckResultCard tool={tool(result)} />);

    expect(
      screen.getAllByText(
        "The widget is set to show only to specific segments, but none is chosen, and the option for other users is off: nobody sees it.",
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/\(\)/)).toBeNull();
  });

  it("words an environment with no widget display setting, from player 5.2.4", () => {
    const files = capture() as Record<string, unknown>;
    const appData = files["app-data.json"] as {
      environments: Array<Record<string, unknown>>;
    };
    delete appData.environments[1]?.widgetDisplayConfig;
    const result = diagnoseWidgetNotVisible(
      { ...evidenceFrom(files), playerRelease: "5.2.4" },
      "https://uat.crm.example.com/leads/42",
    );

    render(<CheckResultCard tool={tool(result)} />);

    expect(
      screen.getAllByText(
        "The widget is turned off for UAT: no widget display setting is saved for it, and the player hides the widget then.",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText(
        "In Admin, open UAT's widget display setting, choose All or specific segments and save. Publish and reload.",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("lists the open widget checks when the files show no blocker", () => {
    const result = diagnoseWidgetNotVisible(
      evidenceFrom(capture()),
      "https://uat.crm.example.com/leads",
    );
    render(<CheckResultCard tool={tool(result)} />);

    expect(
      screen.getByText("Needs a check in the browser"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This page belongs to UAT (order 2)", { exact: false }),
    ).toBeInTheDocument();
  });

  const logsResult = () =>
    diagnoseLogsAndErrors({
      connection: { ok: true },
      clientLogs: {
        ok: true,
        lines: [{ level: "debug", message: "No active application found" }],
      },
      calls: [
        { name: "segment.json", host: "client.apty.example", status: 403 },
      ],
      page: undefined,
    });

  // Push 4 parity: a case's card names the case's version even when its pack sets none
  // and nothing else in the chat has told the panel this site's version.
  it.each([
    "4.x",
    "5.x",
  ] as const)("names the case's version, %s, on a logs case's source line", (version) => {
    render(
      <CheckResultCard
        tool={tool({
          ...logsResult(),
          caseRun: {
            status: "no_data",
            headline: "Could not read Apty's data",
            version,
            symptoms: ["S-LOGS"],
            issues: [],
            candidates: [],
            notChecked: [],
            rows: [],
            question: "any errors in the console?",
          },
        })}
      />,
    );
    expect(screen.getByTestId("kb-source-line")).toHaveTextContent(
      `From a check · ${version}`,
    );
  });

  it("shows the logs check: each message the cards name, a failed content request, and what it could not read", () => {
    render(<CheckResultCard tool={tool(logsResult())} />);

    const card = screen.getByRole("region", { name: "Errors and logs" });
    expect(within(card).getByText("Cause found")).toBeInTheDocument();
    expect(
      within(card).getAllByText(
        "Apty found no environment whose URL pattern matches the page, so nothing loads there.",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      within(card).getByText("segment.json: HTTP 403"),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        "No web page is open in this tab, so its console was not read",
        { exact: false },
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        "CORS blocks, which the browser does not report to the page",
      ),
    ).toBeInTheDocument();
  });

  const twoMatches = async () => ({
    ok: true as const,
    frames: [
      {
        depth: 0,
        sameOriginAsTop: true,
        answered: true,
        test: {
          invalid: false,
          matchCount: 2,
          renderedCount: 2,
          brokenHostIndex: null,
          brokenHostCause: null,
          shadowMatches: 0,
          closedShadowMatches: 0,
          chosen: { rendered: true, inViewport: true },
        },
      },
    ],
  });
  const selectorResult = () =>
    diagnoseElementNotFound(
      evidenceFrom(capture()),
      { kind: "validation", query: "Email format" },
      twoMatches,
    );

  it("shows the selector check with each element it ran, named by where it sits on the item", async () => {
    render(<CheckResultCard tool={tool(await selectorResult())} />);

    const card = screen.getByRole("region", {
      name: "Why Apty may not find the element of “Email format”",
    });
    expect(
      within(card).getAllByText(
        "Disabled element 1: the selector matches 2 elements (2 rendered). Apty takes the first rendered one, which may not be yours.",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      within(card).getByText(
        "Whether the element is on the page at the moment the content runs",
      ),
    ).toBeInTheDocument();
  });

  const startStepMissing = async () => {
    const evidence = evidenceFrom({
      ...capture(),
      "workflow-0c000000-0000-7000-8000-000000000002.json": tourSteps,
    });
    const checked = diagnoseContentNotVisible(
      evidence,
      "workflow",
      "Take a tour",
      undefined,
      { symptom: "S-LAUNCH" },
    );
    return withStartStepElement5x(
      checked,
      evidence,
      "Take a tour",
      async () => ({
        ok: true as const,
        frames: [
          {
            depth: 0,
            sameOriginAsTop: true,
            answered: true,
            test: {
              invalid: false,
              matchCount: 0,
              renderedCount: 0,
              brokenHostIndex: null,
              brokenHostCause: null,
              shadowMatches: 0,
              closedShadowMatches: 0,
              chosen: null,
            },
          },
        ],
      }),
    );
  };

  it("names the start step by its order when its element is missing (A-5, D-3)", async () => {
    render(<CheckResultCard tool={tool(await startStepMissing())} />);

    expect(
      screen.getAllByText(
        "The start step (step 1): the stored selector matches nothing on this page.",
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/^Step 2:/)).toBeNull();
  });

  it("shows a screen-gated element as an open check without its token or the application's function (N9)", async () => {
    const files = capture() as Record<string, Array<Record<string, unknown>>>;
    const tooltip = files["tooltip.json"]?.[0] as Record<string, unknown>;
    (tooltip.element as Record<string, unknown>).screenToken =
      "PRG-7731:claims-intake";
    const appData = files["app-data.json"] as unknown as {
      config: Record<string, unknown>;
    };
    appData.config.domConfig = {
      screenTokenFunction: "function (doc) { return 'PRG-7731:' + doc.title; }",
    };
    const result = await diagnoseElementNotFound(
      evidenceFrom(files),
      { kind: "tooltip", query: "Lead source help" },
      async () => ({
        ok: true as const,
        frames: [
          {
            depth: 0,
            sameOriginAsTop: true,
            answered: true,
            test: {
              invalid: false,
              matchCount: 1,
              renderedCount: 1,
              brokenHostIndex: null,
              brokenHostCause: null,
              shadowMatches: 0,
              closedShadowMatches: 0,
              chosen: { rendered: true, inViewport: true },
            },
          },
        ],
      }),
    );

    render(<CheckResultCard tool={tool(result)} />);

    const card = screen.getByRole("region", {
      name: "Why Apty may not find the element of “Lead source help”",
    });
    expect(within(card).getByText("Screen")).toBeInTheDocument();
    expect(
      within(card).getByText(
        "Its element is screen-gated: the player resolves it only when the screen on display has the token it was captured with, which this check cannot compute. On any other screen Apty finds nothing, even when the selector matches",
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        "Whether the screen on display has the screen token an element was captured with, which the application's own script computes",
      ),
    ).toBeInTheDocument();
    expect(card.textContent).not.toContain("PRG-7731");
    expect(card.textContent).not.toContain("claims-intake");
  });

  describe("shadow DOM wording", () => {
    const shadowCheck = async (
      hosts: string[],
      test: Record<string, unknown>,
      enableShadowDOMSupport?: boolean,
    ) => {
      const files = capture() as Record<string, Array<Record<string, unknown>>>;
      const tooltip = files["tooltip.json"]?.[0] as Record<string, unknown>;
      (tooltip.element as Record<string, unknown>).shadowRootSelectors = hosts;
      if (enableShadowDOMSupport !== undefined) {
        const appData = files["app-data.json"] as unknown as {
          config: Record<string, unknown>;
        };
        appData.config.domConfig = { enableShadowDOMSupport };
      }
      return diagnoseElementNotFound(
        evidenceFrom(files),
        { kind: "tooltip", query: "Lead source help" },
        async () => ({
          ok: true as const,
          frames: [
            {
              depth: 0,
              sameOriginAsTop: true,
              answered: true,
              test: {
                invalid: false,
                matchCount: 0,
                renderedCount: 0,
                brokenHostIndex: null,
                brokenHostCause: null,
                shadowMatches: 0,
                closedShadowMatches: 0,
                chosen: null,
                ...test,
              },
            },
          ],
        }),
      );
    };

    it("says a stored host chain opens another root, not that no host is stored", async () => {
      render(
        <CheckResultCard
          tool={tool(await shadowCheck(["x-form"], { shadowMatches: 1 }))}
        />,
      );

      expect(
        screen.getAllByText(
          /not in the one its 1 shadow host selector\(s\) open/,
        ).length,
      ).toBeGreaterThan(0);
      expect(screen.queryByText(/no shadow host is stored/)).toBeNull();
    });

    it("tells a host that may not be rendered yet from one whose element is behind a closed root", async () => {
      render(
        <CheckResultCard
          tool={tool(
            await shadowCheck(["x-form"], {
              brokenHostIndex: 0,
              brokenHostCause: "missing",
            }),
          )}
        />,
      );
      expect(
        screen.getAllByText(/may not be rendered yet/).length,
      ).toBeGreaterThan(0);
      expect(
        screen.getAllByText(/check again once it shows/).length,
      ).toBeGreaterThan(0);
      cleanup();

      render(
        <CheckResultCard
          tool={tool(
            await shadowCheck(["x-form"], {
              brokenHostIndex: 0,
              brokenHostCause: "missing",
              closedShadowMatches: 1,
            }),
          )}
        />,
      );
      expect(
        screen.getAllByText(/all behind a closed shadow root/).length,
      ).toBeGreaterThan(0);
      expect(screen.getAllByText(/does not help/).length).toBeGreaterThan(0);
    });

    it("words shadow DOM support by whether it is on", async () => {
      render(
        <CheckResultCard
          tool={tool(
            await shadowCheck(
              ["x-form"],
              {
                matchCount: 1,
                renderedCount: 1,
                chosen: { rendered: true, inViewport: true },
              },
              true,
            ),
          )}
        />,
      );
      expect(
        screen.getByText(
          "1 element(s) sit inside shadow roots, and changes there are watched (shadow DOM support is on)",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/are not watched/)).toBeNull();
    });
  });

  it("shows the page check with each DOM Health finding and its card", () => {
    const result = diagnosePageReadiness({
      available: true,
      score: 60,
      grade: "FAIR",
      confidence: "MEDIUM",
      evidenceState: "HEALTHY_EVIDENCE",
      frameAccessibility: {
        framesTotal: 1,
        framesAccessible: 1,
        framesFailed: 0,
        framesInaccessible: 0,
      },
      iframes: { total: 0 },
      shadowDom: { roots: 0, elements: 0 },
      zIndex: { highZIndexElementCount: 0 },
      duplicateIds: { elementsWithDuplicatedId: 4 },
      virtualized: { containers: 0, observedItems: 0 },
      manualSelectorDependency: 5,
      metadata: { interactiveElementsAnalyzed: 80 },
      risks: [{ id: "duplicate-ids" }],
    } as never);
    render(<CheckResultCard tool={tool(result)} />);

    const card = screen.getByRole("region", {
      name: "Element selection on this page",
    });
    expect(
      within(card).getAllByText(
        "4 element(s) share their id with another in the same document or shadow root, so a selector on that id matches more than one.",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      within(card).getAllByRole("link", { name: /1496580223/ }).length,
    ).toBeGreaterThan(0);
  });

  it("words DOM-06 by the ambiguity that raised it (N10)", () => {
    const result = diagnosePageReadiness({
      available: true,
      score: 70,
      grade: "GOOD",
      confidence: "MEDIUM",
      evidenceState: "HEALTHY_EVIDENCE",
      frameAccessibility: {
        framesTotal: 1,
        framesAccessible: 1,
        framesFailed: 0,
        framesInaccessible: 0,
      },
      iframes: { total: 0 },
      shadowDom: { roots: 0, elements: 0 },
      zIndex: { highZIndexElementCount: 0 },
      duplicateIds: { elementsWithDuplicatedId: 0 },
      virtualized: { containers: 0, observedItems: 0 },
      manualSelectorDependency: 4,
      metricDetails: {
        ambiguityRisk: { ambiguous: 7, wrongTarget: 2, totalAnalyzed: 40 },
      },
      metadata: { interactiveElementsAnalyzed: 80 },
      risks: [{ id: "ambiguous-or-wrong-target" }],
    } as never);
    render(<CheckResultCard tool={tool(result)} />);

    expect(
      screen.getAllByText(
        "7 of 40 interactive elements analyzed only have selectors that match several elements, and 2 have one that picks the wrong element.",
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/4% of the interactive elements/)).toBeNull();
  });

  it("falls back to the default display for an output it does not recognise", () => {
    render(<AptyToolDisplay tool={tool({ unexpected: true })} />);

    expect(screen.queryByText("Cause found")).toBeNull();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("shows the no-key card for a turn nothing answered with no AI key (PR 139 item 4)", () => {
    render(
      <AptyToolDisplay
        tool={{ ...tool({ noAiKey: true }), toolName: "no_ai_key" }}
      />,
    );
    expect(screen.getByText("No AI key is set")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Set an AI key" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/ask Dapty in the Apty widget/),
    ).toBeInTheDocument();
  });

  it("is what the tool display shows for a completed run_diagnosis call", () => {
    render(<AptyToolDisplay tool={tool(check("Take a tour"))} />);

    expect(screen.getByText("Cause found")).toBeInTheDocument();
  });

  it("keeps the checklist above the result card once the checks finish (owner U-1)", () => {
    render(
      <AptyToolDisplay
        tool={tool({
          ...check("Take a tour"),
          checklist: CHECKLIST,
          caseRun: {
            status: "clear",
            headline: "No issue found in Apty's data",
            version: "5.x",
            symptoms: ["S-LIST"],
            issues: [],
            candidates: [],
            notChecked: [],
            rows: [],
            changed: ["item"],
          },
        })}
      />,
    );
    const list = screen.getByTestId("case-checklist");
    expect(list).toHaveTextContent("Checked 2 areas: 1 ✓, 1 ✗, 0 ?");
    expect(
      list.compareDocumentPosition(screen.getByText("Cause found")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      list.querySelector('[data-row-id="item"][data-changed]'),
    ).not.toBeNull();
  });

  it("falls back to the streamed rows when the result has no kept checklist", () => {
    render(
      <AptyToolDisplay
        tool={{ ...tool(check("Take a tour")), progress: CHECKLIST }}
      />,
    );
    expect(screen.getByTestId("case-checklist")).toHaveTextContent(
      "Hidden from the widget",
    );
  });

  it("shows a reopened case's kept checklist above the note (owner U-1)", () => {
    render(
      <AptyToolDisplay tool={tool({ notKept: true, checklist: CHECKLIST })} />,
    );
    expect(screen.getByTestId("case-checklist")).toHaveTextContent(
      "Checked 2 areas: 1 ✓, 1 ✗, 0 ?",
    );
    expect(
      screen.getByText(/^Not kept: what this case read/),
    ).toBeInTheDocument();
  });

  it("shows a reopened case's kept version note above its checklist (owner 3b-F3)", () => {
    render(
      <AptyToolDisplay
        tool={tool({
          notKept: true,
          checklist: CHECKLIST,
          caseRun: {
            versionNotes: [
              {
                kind: "renamed",
                version: "4.x",
                asked: "S-CHECKLIST",
                feature: "checklists",
                name: "onboarding",
              },
            ],
          },
        })}
      />,
    );
    const note = screen.getByText("In Apty 4.x this is called onboarding.");
    expect(
      note.compareDocumentPosition(screen.getByTestId("case-checklist")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows a note, not a card, for a reopened case whose result was not stored (D-2, AUDIT A13)", () => {
    render(<AptyToolDisplay tool={tool({ notKept: true })} />);

    expect(
      screen.getByText(/^Not kept: what this case read/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("the verdict's support step (KB-RAG K25, L2)", () => {
  it("is a Prepare support bundle button, with the old sentence as its explanation", () => {
    const result = check("Take a tour");
    const withSupport = {
      ...result,
      verdict: { ...result.verdict, nextCheck: "sendSupport" as const },
    };
    render(<CheckResultCard tool={tool(withSupport)} />);
    expect(
      screen.getByRole("button", { name: "Prepare support bundle" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Send support the Apty version/),
    ).toBeInTheDocument();
  });

  it("is not offered for any other next step", () => {
    render(<CheckResultCard tool={tool(check("Take a tour"))} />);
    expect(
      screen.queryByRole("button", { name: "Prepare support bundle" }),
    ).toBeNull();
  });
});

describe("a verdict that leads with what to do (KB-RAG K29, D4)", () => {
  /** Whether `a` comes before `b` in the document. */
  const before = (a: Element, b: Element) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  function parts(name: string | RegExp) {
    const card = screen.getByRole("region", { name });
    const result = within(card).getByTestId("verdict-result");
    const todo = within(card).getByTestId("verdict-what-to-do");
    const details = within(card).getByTestId("verdict-details");
    expect(before(result, todo)).toBe(true);
    expect(before(todo, details)).toBe(true);
    expect(details.tagName).toBe("DETAILS");
    expect(details).not.toHaveAttribute("open");
    return { card, result, todo, details };
  }

  it("a cause: the cause in one sentence, then its fix, the checks folded under Details", () => {
    render(<CheckResultCard tool={tool(check("Take a tour"))} />);
    const { result, todo, details } = parts(
      "Why “Take a tour” may not be visible",
    );
    expect(result).toHaveTextContent(
      "“Hide from widget” is on for “Take a tour”.",
    );
    expect(
      within(todo).getByRole("heading", { name: "What to do" }),
    ).toBeInTheDocument();
    expect(todo).toHaveTextContent(
      "In Studio, clear “Hide from widget” in its settings and publish.",
    );
    expect(
      within(details).getByText("workflow.json: hideFromWidget = true"),
    ).toBeInTheDocument();
    expect(within(details).getByText("Checks")).toBeInTheDocument();
    expect(within(todo).queryByText("Checks")).toBeNull();
  });

  it("no cause: says so in one sentence, with no pack text under What to do (owner U-3)", () => {
    const found = check("Take a tour");
    const clean = {
      ...found,
      verdict: {
        ...found.verdict,
        status: "no_cause_in_data" as const,
        causes: [],
      },
    };
    render(<CheckResultCard tool={tool(clean)} />);
    const { result, todo } = parts("Why “Take a tour” may not be visible");
    expect(result).toHaveTextContent("No cause found in the files.");
    expect(found.cardPageId).toBeTruthy();
    expect(within(todo).queryByTestId("no-cause-card")).toBeNull();
  });

  it("no data: says so in one sentence with what is missing, then the evidence route under What to do, with no pack text (owner U-3)", () => {
    const unreachable: ClientEvidence = {
      connection: {
        ok: false,
        failure: "no_receiver",
        message: "Chrome found nothing listening.",
      },
      observedNames: [],
      files: {},
    };
    const noData = check("x", unreachable);
    render(<CheckResultCard tool={tool(noData)} />);
    const { result, todo } = parts(/may not be visible$/);
    expect(result).toHaveTextContent(
      "No data yet: Could not reach the Apty Client: Chrome found nothing listening.",
    );
    expect(todo).toHaveTextContent(
      "Fix the connection to the Apty Client first; this says nothing about the content.",
    );
    expect(within(todo).queryByTestId("no-cause-card")).toBeNull();
  });

  it("carries the same source line and action row as a KB answer, the support bundle in its ⋯ menu", async () => {
    const { ChatContext, TurnContext } = await import(
      "@apty/ui/components/chatbot"
    );
    const result = check("Take a tour");
    render(
      <ChatContext.Provider
        value={
          { status: "idle", sessionId: "s-1", sendMessage: vi.fn() } as never
        }
      >
        <TurnContext.Provider
          value={{
            decision: {
              route: "check",
              version: "5.x",
              versionSource: "files",
            },
            message: {} as never,
          }}
        >
          <CheckResultCard tool={tool(result)} />
        </TurnContext.Provider>
      </ChatContext.Provider>,
    );
    const card = screen.getByRole("region", {
      name: "Why “Take a tour” may not be visible",
    });
    expect(within(card).getByTestId("kb-source-line")).toHaveTextContent(
      /^From a check · 5\.x/,
    );
    const info = within(card).getByRole("button", {
      name: "About this source",
    });
    expect(info.getAttribute("aria-describedby")).toBeTruthy();
    fireEvent.keyDown(
      within(card).getByRole("button", {
        name: "More actions for this answer",
      }),
      { key: "Enter" },
    );
    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Copy answer",
      "Why this answer",
      "Prepare support bundle",
      "Open in Confluence",
    ]);
  });
});

describe("SE flow WP13: Was this right? on a found cause", () => {
  async function renderInChat(output: unknown) {
    const { ChatContext } = await import("@apty/ui/components/chatbot");
    render(
      <ChatContext.Provider
        value={
          { status: "idle", sessionId: "s-1", sendMessage: vi.fn() } as never
        }
      >
        <CheckResultCard tool={tool(output)} />
      </ChatContext.Provider>,
    );
  }

  it("saves the mark on the cause's rule into the chat's open case for the check's site", async () => {
    const { caseRecorder } = await import("../../services/cases");
    const markIssue = vi
      .spyOn(caseRecorder(), "markIssue")
      .mockResolvedValue({} as never);
    await renderInChat({ ...check("Take a tour"), siteKey: "site-fixture" });
    const mark = screen.getByTestId("issue-mark");
    fireEvent.click(within(mark).getByRole("button", { name: "Yes" }));
    expect(
      await within(mark).findByText(/^Marked right\./),
    ).toBeInTheDocument();
    expect(markIssue).toHaveBeenCalledWith(
      "s-1",
      "CNV-03",
      "correct",
      "site-fixture",
    );
    markIssue.mockRestore();
  });

  it("is not offered outside a chat, or when the check found no cause", async () => {
    render(<CheckResultCard tool={tool(check("Take a tour"))} />);
    expect(screen.queryByTestId("issue-mark")).toBeNull();
    cleanup();
    const found = check("Take a tour");
    await renderInChat({
      ...found,
      verdict: { ...found.verdict, status: "no_data" as const },
    });
    expect(screen.getByText("Rule CNV-03")).toBeInTheDocument();
    expect(screen.queryByTestId("issue-mark")).toBeNull();
  });
});

describe("CheckResultCard, a feature not in this version (owner C15 step 4)", () => {
  const notInVersion = {
    packId: "content-not-visible",
    cardPageId: "",
    verifiedOn: "",
    aptyVersion: "4.x",
    subject: { kind: "workflow", query: "Create a lead", matched: [] },
    gates: [],
    verdict: {
      status: "out_of_scope",
      headline: "Apty 4.x has no reminders.",
      causes: [],
    },
    confidence: "unknown",
    files: [],
    notChecked: [],
    notInVersion: {
      kind: "notInVersion",
      version: "4.x",
      asked: "S-REMIND",
      feature: "reminders",
      closest: ["autoTriggerFrequency", "recurringAnnouncements"],
      suggest: "S-AUTO",
    },
  };

  it("says the version has no such feature, names both close features in order as not verified, suggests the auto-start question, and shows no check", () => {
    render(<CheckResultCard tool={tool(notInVersion)} />);
    const card = screen.getByRole("region", { name: "Reminders in Apty 4.x" });
    expect(within(card).getByText("Not in Apty 4.x")).toBeInTheDocument();
    expect(
      within(card).getByText(
        "Apty 4.x has no reminders: the released 4.x player has none, so no check ran.",
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        "Close 4.x features, each NOT VERIFIED as the same feature:",
      ),
    ).toBeInTheDocument();
    expect(
      within(card)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["workflow auto-trigger frequency", "recurring announcements"]);
    expect(
      within(card).getByText(
        "If you mean a workflow that keeps coming back, ask: “the workflow 'Create a lead' keeps starting by itself”.",
      ),
    ).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/✗|Cause found|Get evidence|Fix:/);
  });

  it("4.x: names the widget's Ask Dapty chat as missing, never Ask Dapty itself, and lists no close feature (owner P4-Q2)", () => {
    render(
      <CheckResultCard
        tool={tool({
          ...notInVersion,
          subject: { kind: "workflow", matched: [] },
          verdict: {
            ...notInVersion.verdict,
            headline:
              "The released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49).",
          },
          notInVersion: {
            kind: "notInVersion",
            version: "4.x",
            asked: "S-DAPTY",
            feature: "widgetAiChat",
            closest: [],
          },
        })}
      />,
    );
    const card = screen.getByRole("region", {
      name: "The widget's Ask Dapty chat in Apty 4.x",
    });
    expect(
      within(card).getByText(
        "The released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49), so no check ran.",
      ),
    ).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/no Ask Dapty/);
    expect(within(card).queryAllByRole("listitem")).toEqual([]);
    expect(card.textContent).not.toMatch(/NOT VERIFIED|keeps coming back/);
  });

  // Owner P4-Q3: only Copy answer, with the title and the sentence.
  it.each([
    [
      "reminders",
      notInVersion,
      "Reminders in Apty 4.x\nApty 4.x has no reminders: the released 4.x player has none, so no check ran.",
    ],
    [
      "the widget's chat",
      {
        ...notInVersion,
        notInVersion: {
          kind: "notInVersion",
          version: "4.x",
          asked: "S-DAPTY",
          feature: "widgetAiChat",
          closest: [],
        },
      },
      "The widget's Ask Dapty chat in Apty 4.x\nThe released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49), so no check ran.",
    ],
  ])("%s: a ⋯ menu with only Copy answer, which copies the title and the sentence", async (_name, output, copied) => {
    const { ChatContext } = await import("@apty/ui/components/chatbot");
    const { waitFor } = await import("@testing-library/react");
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    render(
      <ChatContext.Provider
        value={
          { status: "idle", sessionId: "s-1", sendMessage: vi.fn() } as never
        }
      >
        <CheckResultCard tool={tool(output)} />
      </ChatContext.Provider>,
    );
    const card = screen.getByRole("region", {
      name: copied.split("\n")[0],
    });
    expect(within(card).queryByTestId("kb-source-line")).toBeNull();
    fireEvent.keyDown(
      within(card).getByRole("button", {
        name: "More actions for this answer",
      }),
      { key: "Enter" },
    );
    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Copy answer"]);
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Copy answer" }),
    );
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect((writeText.mock.calls as unknown[][])[0]?.[0]).toBe(copied);
  });
});
