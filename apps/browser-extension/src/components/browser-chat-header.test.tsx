import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatHandoff } from "../state/chat-handoff";
import { navigationStore } from "../state/navigation-store";

// New chat (header icon and menu row) must save the conversation at once,
// not racing the 1 s debounce, and confirm before stopping a running reply.

const mockUseChatContext = vi.hoisted(() => vi.fn());
const mockSaveConversation = vi.hoisted(() => vi.fn());
const menuDrawerProps = vi.hoisted(() => ({ current: null as unknown }));
const mockUpdateConversation = vi.hoisted(() => vi.fn());
const mockGetConversation = vi.hoisted(() => vi.fn());
const readinessTarget = vi.hoisted(() => ({
  current: {} as { siteHost?: string },
}));

vi.mock("@apty/ui/components/chatbot", () => ({
  useChatContext: mockUseChatContext,
}));

vi.mock("@apty/ui/i18n/context", () => ({
  useTranslation: () => ({ t: (key: string) => key, language: "en" }),
}));

vi.mock("@apty/browser-runtime", () => ({
  conversationStorage: {
    updateConversation: mockUpdateConversation,
    saveConversation: mockSaveConversation,
    getConversation: mockGetConversation,
  },
}));

vi.mock("../lib/open-options", () => ({ openOptions: vi.fn() }));

vi.mock("./shell/menu-drawer", () => ({
  MenuDrawer: (props: unknown) => {
    menuDrawerProps.current = props;
    return null;
  },
}));

vi.mock("./investigation/investigation-context-bar", () => ({
  InvestigationContextBar: () => null,
}));

vi.mock("./connections/use-readiness", () => ({
  useReadiness: () => ({ setupCount: 2, target: readinessTarget.current }),
}));

import { BrowserChatHeader } from "./browser-chat-header";

function userMessage(id: string) {
  return {
    id,
    role: "user" as const,
    parts: [{ type: "text" as const, text: "hi" }],
  };
}

function chat(status: string, interrupt = vi.fn()) {
  mockUseChatContext.mockReturnValue({
    messages: [userMessage("1"), userMessage("2")],
    status,
    setMessages: vi.fn(),
    interrupt,
    sessionId: "session-1",
    bindSession: vi.fn(),
    sendMessage: vi.fn(),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  navigationStore.back();
  navigationStore.closeDrawer();
  mockSaveConversation.mockResolvedValue("conv-1");
  readinessTarget.current = {};
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("BrowserChatHeader — New chat", () => {
  it("shows the Apty mark beside the app's name, not a generic icon", () => {
    chat("idle");
    const { container } = render(<BrowserChatHeader onNewChat={vi.fn()} />);
    const mark = screen.getByTestId("apty-mark");
    expect(mark.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
    expect(mark).toHaveAttribute("alt", "");
    expect(container.querySelector(".lucide-activity")).toBeNull();
  });

  it("saves the conversation immediately, then starts a new chat", async () => {
    const onNewChat = vi.fn();
    chat("idle");

    render(<BrowserChatHeader onNewChat={onNewChat} />);
    fireEvent.click(screen.getByRole("button", { name: "shell.newChat" }));

    await vi.waitFor(() => expect(onNewChat).toHaveBeenCalled());
    expect(mockSaveConversation).toHaveBeenCalled();
    expect(mockSaveConversation.mock.invocationCallOrder[0]).toBeLessThan(
      onNewChat.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("does nothing when the user cancels stopping a running reply", () => {
    const onNewChat = vi.fn();
    const interrupt = vi.fn();
    chat("streaming", interrupt);
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);

    render(<BrowserChatHeader onNewChat={onNewChat} />);
    fireEvent.click(screen.getByRole("button", { name: "shell.newChat" }));

    expect(confirmSpy).toHaveBeenCalledWith("shell.newChatConfirm");
    expect(interrupt).not.toHaveBeenCalled();
    expect(onNewChat).not.toHaveBeenCalled();
  });

  it("interrupts the running reply, saves, then starts a new chat when confirmed", async () => {
    const onNewChat = vi.fn();
    const interrupt = vi.fn().mockResolvedValue(undefined);
    chat("streaming", interrupt);
    vi.spyOn(window, "confirm").mockReturnValue(true);

    render(<BrowserChatHeader onNewChat={onNewChat} />);
    fireEvent.click(screen.getByRole("button", { name: "shell.newChat" }));

    await vi.waitFor(() => expect(onNewChat).toHaveBeenCalled());
    expect(interrupt.mock.invocationCallOrder[0]).toBeLessThan(
      mockSaveConversation.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("gives the menu's New chat row the same path", async () => {
    const onNewChat = vi.fn();
    chat("idle");

    render(<BrowserChatHeader onNewChat={onNewChat} />);
    (menuDrawerProps.current as { onNewChat: () => void }).onNewChat();

    await vi.waitFor(() => expect(onNewChat).toHaveBeenCalled());
    expect(mockSaveConversation).toHaveBeenCalled();
  });
});

describe("BrowserChatHeader — saving", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves the chat with its site, and does not save it again when the tab's site changes", async () => {
    vi.useFakeTimers();
    chat("idle");
    readinessTarget.current = { siteHost: "app.example.com" };

    const { rerender } = render(<BrowserChatHeader onNewChat={vi.fn()} />);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(mockSaveConversation).toHaveBeenCalledWith(
      expect.any(Array),
      "session-1",
      "app.example.com",
    );
    await act(() => vi.advanceTimersByTimeAsync(2000));
    mockUpdateConversation.mockClear();

    readinessTarget.current = { siteHost: "other.example.com" };
    rerender(<BrowserChatHeader onNewChat={vi.fn()} />);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(mockUpdateConversation).not.toHaveBeenCalled();
  });
});

describe("BrowserChatHeader — saving a finished answer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits while the answer runs, and saves it as soon as it finishes", async () => {
    chat("streaming");
    const { rerender } = render(<BrowserChatHeader onNewChat={vi.fn()} />);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(mockSaveConversation).not.toHaveBeenCalled();

    chat("idle");
    rerender(<BrowserChatHeader onNewChat={vi.fn()} />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(mockSaveConversation).toHaveBeenCalledTimes(1);
  });

  it("stores a new chat once when it changes while its first save runs", async () => {
    let stored: (id: string) => void = () => {};
    mockSaveConversation.mockReturnValue(
      new Promise<string>((resolve) => {
        stored = resolve;
      }),
    );
    chat("idle");
    const { rerender } = render(<BrowserChatHeader onNewChat={vi.fn()} />);
    await act(() => vi.advanceTimersByTimeAsync(0));

    chat("idle");
    rerender(<BrowserChatHeader onNewChat={vi.fn()} />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(async () => stored("conv-1"));

    expect(mockSaveConversation).toHaveBeenCalledTimes(1);
    expect(mockUpdateConversation).toHaveBeenCalledWith(
      "conv-1",
      expect.any(Array),
      "session-1",
    );
  });

  it("does not write a chat into the one opened while its save runs", async () => {
    let stored: (id: string) => void = () => {};
    mockSaveConversation.mockReturnValue(
      new Promise<string>((resolve) => {
        stored = resolve;
      }),
    );
    mockGetConversation.mockResolvedValue({ id: "conv-2", messages: [] });
    chat("idle");
    render(<BrowserChatHeader onNewChat={vi.fn()} />);
    await act(() => vi.advanceTimersByTimeAsync(1000));

    const menu = () =>
      menuDrawerProps.current as {
        currentConversationId?: string;
        onSelectConversation: (id: string) => void;
      };
    await act(async () => menu().onSelectConversation("conv-2"));
    await act(async () => stored("conv-1"));

    expect(menu().currentConversationId).toBe("conv-2");
  });
});

describe("BrowserChatHeader — Ask about this result", () => {
  const draft = {
    text: "What does this mean?",
    contexts: [
      { id: "c1", type: "custom" as const, label: "Evidence", value: "{}" },
    ],
  };

  it("starts a new chat with the draft and its chip through the same path, then closes the page", async () => {
    const onNewChat = vi.fn();
    const interrupt = vi.fn().mockResolvedValue(undefined);
    chat("streaming", interrupt);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    navigationStore.openPage("dom-health");

    render(<BrowserChatHeader onNewChat={onNewChat} />);
    act(() => chatHandoff.request(draft));

    await vi.waitFor(() => expect(onNewChat).toHaveBeenCalledWith(draft));
    expect(interrupt.mock.invocationCallOrder[0]).toBeLessThan(
      mockSaveConversation.mock.invocationCallOrder[0] ?? 0,
    );
    expect(mockSaveConversation.mock.invocationCallOrder[0]).toBeLessThan(
      onNewChat.mock.invocationCallOrder[0] ?? 0,
    );
    await vi.waitFor(() => expect(navigationStore.getState().page).toBeNull());
  });

  it("keeps the chat and the page when the user cancels stopping a running reply", async () => {
    const onNewChat = vi.fn();
    chat("streaming");
    vi.spyOn(window, "confirm").mockReturnValue(false);
    navigationStore.openPage("dom-health");

    render(<BrowserChatHeader onNewChat={onNewChat} />);
    act(() => chatHandoff.request(draft));

    await vi.waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(onNewChat).not.toHaveBeenCalled();
    expect(navigationStore.getState().page).toBe("dom-health");
    expect(chatHandoff.take()).toBeNull();
  });
});

describe("BrowserChatHeader — Alt+Left", () => {
  it("goes back one page when a tool page is open, keeping the chat", () => {
    const onNewChat = vi.fn();
    chat("idle");
    navigationStore.openPage("dom-health");

    render(<BrowserChatHeader onNewChat={onNewChat} />);
    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });

    expect(navigationStore.getState().page).toBeNull();
    expect(onNewChat).not.toHaveBeenCalled();
  });

  it("starts a new chat when no page is open", async () => {
    const onNewChat = vi.fn();
    chat("idle");

    render(<BrowserChatHeader onNewChat={onNewChat} />);
    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });

    await vi.waitFor(() => expect(onNewChat).toHaveBeenCalled());
  });
});

describe("BrowserChatHeader — Menu", () => {
  it("opens the menu and reports it as expanded", () => {
    chat("idle");
    const { rerender } = render(<BrowserChatHeader />);
    const menu = screen.getByRole("button", { name: "shell.menu" });
    expect(menu).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(menu);
    rerender(<BrowserChatHeader />);

    expect(navigationStore.getState().drawerOpen).toBe(true);
    expect(menu).toHaveAttribute("aria-expanded", "true");
  });

  it("gives the menu the setup count for its Connections badge", () => {
    chat("idle");
    render(<BrowserChatHeader />);
    expect(menuDrawerProps.current).toMatchObject({ setupCount: 2 });
  });
});
