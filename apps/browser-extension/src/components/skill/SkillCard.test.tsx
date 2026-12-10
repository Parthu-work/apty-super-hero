import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SkillCard } from "./SkillCard";
import type { SkillClient, SkillMetadata } from "./types";

const SKILL: SkillMetadata = {
  id: "fixture-skill",
  name: "fixture-skill",
  description:
    "A FIXTURE skill with a long description that wraps over many lines in a narrow card.",
  version: "1.0.0",
  uploadedAt: 0,
  enabled: true,
};

function renderCard() {
  const skillClient = {
    getSkill: vi.fn(async () => undefined),
  } as unknown as SkillClient;
  render(
    <SkillCard
      skill={SKILL}
      skillClient={skillClient}
      onToggleEnabled={vi.fn()}
      onDelete={vi.fn()}
      onViewDetails={vi.fn()}
      onExport={vi.fn()}
    />,
  );
}

describe("SkillCard layout (UI review)", () => {
  it("pins the actions to the card's bottom and keeps them inside it, however long the text", () => {
    renderCard();
    const remove = screen.getByRole("button", {
      name: "Delete fixture-skill",
    });
    const actions = remove.parentElement as HTMLElement;
    const card = actions.parentElement?.parentElement as HTMLElement;
    // A full-height column card with the actions at mt-auto lines up every card's action row.
    expect(card.className).toMatch(/\bflex-col\b/);
    expect(card.className).toMatch(/\bh-full\b/);
    expect(actions.className).toMatch(/\bmt-auto\b/);
    // The label button gives way first, so the icon buttons never spill past the card's edge.
    const view = screen.getByRole("button", { name: "View details" });
    expect(view.className).toMatch(/\bmin-w-0\b/);
    expect(view.className).toMatch(/(?:^|\s)shrink(?:\s|$)/);
  });

  it("left-aligns the description and clamps it", () => {
    renderCard();
    const description = screen.getByText(SKILL.description);
    expect(description.className).toMatch(/\bline-clamp-4\b/);
    expect(description.closest(".text-center")).toBeNull();
    expect(description).toHaveAttribute("title", SKILL.description);
  });
});
