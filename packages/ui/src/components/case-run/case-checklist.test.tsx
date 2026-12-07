import type { ChecklistRow } from "@apty/agent-core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { CaseChecklist } from "./case-checklist";

const row = (over: Partial<ChecklistRow>): ChecklistRow => ({
  id: "x",
  group: "Load",
  label: "x",
  status: "pass",
  source: "agent",
  version: "5.x",
  ...over,
});

const ROWS = [
  row({ id: "context", group: "Context", label: "Apty 5.x", status: "info" }),
  row({ id: "load:workflow.json", label: "workflow.json" }),
  row({
    id: "load:rule.json",
    label: "rule.json",
    status: "fail",
    reason: "Timed out after 8 s.",
  }),
  row({
    id: "audience",
    group: "Audience",
    label: "Segment",
    status: "unknown",
  }),
];

describe("CaseChecklist (owner U-1)", () => {
  it("summarises the areas and lists every row under its area, open by default", async () => {
    render(<CaseChecklist rows={ROWS} />);

    expect(
      screen.getByText("Checked 3 areas: 1 ✓, 1 ✗, 1 ?"),
    ).toBeInTheDocument();
    const areas = screen.getAllByTestId("checklist-area");
    expect(areas.map((a) => a.getAttribute("data-area"))).toEqual([
      "Context",
      "Load",
      "Audience",
    ]);
    for (const area of areas) expect(area).toHaveAttribute("open");
    const load = within(areas[1] as HTMLElement);
    expect(
      load.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual([
      "Passed: workflow.json",
      "Issue: rule.jsonTimed out after 8 s.",
    ]);
    const { violations } = await axe.run(screen.getByTestId("case-checklist"), {
      resultTypes: ["violations"],
    });
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  it("says 'area', not 'areas', when one area was checked", () => {
    render(<CaseChecklist rows={[row({ id: "load:workflow.json" })]} />);
    expect(
      screen.getByText("Checked 1 area: 1 ✓, 0 ✗, 0 ?"),
    ).toBeInTheDocument();
  });

  it("collapses an area", () => {
    render(<CaseChecklist rows={ROWS} />);
    const load = screen.getAllByTestId("checklist-area")[1] as HTMLElement;
    fireEvent.click(within(load).getByText("Load"));
    expect(load).not.toHaveAttribute("open");
  });

  it("marks the rows a Re-check changed", () => {
    render(<CaseChecklist rows={ROWS} changed={["load:rule.json"]} />);
    const changed = document.querySelectorAll("[data-changed]");
    expect([...changed].map((el) => el.getAttribute("data-row-id"))).toEqual([
      "load:rule.json",
    ]);
    expect(changed[0]?.textContent).toContain("Changed");
  });
});
