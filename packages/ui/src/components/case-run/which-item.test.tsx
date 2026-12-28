import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WhichItem, type WhichItemProps } from "./which-item";

const items = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    kind: i % 2 ? ("launcher" as const) : ("tooltip" as const),
    name: `Field hint ${i + 1}`,
    id: String(i + 1),
  }));

function renderQuestion(props: Partial<WhichItemProps> = {}) {
  const onPick = vi.fn();
  const onNotListed = vi.fn();
  const list = props.items ?? items(3);
  render(
    <WhichItem
      items={list}
      total={list.length}
      onPick={onPick}
      onNotListed={onNotListed}
      {...props}
    />,
  );
  return { onPick, onNotListed };
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("WhichItem", () => {
  it("names the kind on each choice only when the question does not have one", () => {
    const { onPick } = renderQuestion();
    fireEvent.click(button("Field hint 2 (launcher)"));
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "launcher", id: "2" }),
    );
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("shows the eight nearest and finds the others by name", () => {
    const { onPick } = renderQuestion({ items: items(30), kind: "tooltip" });
    expect(screen.getByText("Which tooltip?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Field hint 9" })).toBeNull();
    const search = screen.getByRole("searchbox", { name: "Find by name" });
    fireEvent.change(search, { target: { value: "HINT 27" } });
    fireEvent.click(button("Field hint 27"));
    expect(onPick).toHaveBeenCalledTimes(1);
    fireEvent.change(search, { target: { value: "nothing like it" } });
    expect(screen.getByRole("status")).toHaveTextContent(
      "No published name contains this.",
    );
    expect(button("It's not in this list")).toBeEnabled();
  });

  it("says what it means when the item is not listed, and still lets the SE pick", () => {
    renderQuestion({ notListed: true, kind: "tooltip" });
    expect(screen.getByText("Not published here")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "It's not in this list" }),
    ).toBeNull();
    expect(button("Field hint 1")).toBeEnabled();
  });

  it("is disabled while a turn runs", () => {
    renderQuestion({ busy: true });
    for (const each of screen.getAllByRole("button")) {
      expect(each).toBeDisabled();
    }
  });
});
