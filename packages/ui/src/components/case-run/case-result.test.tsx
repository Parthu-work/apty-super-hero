import type { CaseRunResult } from "@apty/agent-core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { CaseResult } from "./case-result";

const base: CaseRunResult = {
  status: "issues",
  headline: "Issues found, please fix all of these",
  version: "4.x",
  symptoms: ["S-LIST"],
  issues: [
    {
      ruleId: "FL4-F4-05",
      group: "Item",
      kind: "issue",
      summary: '"Close a deal" is hidden from the widget.',
      fix: "Clear hide-in-widget and publish.",
      evidence: ["flow.json: hideInWidget = true"],
      subject: "18516",
    },
  ],
  candidates: [],
  notChecked: ["Frame decided by the player"],
  rows: [
    {
      id: "4.x:FL4-F4-05:18516",
      group: "Item",
      label: "hidden",
      status: "fail",
      source: "agent",
      version: "4.x",
      ruleId: "FL4-F4-05",
    },
  ],
  changed: ["4.x:FL4-F4-05:18516"],
};

describe("CaseResult (WP10)", () => {
  it("shows the header, each issue with evidence and fix, not checked, and Changed since last check", async () => {
    const { container } = render(<CaseResult result={base} />);
    expect(
      screen.getByRole("heading", {
        name: "Issues found, please fix all of these",
      }),
    ).toBeTruthy();
    expect(screen.getByText("flow.json: hideInWidget = true")).toBeTruthy();
    expect(screen.getByText("Clear hide-in-widget and publish.")).toBeTruthy();
    expect(screen.getByText("Not checked (1)")).toBeTruthy();
    expect(screen.getByText("Changed since last check")).toBeTruthy();
    expect((await axe.run(container)).violations).toEqual([]);
  });

  it("ends a case with no cause in what is fine, why a row is open, and the next step", () => {
    const row = {
      id: "a",
      group: "Load" as const,
      label: "loaded",
      status: "pass" as const,
      source: "agent" as const,
      version: "4.x" as const,
    };
    render(
      <CaseResult
        result={{
          ...base,
          status: "clear",
          issues: [],
          notChecked: ["Its rule"],
          leftToDo: "Reload the page.",
          rows: [
            row,
            { ...row, id: "b", group: "Rules", label: "one rule" },
            { ...row, id: "c", group: "Rules", label: "other", status: "fail" },
            {
              ...row,
              id: "d",
              group: "Audience",
              label: "Its rule",
              status: "unknown",
              reason: "It reads the cookie.",
            },
          ],
        }}
      />,
    );
    expect(screen.getByText("Checked and fine: Load.")).toBeTruthy();
    expect(screen.getByText("Reload the page.")).toBeTruthy();
    expect(screen.getByText("Its rule").closest("li")?.textContent).toBe(
      "Its rule: It reads the cookie.",
    );
  });

  it("names each of the other outcomes and the no-data reason", () => {
    const { rerender } = render(
      <CaseResult
        result={{ ...base, status: "clear", issues: [], changed: [] }}
      />,
    );
    expect(screen.getByText("No issue found in Apty's data")).toBeTruthy();
    rerender(
      <CaseResult
        result={{
          ...base,
          status: "no_data",
          issues: [],
          noDataReason: "flow.json: failed",
        }}
      />,
    );
    expect(screen.getByText("flow.json: failed")).toBeTruthy();
    rerender(
      <CaseResult
        result={{
          ...base,
          status: "candidates",
          issues: [],
          candidates: [{ ...base.issues[0]!, kind: "candidate" }],
        }}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Possible causes to check" }),
    ).toBeTruthy();
  });

  it("Re-check calls back, and is disabled while busy", () => {
    const onRecheck = vi.fn();
    const { rerender } = render(
      <CaseResult result={base} onRecheck={onRecheck} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Re-check" }));
    expect(onRecheck).toHaveBeenCalledTimes(1);
    rerender(<CaseResult result={base} onRecheck={onRecheck} busy />);
    expect(
      (screen.getByRole("button", { name: "Re-check" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('WP13: offers "Was this right?" on each issue, never on a possible cause, and says when no case holds it', async () => {
    const onMark = vi
      .fn<(ruleId: string, mark: "correct" | "wrong") => Promise<boolean>>()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const { container } = render(
      <CaseResult
        result={{
          ...base,
          candidates: [
            {
              ...base.issues[0]!,
              ruleId: "SEL-07",
              kind: "candidate",
              subject: "2",
            },
          ],
        }}
        onMark={onMark}
      />,
    );
    expect(screen.getAllByText("Was this right?")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() =>
      expect(
        screen.getByText(
          "Marked right. You can change it until the case closes.",
        ),
      ).toBeTruthy(),
    );
    expect(onMark).toHaveBeenCalledWith("FL4-F4-05", "correct");
    expect(
      screen.getByRole("button", { name: "Yes" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    await waitFor(() =>
      expect(
        screen.getByText("No open case to save the mark to."),
      ).toBeTruthy(),
    );
    expect((await axe.run(container)).violations).toEqual([]);
  });

  it("offers no mark without a place to save it", () => {
    render(<CaseResult result={base} />);
    expect(screen.queryByText("Was this right?")).toBeNull();
  });
});

describe("CaseResult, a feature this version names differently (owner C15 step 4)", () => {
  it("says what the version calls it, with the version, under the header", () => {
    render(
      <CaseResult
        result={{
          ...base,
          version: "5.x",
          versionNotes: [
            {
              kind: "renamed",
              version: "5.x",
              asked: "S-ONBOARD",
              feature: "onboarding",
              name: "checklists",
            },
          ],
        }}
      />,
    );
    expect(
      screen.getByText("In Apty 5.x this is called checklists."),
    ).toBeTruthy();
  });

  it("shows no note when the version uses the asked name", () => {
    render(<CaseResult result={base} />);
    expect(screen.queryByText(/this is called/)).toBeNull();
  });
});
