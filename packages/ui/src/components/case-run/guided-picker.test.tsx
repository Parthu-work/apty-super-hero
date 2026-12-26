import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GuidedPicker, type GuidedPickerProps } from "./guided-picker";

const subjects: GuidedPickerProps["subjects"] = [
  {
    id: "item-0",
    label: "Close Books (workflow)",
    group: "item",
    problems: [
      { id: "NOT_SHOWN", label: "It does not show" },
      { id: "SKIPS", label: "It skips steps" },
    ],
  },
  {
    id: "widget",
    label: "The whole widget",
    group: "other",
    problems: [{ id: "LOAD", label: "Apty does not load" }],
  },
];

function renderPicker(props: Partial<GuidedPickerProps> = {}) {
  const onPick = vi.fn();
  const onOwnWords = vi.fn();
  render(
    <GuidedPicker
      subjects={subjects}
      onPick={onPick}
      onOwnWords={onOwnWords}
      {...props}
    />,
  );
  return { onPick, onOwnWords };
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("GuidedPicker", () => {
  it("asks what is wrong only after what it is about, moves focus there, and starts on the second click", async () => {
    const { onPick } = renderPicker();
    expect(screen.queryByRole("group", { name: "What is wrong?" })).toBeNull();
    fireEvent.click(button("Close Books (workflow)"));
    expect(button("Close Books (workflow)")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await waitFor(() => expect(button("It does not show")).toHaveFocus());
    fireEvent.click(button("It skips steps"));
    expect(onPick).toHaveBeenCalledExactlyOnceWith("item-0", "SKIPS");
  });

  it("shows a suggestion as chosen without running it", () => {
    const { onPick } = renderPicker({
      suggested: { subject: "item-0", problem: "SKIPS" },
    });
    expect(button("It skips steps (suggested)")).toBeEnabled();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("leaves the question to the model on request", () => {
    const { onOwnWords } = renderPicker();
    fireEvent.click(button("Ask in my own words with AI"));
    expect(onOwnWords).toHaveBeenCalledTimes(1);
  });

  it("is disabled while a turn runs", () => {
    renderPicker({ busy: true });
    for (const each of screen.getAllByRole("button")) {
      expect(each).toBeDisabled();
    }
  });
});
