import { kbCardUrl } from "@apty/agent-core";
import type { UIToolPart } from "@apty/ui/types";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AskAiCard } from "./ask-ai-card";

const tool = (output: unknown): UIToolPart => ({
  type: "tool",
  toolName: "ask_ai_anyway",
  toolCallId: "call-1",
  input: { question: "Create a lead is missing" },
  output,
  state: "completed",
});

describe("AskAiCard (WP12)", () => {
  it("links only the answer's kb:// citations, and says which slot answered and why the other was not used", () => {
    render(
      <AskAiCard
        tool={tool({
          status: "answered",
          slot: "B",
          label: "Anthropic",
          answer:
            "Clear Hide from widget kb://101#L1. See https://evil.example/x for more.",
          attempts: [
            { slot: "A", label: "gpt-6-luna", reason: "auth" },
            { slot: "B", label: "Anthropic" },
          ],
          question: "Create a lead is missing",
          checksUsed: ["CNV-03", "CNV-09"],
        })}
      />,
    );
    const card = screen.getByTestId("ask-ai-card");
    expect(card.dataset.status).toBe("answered");
    expect(within(card).getByText("AI answer · Anthropic")).toBeTruthy();
    const links = within(card).getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["kb://101#L1", kbCardUrl("101")],
    ]);
    fireEvent.click(within(card).getByText("Why this answer"));
    expect(within(card).getByText("Checks used: CNV-03, CNV-09")).toBeTruthy();
    expect(
      within(card).getByText(
        "gpt-6-luna was not used: not allowed (key or policy)",
      ),
    ).toBeTruthy();
  });

  it("lists the claims no answer could support, as things to check", () => {
    render(
      <AskAiCard
        tool={tool({
          status: "not_enough_evidence",
          attempts: [
            { slot: "A", label: "gpt-6-luna", reason: "quality_failed" },
            { slot: "B", label: "Anthropic", reason: "quality_failed" },
          ],
          unsupported: [
            { claim: "Turn on the workflow setting.", why: "uncited" },
          ],
          question: "q",
          checksUsed: [],
        })}
      />,
    );
    const card = screen.getByTestId("ask-ai-card");
    expect(card.dataset.status).toBe("not_enough_evidence");
    expect(within(card).getByText("Not enough evidence")).toBeTruthy();
    expect(
      within(card).getByText("Turn on the workflow setting."),
    ).toBeTruthy();
    expect(within(card).getByText("(no citation)")).toBeTruthy();
    expect(within(card).queryAllByRole("link")).toEqual([]);
  });

  it("shows the model's markdown as plain text, in the claims and in an answer (hand test 2026-12-08)", () => {
    const claims = [
      "**Short answer:** the checks do not confirm why this step shows as broken.",
      "The one failing check is the 404 on `workflow.json`.",
      "- A stuck run is relevant only if the broken step comes back.",
      "## Rules: __segment__ rules apply.",
    ];
    const { unmount } = render(
      <AskAiCard
        tool={tool({
          status: "not_enough_evidence",
          attempts: [
            { slot: "A", label: "Anthropic", reason: "quality_failed" },
          ],
          unsupported: claims.map((claim) => ({ claim, why: "uncited" })),
          question: "q",
          checksUsed: [],
        })}
      />,
    );
    const [claimList] = within(screen.getByTestId("ask-ai-card")).getAllByRole(
      "list",
    );
    const items = within(claimList as HTMLElement)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(items).toEqual([
      "Short answer: the checks do not confirm why this step shows as broken. (no citation)",
      "The one failing check is the 404 on workflow.json. (no citation)",
      "A stuck run is relevant only if the broken step comes back. (no citation)",
      "Rules: segment rules apply. (no citation)",
    ]);
    unmount();

    render(
      <AskAiCard
        tool={tool({
          status: "answered",
          slot: "A",
          label: "Anthropic",
          answer:
            "**Cause:** `hideFromWidget` is true kb://101#L1.\n- Clear **Hide from widget** and publish.",
          attempts: [{ slot: "A", label: "Anthropic" }],
          question: "q",
          checksUsed: [],
        })}
      />,
    );
    const answer = screen.getByTestId("ask-ai-card").querySelector("p");
    expect(answer?.textContent).toBe(
      "Cause: hideFromWidget is true kb://101#L1.\n- Clear Hide from widget and publish.",
    );
    expect(screen.getByRole("link").textContent).toBe("kb://101#L1");
  });

  it("renders nothing for an output that is not Ask AI's", () => {
    const { container } = render(<AskAiCard tool={tool({ status: "x" })} />);
    expect(container.textContent).toBe("");
  });
});
