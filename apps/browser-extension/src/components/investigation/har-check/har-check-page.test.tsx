import {
  capture,
  ENV_PATH,
  harEntriesOf,
  harOf,
} from "@apty/browser-runtime/apty/diagnosis/diagnosis-test-utils";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatHandoff } from "../../../state/chat-handoff";
import { HarCheckPage } from "./har-check-page";

// The shell's header and context bar are tested on their own.
vi.mock("../../shell/tool-page-shell", () => ({
  ToolPageShell: ({
    title,
    children,
    footer,
    hint,
  }: {
    title: string;
    children: ReactNode;
    footer?: ReactNode;
    hint?: string;
  }) => (
    <section aria-label={title}>
      {children}
      {footer}
      {hint && <p>{hint}</p>}
    </section>
  ),
}));

function choose(file: File) {
  const input = document.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
}

const harFile = (har: unknown, name = "customer-tenant.har") =>
  new File([JSON.stringify(har)], name, { type: "application/json" });

beforeEach(() => {
  (
    chrome.storage as unknown as {
      onChanged: { addListener: () => void; removeListener: () => void };
    }
  ).onChanged = { addListener: vi.fn(), removeListener: vi.fn() };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("HarCheckPage", () => {
  it("summarizes the file, runs the visibility check on it and shows the card", async () => {
    render(<HarCheckPage />);
    expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();

    choose(harFile(harOf(harEntriesOf(capture()))));

    expect(
      await screen.findByText(
        "customer-tenant.har: 12 calls, 11 Apty content files",
      ),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Name or sourceId (optional)"), {
      target: { value: "Take a tour" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check" }));

    const card = await screen.findByRole("region", {
      name: "Why “Take a tour” may not be visible",
    });
    expect(card).toHaveTextContent("Cause found");
  });

  it("runs the widget check without a name, and says when the HAR has no page", async () => {
    const har = harOf(harEntriesOf(capture()));
    har.log.entries.shift();
    render(<HarCheckPage />);
    choose(harFile(har));
    await screen.findByText(/Apty content files/);

    fireEvent.change(screen.getByLabelText("What is missing?"), {
      target: { value: "widget" },
    });

    expect(screen.queryByLabelText("Name or sourceId (optional)")).toBeNull();
    expect(
      screen.getByText(
        "This HAR has no page request, so the widget check cannot match the page to an environment.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    expect(
      await screen.findByRole("region", {
        name: "Why the widget may not be visible",
      }),
    ).toBeInTheDocument();
  });

  it("names a file that is not a HAR, and one with no Apty files", async () => {
    render(<HarCheckPage />);

    choose(new File(['{"log":{}}'], "notes.json"));
    expect(
      await screen.findByText(
        "This JSON file has no log entries, so it is not a HAR file.",
      ),
    ).toBeInTheDocument();

    choose(harFile(harOf([{ name: "app.js", body: "" }])));
    expect(
      await screen.findByText("No Apty content files in this HAR"),
    ).toBeInTheDocument();
  });

  it("hands the check's transcript to a new chat, never the file or its name", async () => {
    const request = vi.spyOn(chatHandoff, "request");
    render(<HarCheckPage />);
    choose(harFile(harOf(harEntriesOf(capture()))));
    await screen.findByText(/Apty content files/);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    await screen.findByRole("region", {
      name: "Visibility check: every workflow",
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Ask about this result" }),
    );

    const draft = request.mock.calls[0]?.[0];
    expect(draft?.contexts?.[0]?.label).toBe("HAR file check");
    expect(draft?.contexts?.[0]?.value).toMatch(
      /^Checked from a HAR file, not the live Apty Client\.\nVisibility check of workflows/,
    );
    expect(JSON.stringify(draft)).not.toMatch(/customer-tenant|https?:/);
    expect(draft?.contexts?.[0]?.value).toMatch(
      /from the HAR file's Apty files/,
    );
    expect(draft?.contexts?.[0]?.value).not.toMatch(/Apty Client's files/);
  });

  it("refuses a file over the size limit before reading it into memory (N11)", async () => {
    render(<HarCheckPage />);
    const big = new File(["{}"], "big.har");
    Object.defineProperty(big, "size", { value: 60_000_000 });
    const text = vi.spyOn(big, "text");

    choose(big);

    expect(
      await screen.findByText(
        "This file is over 50 MB, too large to read here.",
      ),
    ).toBeInTheDocument();
    expect(text).not.toHaveBeenCalled();
  });

  it("says Apty's calls brought no file when they all failed, not that the HAR has none (N12)", async () => {
    render(<HarCheckPage />);

    choose(
      harFile(
        harOf([
          { name: "workflow.json", status: 0 },
          { name: "segment.json", status: 403 },
        ]),
      ),
    );

    expect(
      await screen.findByText("Apty's calls in this HAR brought no file"),
    ).toBeInTheDocument();
    expect(screen.queryByText("No Apty content files in this HAR")).toBeNull();
  });

  it("says when the HAR holds more than one Apty environment (N7)", async () => {
    const har = harOf(harEntriesOf(capture()));
    const last = har.log.entries.at(-1)?.request as { url: string };
    last.url = last.url.replace(
      ENV_PATH,
      ENV_PATH.replace(
        /env-[\w-]+$/,
        "env-0e000000-0000-7000-8000-000000000009",
      ),
    );
    render(<HarCheckPage />);

    choose(harFile(har));

    expect(
      await screen.findByText(
        "This HAR holds calls from 2 Apty environments; the checks read the newest one's files.",
      ),
    ).toBeInTheDocument();
  });

  it("says what a 4.x HAR is checked for, not that the checks are 5.x only (C15)", async () => {
    render(<HarCheckPage />);

    choose(harFile(harOf(harEntriesOf(capture("content-4x")))));

    expect(
      await screen.findByText(
        "This HAR holds 4.x content files: the HAR check covers 4.x workflows and the widget. Check other 4.x items in a case on the page.",
      ),
    ).toBeInTheDocument();
  });

  it("forgets the file when cleared", async () => {
    render(<HarCheckPage />);
    choose(harFile(harOf(harEntriesOf(capture()))));
    await screen.findByText(/Apty content files/);

    fireEvent.click(screen.getByRole("button", { name: "Clear file" }));

    await waitFor(() =>
      expect(screen.queryByText(/Apty content files/)).toBeNull(),
    );
    expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();
  });
  it("runs the Ask Dapty check on the HAR's chat calls, with no name field", async () => {
    const har = harOf(
      harEntriesOf(capture()),
      "https://intranet.example.org/crm",
    );
    har.log.entries.push({
      startedDateTime: "2026-10-29T10:00:09.000Z",
      request: {
        method: "POST",
        url: "https://api.app.apty.ai/ai-service/api/v1/ai/t-1/widget/chat?applicationId=0a000000-0000-7000-8000-000000000001",
        postData: { text: JSON.stringify({ message: "help", context: [] }) },
      },
      response: { status: 0, content: { mimeType: "" } },
    } as (typeof har.log.entries)[number]);
    render(<HarCheckPage />);
    choose(harFile(har));

    expect(
      await screen.findByText(
        "Ask Dapty: 1 chat call(s) and 0 stored chat(s).",
      ),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("What is missing?"), {
      target: { value: "dapty" },
    });
    expect(screen.queryByLabelText("Name or sourceId (optional)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Check" }));

    const card = await screen.findByRole("region", {
      name: "Ask Dapty chat check",
    });
    expect(card).toHaveTextContent("Rule DAP-04");
  });

  it("says when the HAR holds no Ask Dapty chat", async () => {
    render(<HarCheckPage />);
    choose(harFile(harOf(harEntriesOf(capture()))));
    await screen.findByText(/Apty content files/);

    fireEvent.change(screen.getByLabelText("What is missing?"), {
      target: { value: "dapty" },
    });

    expect(
      screen.getByText(
        "This HAR holds no Ask Dapty chat call. Record one with the widget's chat open, asking the question again.",
      ),
    ).toBeInTheDocument();
  });
});

describe("HarCheckPage — a HAR from the 4.x Client's service worker (K15 B)", () => {
  it("offers the tab's page for a HAR with no page, and checks against it once confirmed", async () => {
    (chrome as unknown as { tabs: unknown }).tabs = {
      query: vi.fn(async () => [
        { id: 3, url: "https://uat.crm.example.com/leads?session=FIXTURE" },
      ]),
    };
    const har = harOf(harEntriesOf(capture("content-4x")));
    har.log.entries.shift();
    render(<HarCheckPage />);
    choose(harFile(har));
    await screen.findByText(/Apty content files/);
    fireEvent.change(screen.getByLabelText("What is missing?"), {
      target: { value: "widget" },
    });
    const use = await screen.findByRole("checkbox", {
      name: "Use the page open in this tab: https://uat.crm.example.com/leads",
    });
    expect(use).not.toBeChecked();
    fireEvent.click(use);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    const card = await screen.findByRole("region", {
      name: "Why the widget may not be visible",
    });
    await waitFor(() => expect(card).toHaveTextContent(/FIXTURE CRM: UAT/));
  });
});
