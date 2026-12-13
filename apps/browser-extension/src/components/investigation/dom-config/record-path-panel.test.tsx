import type { DomConfigRecordingView } from "@apty/browser-runtime/apty/dom-config/index";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PathRecordingState } from "./dom-config-store";
import { RecordedPathSummary, RecordPathPanel } from "./record-path-panel";

const VIEW: DomConfigRecordingView = {
  path: {
    startUrl: "https://erp.test/shell.html",
    startFingerprint: "Home",
    salt: "s",
    typed: true,
    steps: [
      {
        frameKey: "top",
        domPath: "html:nth-of-type(1)",
        targetId: "a",
        action: "click",
        fingerprint: "A",
      },
      {
        frameKey: "Patient chart",
        domPath: "html:nth-of-type(1)",
        targetId: "b",
        action: "dblclick",
        fingerprint: "B",
        unsafe: true,
      },
    ],
  },
  steps: [
    { label: "Orders", action: "click", unsafe: false, frameNotKept: false },
    { label: "", action: "dblclick", unsafe: true, frameNotKept: true },
  ],
  lost: 1,
};

const recording = (
  status: PathRecordingState["status"],
  extra: Partial<PathRecordingState> = {},
): PathRecordingState => ({
  status,
  tabId: 5,
  view: status === "idle" ? null : VIEW,
  error: null,
  ...extra,
});

function panel(
  state: PathRecordingState,
  disabledReason: string | null = null,
) {
  const handlers = { onStart: vi.fn(), onStop: vi.fn(), onCancel: vi.fn() };
  render(
    <RecordPathPanel
      recording={state}
      disabledReason={disabledReason}
      {...handlers}
    />,
  );
  return handlers;
}

describe("RecordPathPanel", () => {
  it("starts a recording, unless the tab cannot be captured", () => {
    const { onStart } = panel(recording("idle"));
    fireEvent.click(screen.getByRole("button", { name: "Record a path" }));
    expect(onStart).toHaveBeenCalled();
  });

  it("is disabled with the capture's own reason", () => {
    panel(recording("idle"), "Open a web page");
    expect(
      screen.getByRole("button", { name: "Record a path" }),
    ).toBeDisabled();
  });

  it("announces the steps while recording, lists them with their warnings, and stops or cancels", () => {
    const { onStop, onCancel } = panel(recording("recording"));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Recording your clicks. Steps: 2",
    );
    const steps = screen.getAllByRole("listitem");
    expect(steps[0]).toHaveTextContent("Click Orders");
    expect(steps[1]).toHaveTextContent(
      "Double-click (unnamed control) · looks like it saves, submits or deletes · in a frame that is not kept",
    );
    expect(screen.getByText(/You typed while recording/)).toBeInTheDocument();
    expect(screen.getByText(/A step clicks a control/)).toBeInTheDocument();
    expect(screen.getByText(/could not be read: 1/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onStop).toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });

  it("holds a stopped path until Capture, or discards it", () => {
    const { onCancel } = panel(recording("stopped"));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Capture this page to attach it",
    );
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Discard path" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("says why recording did not start", () => {
    panel(recording("idle", { error: "screen unreadable" }));
    expect(screen.getByRole("alert")).toHaveTextContent("screen unreadable");
  });
});

describe("RecordedPathSummary", () => {
  it("asks for the start when it was not kept, and says whether the tab showed it", async () => {
    const onSetStart = vi
      .fn()
      .mockResolvedValueOnce("different")
      .mockResolvedValueOnce("set");
    const onRemove = vi.fn();
    render(
      <RecordedPathSummary
        path={{ ...VIEW.path, startUrl: null, typed: false }}
        disabled={false}
        onSetStart={onSetStart}
        onRemove={onRemove}
      />,
    );
    expect(screen.getByText(/address was not kept/)).toBeInTheDocument();
    const useAsStart = screen.getByRole("button", {
      name: "Use this as the start",
    });
    fireEvent.click(useAsStart);
    expect(
      await screen.findByText(/does not show the screen this path started on/),
    ).toBeInTheDocument();
    fireEvent.click(useAsStart);
    expect(
      await screen.findByText(/now this path's start/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove path" }));
    expect(onRemove).toHaveBeenCalled();
  });
});
