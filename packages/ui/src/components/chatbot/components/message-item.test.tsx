import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as downloadLib from "../../../lib/download";
import type { UIMessage } from "../../../types";
import { ComponentsContext } from "../context";
import { CollapsedMessageItem, DefaultMessageItem } from "./message-item";

function assistantMessage(text: string): UIMessage {
  return {
    id: "msg-1",
    role: "assistant",
    parts: [{ type: "text", text }],
    timestamp: Date.now(),
  };
}

describe("DefaultMessageItem — copy/download actions", () => {
  it("shows a checkmark after a successful copy, then reverts", async () => {
    vi.useFakeTimers();
    const onCopy = vi.fn().mockResolvedValue(true);

    render(
      <DefaultMessageItem
        message={assistantMessage("hello world")}
        isLast
        onCopy={onCopy}
      />,
    );

    const copyButton = screen.getByRole("button", { name: /^copy$/i });
    fireEvent.click(copyButton);

    await vi.waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^copied$/i }),
      ).toBeInTheDocument();
    });
    expect(onCopy).toHaveBeenCalledWith("hello world");

    vi.advanceTimersByTime(2000);
    await vi.waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^copy$/i }),
      ).toBeInTheDocument();
    });

    vi.useRealTimers();
  });

  it("does not show a checkmark when the copy fails", async () => {
    const onCopy = vi.fn().mockResolvedValue(false);

    render(
      <DefaultMessageItem
        message={assistantMessage("hello world")}
        isLast
        onCopy={onCopy}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^copy$/i }));

    await waitFor(() => expect(onCopy).toHaveBeenCalled());
    expect(
      screen.queryByRole("button", { name: /^copied$/i }),
    ).not.toBeInTheDocument();
  });

  it("treats a plain void-returning onCopy (legacy consumers) as success", async () => {
    const onCopy = vi.fn();

    render(
      <DefaultMessageItem
        message={assistantMessage("hello world")}
        isLast
        onCopy={onCopy}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^copy$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^copied$/i }),
      ).toBeInTheDocument();
    });
  });

  it("always renders a Download action, independent of onCopy, and triggers downloadText", () => {
    const downloadSpy = vi
      .spyOn(downloadLib, "downloadText")
      .mockReturnValue(true);

    render(
      <DefaultMessageItem message={assistantMessage("some content")} isLast />,
    );

    fireEvent.click(screen.getByRole("button", { name: /download/i }));

    expect(downloadSpy).toHaveBeenCalledWith(
      expect.stringMatching(/^message-.*\.md$/),
      "some content",
      "text/markdown",
    );
  });
});

describe("DefaultMessageItem — export header", () => {
  it("downloads the text through formatExport", () => {
    const downloadSpy = vi
      .spyOn(downloadLib, "downloadText")
      .mockReturnValue(true);

    render(
      <DefaultMessageItem
        message={assistantMessage("some content")}
        isLast
        formatExport={(text) => `HEADER\n\n${text}`}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /download/i }));

    expect(downloadSpy).toHaveBeenCalledWith(
      expect.stringMatching(/^message-.*\.md$/),
      "HEADER\n\nsome content",
      "text/markdown",
    );
  });
});

describe("toolFooter slot", () => {
  const toolMessage: UIMessage = {
    id: "msg-tool",
    role: "assistant",
    parts: [
      {
        type: "tool",
        toolName: "inspect_extension_network",
        toolCallId: "call-1",
        input: {},
        output: { ok: true },
        state: "completed",
      },
    ],
    timestamp: Date.now(),
  };
  const slots = {
    toolFooter: ({ tool }: { tool: { toolName: string } }) => (
      <span>footer for {tool.toolName}</span>
    ),
  };

  it.each([
    ["full", <DefaultMessageItem key="full" message={toolMessage} isLast />],
    ["collapsed", <CollapsedMessageItem key="c" message={toolMessage} />],
  ])("renders under a tool call in the %s view", (_view, element) => {
    render(
      <ComponentsContext.Provider value={{ components: {}, slots }}>
        {element}
      </ComponentsContext.Provider>,
    );

    expect(
      screen.getByText("footer for inspect_extension_network"),
    ).toBeInTheDocument();
  });
});

describe("DefaultMessageItem — image file parts", () => {
  function fileMessage(url: string): UIMessage {
    return {
      id: "msg-file",
      role: "user",
      parts: [
        { type: "file", mediaType: "image/png", url, filename: "shot.png" },
      ],
      timestamp: Date.now(),
    } as UIMessage;
  }

  it("never loads a remote image URL from a file part", () => {
    const { container } = render(
      <DefaultMessageItem
        message={fileMessage("https://evil.test/leak.png?d=SECRET")}
        isLast={false}
      />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toContain("evil.test");
    expect(screen.getByText("shot.png")).toBeInTheDocument();
  });

  it("renders a data: image file part", () => {
    const url = "data:image/png;base64,AAAA";
    const { container } = render(
      <DefaultMessageItem message={fileMessage(url)} isLast={false} />,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe(url);
  });
});

describe("DefaultMessageItem — screenshot links", () => {
  const data = "data:image/png;base64,AAAA";

  function screenshotMessage(text: string): UIMessage {
    return {
      id: "msg-shot",
      role: "assistant",
      parts: [
        {
          type: "tool",
          toolName: "capture_screenshot",
          toolCallId: "call-1",
          input: {},
          state: "completed",
          screenshotUid: "screenshot_1_x",
          screenshot: data,
        },
        { type: "text", text },
      ],
      timestamp: Date.now(),
    } as UIMessage;
  }

  it.each([
    ["a screenshot placeholder", "see [[screenshot:1]]"],
    [
      "a link under the host earlier versions wrote",
      "see ![](https://aipex-screenshot.invalid/screenshot_1_x)",
    ],
  ])("shows the screenshot for %s", async (_name, text) => {
    const { container } = render(
      <DefaultMessageItem message={screenshotMessage(text)} isLast={false} />,
    );
    await waitFor(() =>
      expect(
        Array.from(container.querySelectorAll("img")).map((img) =>
          img.getAttribute("src"),
        ),
      ).toContain(data),
    );
  });
});

describe("DefaultMessageItem — a failed turn", () => {
  function failed(
    kind: "badKey" | "rateLimit" | "timeout",
    extra: { retryAfterMs?: number; text?: string } = {},
  ): UIMessage {
    return {
      id: "msg-err",
      role: "assistant",
      parts: extra.text ? [{ type: "text", text: extra.text }] : [],
      metadata: {
        errorCode: "LLM_API_ERROR",
        error: {
          kind,
          message: "401 Incorrect API key provided",
          ...(extra.retryAfterMs ? { retryAfterMs: extra.retryAfterMs } : {}),
        },
      },
    };
  }

  it("shows an alert after what streamed, with the cause, the provider's words under Details, Retry and the provider settings", () => {
    const onRegenerate = vi.fn();
    const onOpenProviderSettings = vi.fn();
    render(
      <DefaultMessageItem
        message={failed("badKey", { text: "partial answer" })}
        isLast
        onRegenerate={onRegenerate}
        onOpenProviderSettings={onOpenProviderSettings}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(screen.getByText("partial answer")).toBeInTheDocument();
    expect(alert).toHaveTextContent("Couldn't get an answer");
    expect(alert).toHaveTextContent(/rejected the request/i);
    const details = screen.getByText("Details").closest("details");
    expect(details).not.toHaveAttribute("open");
    expect(details).toHaveTextContent("401 Incorrect API key provided");

    const actions = within(alert).getAllByRole("button");
    expect(actions.map((b) => b.textContent)).toEqual([
      "Retry",
      "Open AI provider settings",
    ]);
    fireEvent.click(actions[0]!);
    fireEvent.click(actions[1]!);
    expect(onRegenerate).toHaveBeenCalledOnce();
    expect(onOpenProviderSettings).toHaveBeenCalledOnce();
  });

  it("offers no provider settings for a failure they cannot fix, and says when to retry", () => {
    render(
      <DefaultMessageItem
        message={failed("rateLimit", { retryAfterMs: 12_000 })}
        isLast
        onRegenerate={vi.fn()}
        onOpenProviderSettings={vi.fn()}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/retry in about 12 s/i);
    expect(
      within(alert).queryByRole("button", { name: /provider settings/i }),
    ).not.toBeInTheDocument();
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeVisible();
  });

  it("offers no Retry on an earlier failure, since Retry regenerates the last answer", () => {
    render(
      <DefaultMessageItem
        message={failed("timeout")}
        isLast={false}
        onRegenerate={vi.fn()}
      />,
    );

    expect(
      within(screen.getByRole("alert")).queryByRole("button"),
    ).not.toBeInTheDocument();
  });
});

describe("DefaultMessageItem — the user's message", () => {
  it("puts the words in a quiet bubble and the context chips under it, in the order sent", () => {
    const { container } = render(
      <DefaultMessageItem
        message={{
          id: "msg-user",
          role: "user",
          parts: [
            {
              type: "context",
              contextType: "custom",
              label: "DOM health result",
              value: "{}",
            },
            { type: "text", text: "What should we fix first?" },
          ],
        }}
      />,
    );

    const words = screen.getByText("What should we fix first?");
    const chip = screen.getByText("DOM health result");
    expect(
      words.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(container.querySelector(".is-user")).not.toBeNull();
    expect(container.querySelector(".bg-primary")).toBeNull();
  });
});

describe("DefaultMessageItem — actions on every answer", () => {
  it("shows the last answer's actions, Retry among them", () => {
    const { container } = render(
      <DefaultMessageItem
        message={assistantMessage("latest")}
        isLast
        onRegenerate={vi.fn()}
        onCopy={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(container.querySelector(".opacity-0")).toBeNull();
  });

  it("keeps an earlier answer's Copy until hover or focus, and offers no Retry there", () => {
    const { container } = render(
      <DefaultMessageItem
        message={assistantMessage("earlier")}
        isLast={false}
        onRegenerate={vi.fn()}
        onCopy={vi.fn()}
      />,
    );

    const copy = screen.getByRole("button", { name: /^copy$/i });
    expect(copy.closest(".opacity-0")).not.toBeNull();
    expect(
      container
        .querySelector(".opacity-0")
        ?.className.includes("group-focus-within/message:opacity-100"),
    ).toBe(true);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("copies the whole answer once, not once per paragraph part", async () => {
    const onCopy = vi.fn().mockResolvedValue(true);
    render(
      <DefaultMessageItem
        message={{
          id: "msg-2",
          role: "assistant",
          parts: [
            { type: "text", text: "first" },
            { type: "text", text: "second" },
          ],
        }}
        isLast
        onCopy={onCopy}
      />,
    );

    expect(screen.getAllByRole("button", { name: /^copy$/i })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /^copy$/i }));
    await waitFor(() => expect(onCopy).toHaveBeenCalledWith("first\nsecond"));
  });
});

describe("DefaultMessageItem — grounding marks (K18)", () => {
  it("checks nothing in a turn with no decision", () => {
    render(
      <DefaultMessageItem
        message={assistantMessage("Open Widget Activation in Admin.")}
        isLast
      />,
    );
    expect(screen.queryByTestId("kb-ungrounded-line")).toBeNull();
    expect(document.querySelector("[data-kb-ungrounded]")).toBeNull();
  });
});

describe("DefaultMessageItem — a model answer (KB-RAG K27, F2)", () => {
  const decision = {
    route: "model" as const,
    version: "unknown" as const,
    versionSource: "unknown" as const,
  };

  it("is labelled, and a menu path in it is flagged as not found in the KB", async () => {
    render(
      <DefaultMessageItem
        message={{
          ...assistantMessage(
            "Go to Admin Portal → Applications → Settings to change it.",
          ),
          metadata: { decision },
        }}
        isLast
      />,
    );
    expect(screen.getByTestId("not-from-kb")).toHaveTextContent(
      "AI answer, not from the KB or a check",
    );
    // K29, D5: the phrase is underlined with a tooltip, and one line counts them.
    expect(screen.getByTestId("kb-ungrounded-line")).toHaveTextContent(
      "1 phrase is not in the KB",
    );
    await waitFor(() =>
      expect(
        [...document.querySelectorAll("[data-kb-ungrounded]")].map(
          (mark) => mark.textContent,
        ),
      ).toEqual(["Admin Portal → Applications → Settings"]),
    );
  });

  it("is not labelled when a check answered", () => {
    render(
      <DefaultMessageItem
        message={{
          ...assistantMessage("From a check"),
          metadata: { decision: { ...decision, route: "check" as const } },
        }}
        isLast
      />,
    );
    expect(screen.queryByTestId("not-from-kb")).toBeNull();
  });
});

describe("DefaultMessageItem — the turn's decision (KB-RAG K25, A2)", () => {
  const withDecision = (
    decision: NonNullable<UIMessage["metadata"]>["decision"],
  ) => ({
    ...assistantMessage("From the model"),
    metadata: { decision },
  });

  it("shows no KB-outcome line above a model reply, a how-to included (owner U-3)", () => {
    for (const decision of [
      { route: "model", version: "4.x", versionSource: "user" },
      { route: "model", version: "4.x", versionSource: "user", howTo: true },
    ] as const) {
      const { unmount } = render(
        <DefaultMessageItem message={withDecision(decision)} />,
      );
      expect(screen.queryByTestId("kb-decision-line")).toBeNull();
      unmount();
    }
  });

  it("Why this answer is collapsed and lists the route and version, and no packs", () => {
    render(
      <DefaultMessageItem
        message={withDecision({
          route: "model",
          version: "4.x",
          versionSource: "user",
        })}
      />,
    );
    const details = screen.getByTestId("turn-decision");
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText("Why this answer")).toBeInTheDocument();
    expect(details).toHaveTextContent("Answered by: the AI model");
    expect(details).toHaveTextContent("Apty version: 4.x (your choice)");
    expect(details).not.toHaveTextContent(/Packs|KB:/);
  });
});

describe('DefaultMessageItem — copying "Why this answer" (KB-RAG K27, F10)', () => {
  const decision = {
    route: "check" as const,
    version: "4.x" as const,
    versionSource: "files" as const,
    checkPackId: "content-not-visible",
  };

  it("copies the record's lines while the disclosure is collapsed, with no question or card text", async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    render(
      <DefaultMessageItem
        message={{
          ...assistantMessage("FIXTURE answer text"),
          metadata: { decision },
        }}
        isLast
      />,
    );
    expect(screen.getByTestId("turn-decision")).not.toHaveAttribute("open");
    fireEvent.click(
      screen.getByRole("button", { name: "Copy why this answer" }),
    );
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const copied = String(writeText.mock.calls[0]?.[0 as never]);
    expect(copied.split("\n")).toHaveLength(3);
    expect(copied.startsWith("Why this answer\n- ")).toBe(true);
    expect(copied).not.toContain("FIXTURE answer text");
  });

  it("shows the record on a turn that ended in a model error", () => {
    render(
      <DefaultMessageItem
        message={{
          ...assistantMessage(""),
          metadata: {
            decision,
            errorCode: "PROVIDER_ERROR",
            error: { kind: "provider", message: "FIXTURE failure" },
          } as never,
        }}
        isLast
      />,
    );
    expect(screen.getByTestId("turn-decision")).toBeInTheDocument();
  });

  it("puts the record's lines in a copied reply", async () => {
    const onCopy = vi.fn(async () => true);
    render(
      <DefaultMessageItem
        message={{
          ...assistantMessage("FIXTURE answer text"),
          metadata: { decision },
        }}
        isLast
        onCopy={onCopy}
      />,
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: "Copy" }).at(-1) as HTMLElement,
    );
    await waitFor(() => expect(onCopy).toHaveBeenCalled());
    const exported = String(onCopy.mock.calls[0]?.[0 as never]);
    expect(exported).toMatch(/^FIXTURE answer text\n\nWhy this answer\n- /);
  });
});

describe("DefaultMessageItem — where an answer came from (KB-RAG K27, E1)", () => {
  const decision = (
    route: "check" | "kb" | "model",
    extra: Record<string, unknown> = {},
  ) => ({
    route,
    version: "4.x" as const,
    versionSource: "files" as const,
    ...extra,
  });
  const chips = () =>
    screen
      .getByTestId("turn-source-chips")
      .querySelectorAll("li")
      .values()
      .map((li) => li.textContent)
      .toArray();

  it.each([
    ["check", "Check"],
    ["kb", "KB card"],
  ] as const)("%s: names its source and the version and how it was decided, and no pack expiry", (route, source) => {
    render(
      <DefaultMessageItem
        message={{
          ...assistantMessage("FIXTURE answer"),
          metadata: { decision: decision(route) as never },
        }}
        isLast
      />,
    );
    expect(chips()).toEqual([source, "4.x, from the files"]);
    expect(screen.queryByText(/Pack expires/)).toBeNull();
  });

  it("model: one line in place of the chips (K29, D5); the source and the version are in Why this answer", () => {
    render(
      <DefaultMessageItem
        message={{
          ...assistantMessage("FIXTURE answer"),
          metadata: { decision: decision("model") as never },
        }}
        isLast
      />,
    );
    expect(screen.queryByTestId("turn-source-chips")).toBeNull();
    expect(screen.getByTestId("not-from-kb")).toHaveTextContent(
      "AI answer, not from the KB or a check",
    );
    expect(screen.getByTestId("turn-decision")).toHaveTextContent(
      "Answered by: the AI model",
    );
    expect(screen.getByTestId("turn-decision")).toHaveTextContent(
      "Apty version: 4.x (from the Apty Client's files)",
    );
  });

  it("says the version is unknown", () => {
    render(
      <DefaultMessageItem
        message={{
          ...assistantMessage("FIXTURE answer"),
          metadata: {
            decision: decision("check", {
              version: "unknown",
              versionSource: "unknown",
            }) as never,
          },
        }}
        isLast
      />,
    );
    expect(chips()).toEqual(["Check", "Apty version unknown"]);
  });
});

describe("DefaultMessageItem — a model answer that explains the chat's checks (KB-RAG K27, E6)", () => {
  const decision = {
    route: "model" as const,
    version: "4.x" as const,
    versionSource: "files" as const,
    grounding: "conversation" as const,
  };
  const explained = (text: string) => (
    <DefaultMessageItem
      message={{ ...assistantMessage(text), metadata: { decision } }}
      isLast
    />
  );

  it("says what it explains instead of 'Not from the KB', and flags nothing", async () => {
    render(
      explained(
        "The check found the banner off. Turn on Glowing Banner. Does the banner glow now?",
      ),
    );
    expect(screen.getByTestId("explains-evidence")).toHaveTextContent(
      "Explains the checks above",
    );
    expect(screen.queryByTestId("not-from-kb")).toBeNull();
    expect(
      screen.getByTestId("turn-source-chips").querySelector("li")?.textContent,
    ).toBe("Model, explaining the checks above");
    expect(document.querySelector("[data-kb-ungrounded]")).toBeNull();
    expect(screen.queryByText(/Not found in/)).toBeNull();
  });

  it("adds a line to Why this answer", () => {
    render(explained("FIXTURE answer"));
    expect(screen.getByTestId("turn-decision")).toHaveTextContent(
      "The model explained the checks earlier in this chat",
    );
  });
});

describe("DefaultMessageItem — one question per turn (KB-RAG K28, F5)", () => {
  const THREE = [
    "I need a little more to go on.",
    "",
    "- Which segment should see the workflow?",
    "- Is it published?",
    "- Does it fail for every user?",
  ].join("\n");

  it("shows the first question and folds the other two, with no text lost", () => {
    const { container } = render(
      <DefaultMessageItem message={assistantMessage(THREE)} />,
    );
    const more = screen.getByTestId("more-questions");
    expect(more.tagName).toBe("DETAILS");
    expect(more).not.toHaveAttribute("open");
    expect(within(more).getByText("More questions (2)")).toBeInTheDocument();
    expect(more).toHaveTextContent("Is it published?");
    expect(more).toHaveTextContent("Does it fail for every user?");
    expect(more).not.toHaveTextContent("Which segment");
    for (const line of THREE.split("\n").filter(Boolean)) {
      expect(container.textContent).toContain(line.replace(/^- /, ""));
    }
  });

  it("leaves a one-question reply and a reply still streaming unfolded", () => {
    render(
      <DefaultMessageItem
        message={assistantMessage(
          "The rules match. Should I check the segment?",
        )}
      />,
    );
    expect(screen.queryByTestId("more-questions")).toBeNull();
    render(
      <DefaultMessageItem
        message={{ ...assistantMessage(THREE), id: "msg-2" }}
        isLast
        isStreaming
      />,
    );
    expect(screen.queryByTestId("more-questions")).toBeNull();
  });
});

describe("DefaultMessageItem — a verdict carries its own source line and actions (KB-RAG K29, D4)", () => {
  const decision = {
    route: "check" as const,
    version: "5.x" as const,
    versionSource: "user" as const,
    checkPackId: "content-not-visible",
  };
  const checkTurn: UIMessage = {
    id: "a-check",
    role: "assistant",
    parts: [
      {
        type: "tool",
        toolName: "run_diagnosis",
        toolCallId: "call-check",
        input: { kind: "workflow" },
        output: { verdict: { status: "cause_found" } },
        state: "completed",
      },
    ],
    metadata: { decision: decision as never },
  };

  it("shows no chips and no Why this answer of its own, and gives the card its turn's decision", async () => {
    const { TurnContext } = await import("../turn-context");
    const { useContext } = await import("react");
    const seen: unknown[] = [];
    function Slot() {
      seen.push(useContext(TurnContext)?.decision);
      return <p>FIXTURE verdict</p>;
    }
    render(
      <ComponentsContext.Provider
        value={{ components: {}, slots: { toolDisplay: () => <Slot /> } }}
      >
        <DefaultMessageItem message={checkTurn} isLast />
      </ComponentsContext.Provider>,
    );
    expect(screen.getByText("FIXTURE verdict")).toBeInTheDocument();
    expect(screen.queryByTestId("turn-source-chips")).toBeNull();
    expect(screen.queryByTestId("turn-decision")).toBeNull();
    expect(seen.at(-1)).toEqual(decision);
  });
});

describe("WhyThisAnswerPanel (KB-RAG K29, D2)", () => {
  it("lists the record, copies it and closes", async () => {
    const { WhyThisAnswerPanel } = await import("./turn-decision-note");
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    const onClose = vi.fn();
    render(
      <WhyThisAnswerPanel
        decision={{
          route: "check",
          version: "5.x",
          versionSource: "user",
          checkPackId: "content-not-visible",
        }}
        onClose={onClose}
      />,
    );
    const panel = screen.getByRole("region", { name: "Why this answer" });
    expect(panel).toHaveTextContent(
      "Answered by: the check pack content-not-visible",
    );
    expect(
      screen.getByRole("heading", { name: "Why this answer" }),
    ).toHaveFocus();
    fireEvent.click(
      within(panel).getByRole("button", { name: "Copy why this answer" }),
    );
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(String((writeText.mock.calls as unknown[][])[0]?.[0])).toMatch(
      /^Why this answer\n- /,
    );
    fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("DefaultMessageItem — model answers that say what they are (KB-RAG K29, D5)", () => {
  const decision = {
    route: "model" as const,
    version: "5.x" as const,
    versionSource: "user" as const,
  };
  const REPLY = [
    'I could not find a "Widget Activation" setting in the Apty KB.',
    "The toggle may be in the application settings, widget configuration, or environment settings area.",
    "Ask Apty Support or the KB owner, or check Apty Studio and Apty Admin; Confluence may help.",
  ].join(" ");

  it("a model-only answer carries one line in place of the chips", () => {
    render(
      <DefaultMessageItem
        message={{
          ...assistantMessage("FIXTURE model answer"),
          metadata: { decision },
        }}
        isLast
      />,
    );
    expect(screen.getByTestId("not-from-kb")).toHaveTextContent(
      "AI answer, not from the KB or a check",
    );
    expect(screen.queryByTestId("turn-source-chips")).toBeNull();
  });

  it("the Widget Activation reply shows one line and flags only Widget Activation and the guessed place, never a product or role name", async () => {
    render(
      <DefaultMessageItem
        message={{ ...assistantMessage(REPLY), metadata: { decision } }}
        isLast
      />,
    );
    expect(screen.getByTestId("kb-ungrounded-line")).toHaveTextContent(
      "2 phrases are not in the KB",
    );
    expect(screen.queryByText(/^Not found in the KB:/)).toBeNull();
    await waitFor(() =>
      expect(
        [...document.querySelectorAll("[data-kb-ungrounded]")].map(
          (mark) => mark.textContent,
        ),
      ).toEqual([
        "Widget Activation",
        "The toggle may be in the application settings, widget configuration, or environment settings area.",
      ]),
    );
    const marks = [...document.querySelectorAll("[data-kb-ungrounded]")];
    for (const name of [
      "Apty",
      "Apty Studio",
      "Apty Admin",
      "Apty Support",
      "KB owner",
      "Confluence",
    ]) {
      expect(marks.some((mark) => mark.textContent === name)).toBe(false);
    }
    expect(marks.every((mark) => mark.getAttribute("title"))).toBe(true);
    expect(
      marks.every((mark) => mark.className.includes("decoration-dotted")),
    ).toBe(true);
  });
});
