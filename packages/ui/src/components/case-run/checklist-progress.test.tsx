import type { ChecklistRow } from "@apty/agent-core";
import { render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { ChecklistProgress } from "./checklist-progress";

const row = (over: Partial<ChecklistRow>): ChecklistRow => ({
  id: "x",
  group: "Load",
  label: "x",
  status: "pass",
  source: "agent",
  version: "5.x",
  ...over,
});

describe("ChecklistProgress", () => {
  it("lists the rows with their status, and announces only the summary", async () => {
    render(
      <ChecklistProgress
        rows={[
          row({ id: "context", group: "Context", label: "Apty 5.x, tenant t" }),
          row({ id: "load:workflow.json", label: "workflow.json" }),
          row({
            id: "load:rule.json",
            label: "rule.json",
            status: "fail",
            reason: "Timed out after 8 s.",
          }),
          row({
            id: "load:segment.json",
            label: "segment.json",
            pending: true,
          }),
        ]}
      />,
    );

    const status = screen.getByText("3 of 4 checks done, 1 issue");
    expect(status).toHaveAttribute("aria-live", "polite");
    const list = screen.getByRole("list", { name: "Checks" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Passed: Context Apty 5.x, tenant t",
      "Passed: Load workflow.json",
      "Issue: Load rule.jsonTimed out after 8 s.",
      "Checking: Load segment.json",
    ]);
    expect(list.closest("[aria-live]")).toBeNull();
    const { violations } = await axe.run(
      screen.getByTestId("checklist-progress"),
      {
        resultTypes: ["violations"],
      },
    );
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  it("re-renders a replaced row and the summary's counts", () => {
    const { rerender } = render(
      <ChecklistProgress rows={[row({ id: "a", pending: true })]} />,
    );
    screen.getByText("0 of 1 checks done");
    rerender(
      <ChecklistProgress
        rows={[
          row({ id: "a", status: "fail" }),
          row({ id: "b", status: "fail" }),
        ]}
      />,
    );
    screen.getByText("2 of 2 checks done, 2 issues");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("spins the pending icon only when motion is allowed", () => {
    render(<ChecklistProgress rows={[row({ id: "a", pending: true })]} />);
    const icon = screen.getByRole("listitem").querySelector("svg");
    expect(icon?.getAttribute("class")).toContain("motion-safe:animate-spin");
    expect(icon?.getAttribute("class")).not.toMatch(/(^|\s)animate-spin/);
  });
});
