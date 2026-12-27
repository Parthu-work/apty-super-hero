/**
 * BrowserChatHeader
 * The side panel header (KB-RAG K29, L1), at most 96 px: Menu, the app
 * mark, the title, the pack-status icon and New chat, then one context
 * line; conversation persistence and the menu drawer with the recent chats.
 */

import { createLogger } from "@apty/agent-core";
import { conversationStorage } from "@apty/browser-runtime";
import { useChatContext } from "@apty/ui/components/chatbot";
import { AptyMark } from "@apty/ui/components/ui/apty-mark";
import { Button } from "@apty/ui/components/ui/button";
import { useTranslation } from "@apty/ui/i18n/context";
import { cn } from "@apty/ui/lib/utils";
import type { ChatDraft, HeaderProps } from "@apty/ui/types";
import { MenuIcon, SquarePenIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { openOptions } from "../lib/open-options";
import { releaseConversationTabBinding } from "../services/conversation-tab-binding";
import {
  fromStorageFormat,
  toStorageFormat,
} from "../services/message-adapter";
import { chatHandoff } from "../state/chat-handoff";
import { navigationStore, useNavigation } from "../state/navigation-store";
import { useReadiness } from "./connections/use-readiness";
import { InvestigationContextBar } from "./investigation/investigation-context-bar";
import { JobBar } from "./shell/job-bar";
import { MenuDrawer } from "./shell/menu-drawer";

const log = createLogger("BrowserChatHeader");

/** A running answer changes many times a second; a finished one is saved at once. */
const RUNNING_SAVE_DELAY_MS = 1000;

export function BrowserChatHeader({
  title: _title,
  onSettingsClick: _onSettingsClick,
  onNewChat,
  className,
  children,
  ...props
}: HeaderProps) {
  const { t } = useTranslation();
  const {
    messages,
    status,
    setMessages,
    interrupt,
    sessionId,
    bindSession,
    sendMessage,
  } = useChatContext();
  const { page, drawerOpen } = useNavigation();
  const { setupCount, target } = useReadiness();
  const siteHost = useRef(target.siteHost);
  siteHost.current = target.siteHost;
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const [currentConversationId, setCurrentConversationId] = useState<
    string | undefined
  >();

  // A save keeps the chat it was made for, so one still running when the
  // user switches chats never writes into the other. Saves run one at a
  // time, so a new chat is stored once.
  const chatRef = useRef<{ id?: string }>({});
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveNowRef = useRef<() => Promise<void>>(async () => {});
  const isRunning = status === "streaming" || status === "submitted";

  const openChat = useCallback((id?: string) => {
    chatRef.current = { id };
    setCurrentConversationId(id);
  }, []);

  useEffect(() => {
    const chat = chatRef.current;
    const save = async () => {
      // Only save if we have non-system messages
      const nonSystemMessages = messages.filter((msg) => msg.role !== "system");
      if (nonSystemMessages.length === 0) return;

      try {
        if (chat.id) {
          await conversationStorage.updateConversation(
            chat.id,
            toStorageFormat(messages),
            sessionId ?? undefined,
          );
        } else if (nonSystemMessages.length >= 2) {
          // Create new conversation only when we have at least user message + assistant response
          const conversationId = await conversationStorage.saveConversation(
            toStorageFormat(messages),
            sessionId ?? undefined,
            siteHost.current,
          );
          if (conversationId) {
            chat.id = conversationId;
            if (chatRef.current === chat) {
              setCurrentConversationId(conversationId);
            }
            log.debug("💾 New conversation created and saved:", conversationId);
          }
        }
      } catch (error) {
        console.error("❌ Failed to save conversation:", error);
      }
    };
    const saveNow = () => {
      saveQueueRef.current = saveQueueRef.current.then(save);
      return saveQueueRef.current;
    };
    saveNowRef.current = saveNow;

    const timeout = setTimeout(saveNow, isRunning ? RUNNING_SAVE_DELAY_MS : 0);
    return () => clearTimeout(timeout);
  }, [messages, isRunning, sessionId]);

  const handleConversationSelect = async (conversationId: string) => {
    try {
      const conversation =
        await conversationStorage.getConversation(conversationId);
      if (!conversation) {
        console.warn("⚠️ Conversation not found:", conversationId);
        return;
      }

      // Interrupt any ongoing operation
      if (interrupt) {
        await interrupt();
      }

      // Set the current conversation ID first
      openChat(conversationId);

      // Restore messages to UI state (convert from storage format)
      setMessages(fromStorageFormat(conversation.messages));

      // Release the outgoing session's tab binding — it's being switched
      // away from, so its bound tab (if any) shouldn't be reused by
      // whatever session comes next.
      if (sessionId) {
        releaseConversationTabBinding(sessionId);
      }

      // Rebind the agent's active session to the one this conversation
      // actually owns (or null, forcing a fresh session on next send).
      // Without this, the next message would silently continue whatever
      // session was previously active — i.e. this conversation's UI would
      // receive replies generated from a *different* conversation's agent
      // memory. `agentSessionId` is undefined for conversations saved
      // before this field existed; those fall back to a fresh session.
      bindSession(conversation.agentSessionId ?? null);

      log.debug(
        "✅ Conversation restored:",
        conversationId,
        conversation.title,
      );
    } catch (error) {
      console.error("❌ Failed to restore conversation:", error);
    }
  };

  const startFreshChat = useCallback(
    (draft?: ChatDraft) => {
      // Clear current conversation ID so next save creates new conversation
      openChat();

      // Release the outgoing session's tab binding (onNewChat below deletes
      // the session itself via useChat's reset()).
      if (sessionId) {
        releaseConversationTabBinding(sessionId);
      }

      // Call the passed onNewChat (resets messages and sets the input)
      onNewChat?.(draft);
    },
    [onNewChat, openChat, sessionId],
  );

  const hasConversation =
    messages.filter((msg) => msg.role !== "system").length > 0;

  // New chat: confirm if a response is still running, interrupt it, save
  // the conversation now (never racing the debounce), then start fresh,
  // with a draft when one was handed over. False when the user cancels.
  const newChat = useCallback(
    async (draft?: ChatDraft): Promise<boolean> => {
      if (isRunning) {
        if (!window.confirm(t("shell.newChatConfirm"))) return false;
        await interrupt();
      }
      await saveNowRef.current();
      startFreshChat(draft);
      return true;
    },
    [isRunning, interrupt, startFreshChat, t],
  );

  // A page's "Ask about this result" starts a new chat the same way.
  useEffect(
    () =>
      chatHandoff.subscribe(() => {
        const handoff = chatHandoff.take();
        if (!handoff) return;
        void newChat(handoff).then((started) => {
          if (started) navigationStore.closePage();
        });
      }),
    [newChat],
  );

  // Alt+Left: back one page when a tool page is open, else a new chat.
  useEffect(() => {
    if (page === null && !hasConversation) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        if (page !== null) navigationStore.back();
        else void newChat();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [page, hasConversation, newChat]);

  return (
    <div
      className={cn("relative flex shrink-0 flex-col", className)}
      data-testid="panel-header"
      {...props}
    >
      <div className="flex h-11 items-center gap-1.5 border-b border-border px-2">
        <Button
          ref={menuButtonRef}
          variant="ghost"
          size="icon-sm"
          aria-label={t("shell.menu")}
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
          onClick={() => navigationStore.openDrawer()}
        >
          <MenuIcon />
        </Button>
        <AptyMark className="size-7" />
        <h1 className="min-w-0 flex-1 truncate text-title font-semibold text-foreground">
          {t("shell.appName")}
        </h1>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("shell.newChat")}
          title={t("shell.newChat")}
          onClick={() => void newChat()}
        >
          <SquarePenIcon />
        </Button>
      </div>

      <InvestigationContextBar />
      <JobBar />

      {children}

      <MenuDrawer
        menuButtonRef={menuButtonRef}
        currentConversationId={currentConversationId}
        onNewChat={() => void newChat()}
        onSelectConversation={(id) => void handleConversationSelect(id)}
        onConversationDeleted={(id) => {
          if (id === currentConversationId) startFreshChat();
        }}
        onSendPrompt={(text) => void sendMessage(text)}
        onOpenSettings={() => void openOptions()}
        setupCount={setupCount}
      />
    </div>
  );
}
