import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AptyAskFirstCard } from "./apty-ask-first-card";

const LABEL = "Show the IDs and wait for Run checks";

describe("AptyAskFirstCard", () => {
  it("is off when never saved, and saves it on", () => {
    const onChange = vi.fn();
    render(<AptyAskFirstCard settings={{}} onChange={onChange} />);

    const toggle = screen.getByRole("switch", { name: LABEL });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);

    expect(onChange).toHaveBeenCalledWith({ askFirst: true });
  });

  it("cannot be changed when the organization sets it", () => {
    const onChange = vi.fn();
    render(
      <AptyAskFirstCard
        settings={{ askFirst: true }}
        onChange={onChange}
        locked
      />,
    );

    const toggle = screen.getByRole("switch", { name: LABEL });
    expect(toggle).toBeChecked();
    expect(toggle).toBeDisabled();
    expect(screen.getByText("Set by your organization")).toBeInTheDocument();
  });
});
