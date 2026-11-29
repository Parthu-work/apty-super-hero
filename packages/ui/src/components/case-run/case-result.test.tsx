import type { CaseRunResult } from "@apty/agent-core";
import { fireEvent, render, screen } from "@testing-library/react";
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
});
