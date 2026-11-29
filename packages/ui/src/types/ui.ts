import type { ChecklistRow, ContextType, TurnDecision } from "@apty/agent-core";
import type { ReactNode } from "react";
import type { ChatErrorInfo } from "../lib/chat-error";

// ============ Chat Status ============

export type ChatStatus =
  | "idle"
  | "submitted"
  | "streaming"
  | "executing_tools"
  | "error";

// ============ UI Message Types ============

export type UIRole = "user" | "assistant" | "tool" | "system";

export interface UITextPart {
  type: "text";
  text: string;
}

export interface UISourceUrlPart {
  type: "source-url";
  url: string;
}

export interface UIReasoningPart {
  type: "reasoning";
  text: string;
}

export interface UIFilePart {
  type: "file";
  mediaType: string;
  filename?: string;
  url: string;
}

export type UIToolState = "pending" | "executing" | "completed" | "error";

export interface UIToolPart {
  type: "tool";
  toolName: string;
  toolCallId: string;
  input: unknown;
  output?: unknown;
  state: UIToolState;
  errorText?: string;
  duration?: number;
  /** Base64 data URL of the screenshot (inline) */
  screenshot?: string;
  /** UID referencing a screenshot in ScreenshotStorage (IndexedDB) */
  screenshotUid?: string;
  /** SE flow WP7: the live checklist's rows streamed while the call runs. */
  progress?: ChecklistRow[];
}

export interface UIContextPart {
  type: "context";
  contextType: string;
  label: string;
  value: string;
  metadata?: Record<string, unknown>;
}

export type UIPart =
  | UITextPart
  | UISourceUrlPart
  | UIReasoningPart
  | UIFilePart
  | UIToolPart
  | UIContextPart;

export interface UIMessageMetadata {
  needBuyToken?: boolean;
  currentCredits?: number;
  requiredCredits?: number;
  errorCode?: string;
  /** Set when the turn failed: the message item shows it as an error notice. */
  error?: ChatErrorInfo;
  /** What decided the turn (KB-RAG K25, A2): ids, numbers and codes only. */
  decision?: TurnDecision;
}

export interface UIMessage {
  id: string;
  role: UIRole;
  parts: UIPart[];
  timestamp?: number;
  metadata?: UIMessageMetadata;
}

// ============ Context Item Types ============

/**
 * UI-specific context item types extending core ContextType
 * Adds "clipboard" for UI-specific clipboard context support
 */
export type ContextItemType = ContextType | "clipboard";

export interface ContextItem {
  id: string;
  type: ContextItemType;
  label: string;
  value: string;
  icon?: ReactNode;
  metadata?: Record<string, unknown>;
}
