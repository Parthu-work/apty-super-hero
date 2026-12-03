/**
 * Ask Dapty (SE flow WP11): what the ai-service widget chat answered for
 * the SE's question, and how the case run reads it. Pure types; the
 * client lives in `@apty/browser-runtime`.
 */

/**
 * One SSE frame of `.../widget/chat/stream`, mirrored from apty-dap:
 * libs/shared/contracts/src/ai/ai-chat-widget/ai-chat-widget.schema.ts:38-45@dc502c81.
 */
export type AskDaptyFrame =
  | { type: "token"; content: string }
  | { type: "tool_start"; name: string }
  | { type: "tool_end"; name: string }
  | { type: "done"; reply: string; suggestions: number }
  | { type: "title"; title: string }
  | { type: "error"; message: string };

export type AskDaptyErrorReason =
  | "timeout"
  | "http"
  | "error_event"
  | "error_reply"
  | "no_done"
  | "network"
  | "too_large";

/** What one Ask Dapty call came back with, before it is classified. */
export interface AskDaptyReply {
  route: "stream" | "one_shot";
  /** `done.reply` (or the one-shot `reply`): authoritative over the tokens. */
  reply?: string;
  suggestions: number;
  /** Names of `tool_start` events, in order; empty for the one-shot route. */
  tools: string[];
  error?: {
    reason: Exclude<AskDaptyErrorReason, "error_reply">;
    status?: number;
  };
}

export type AskDaptyClass =
  | "kb_answer"
  | "gave_up"
  | "error"
  | "web_or_unknown";

export type AskDaptyOutcome =
  | {
      kind: "not_set_up";
      /** `off`: the organization's policy turns Ask Dapty off (D-KB-DEFAULT). */
      reason: "no_policy" | "no_application_for_version" | "off";
    }
  | {
      kind: AskDaptyClass;
      route: AskDaptyReply["route"];
      /** The reply text for the guidance panel: only for `kb_answer` and `web_or_unknown`. */
      reply?: string;
      reason?: AskDaptyErrorReason;
      status?: number;
    };
