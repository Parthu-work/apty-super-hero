/**
 * Apty Service Worker diagnostics
 *
 * STATUS: consumer side implemented; producer side requires Apty-side work.
 * A Chrome extension cannot inspect another extension's (or another
 * origin's) service-worker memory directly; there is no Chrome API for
 * that. This provider only supports mechanisms Apty explicitly exposes:
 *
 *   1. Cross-extension messaging (Option A, current priority): if Apty's
 *      Widget service worker implements `onMessageExternal` and allowlists
 *      this extension's ID, we send it
 *      `{type: "apty-debug-agent:get-service-worker-status"}` /
 *      `{type: "apty-debug-agent:get-service-worker-logs"}` and validate
 *      whatever comes back — never trust an external response blindly.
 *   2. An HTTP diagnostic endpoint (Option B, future): if/when Apty exposes
 *      one, `GET <endpoint>/status` and `GET <endpoint>/logs`.
 *
 * See `apty-widget-service-worker.reference.ts` in this directory for a
 * complete, ready-to-adapt reference implementation of the Option A
 * producer side (what needs to live inside the Apty Widget's service
 * worker) — that file is documentation/hand-off code, not part of this
 * extension's build.
 *
 * Configure at most one of `extensionId` / `diagnosticEndpoint` (see
 * config.ts / .env.example in apps/browser-extension). With neither
 * configured, this always reports `status: "not_configured"` — do not
 * treat that as a failure, it means the integration hasn't been set up.
 *
 * IMPORTANT — evidence scope: the Apty service worker is a single global
 * process shared across every tab, not scoped to whichever tab/session
 * asked for it. Every result here is tagged `scope: "shared-global"` so
 * the agent (and any session-isolation logic built on top of this) never
 * falsely attributes a service-worker log to one specific tab or
 * conversation — see docs/archive/PROJECT_PROGRESS.md's Known Limitations for the
 * broader multi-session work this feeds into.
 */

import { z } from "zod";
import { redactLogEntries } from "../runtime/redaction-mode.js";
import {
  CLIENT_RECORD_OFF_MESSAGE,
  type ClientRecordSetting,
  policyClientRecord,
} from "./client-record.js";
import {
  type ExternalMessageOutcome,
  sendExternalMessageDetailed,
} from "./external-messaging.js";
import { type AptyPeer, PEER_NAMES, peerFailureMessage } from "./peers.js";
import type {
  AptyLog,
  AptyLogRead,
  AptyObservedResource,
  AptyPeerFailure,
  AptyResourceBody,
  AptyResourceList,
  AptyServiceWorkerDiagnosticsProvider,
  AptyServiceWorkerStatus,
} from "./types.js";

// A cross-extension message wakes the target's service worker if it was
// suspended (Chrome does this automatically) — but a cold SW start is
// measurably slower than an already-running one responding instantly, and
// this codebase's own usage pattern (long waits between turns for a
// rate-limited LLM provider) means the Apty Client's SW is suspended more
// often than not by the time the next message reaches it. A single short
// timeout turned a cold-start-is-still-in-progress case into a false
// "did not respond" failure. First attempt gets a longer timeout to absorb
// a cold start; if it still times out, one retry follows (matching the v7
// spec's "timeout 5s (8s on the first call) with one retry").
const FIRST_ATTEMPT_TIMEOUT_MS = 8000;
const RETRY_TIMEOUT_MS = 5000;
/** Timeout for the separate HTTP-diagnostic-endpoint fallback path (not cross-extension messaging, so the cold-SW-wake reasoning above doesn't apply here). */
const REQUEST_TIMEOUT_MS = 3000;

/** Send a cross-extension message with one retry when nothing answered — see the comment above for why a single short timeout isn't enough for a cold service-worker wake. A handler that answered with nothing is not retried. */
async function sendWithRetryDetailed(
  extensionId: string,
  message: unknown,
): Promise<ExternalMessageOutcome> {
  const first = await sendExternalMessageDetailed(
    extensionId,
    message,
    FIRST_ATTEMPT_TIMEOUT_MS,
  );
  if (first.ok || first.failure === "no_response") return first;
  return sendExternalMessageDetailed(extensionId, message, RETRY_TIMEOUT_MS);
}

async function sendExternalMessageWithRetry(
  extensionId: string,
  message: unknown,
): Promise<unknown | undefined> {
  const outcome = await sendWithRetryDetailed(extensionId, message);
  return outcome.ok ? outcome.response : undefined;
}

// Bounded so a hostile/misbehaving Widget extension can't hand us an
// unbounded array and balloon memory/token usage — this is a defensive
// ceiling, not a target; see apty-widget-service-worker.reference.ts for
// the producer-side bound (MAX_ENTRIES = 1000) that should keep responses
// well under this anyway.
const MAX_LOGS_ACCEPTED = 2000;

const aptyLogSchema = z.object({
  level: z.enum(["debug", "log", "info", "warn", "error"]).catch("log"),
  message: z.string().max(10_000),
  timestamp: z.number().finite(),
});

const statusResponseSchema = z.object({
  running: z.boolean().optional(),
  lastActivity: z.number().finite().optional(),
});

const logsResponseSchema = z.object({
  logs: z.array(aptyLogSchema).max(MAX_LOGS_ACCEPTED).optional(),
});

// Same defensive-ceiling reasoning as MAX_LOGS_ACCEPTED. A longer list than
// is kept is still read: the reference appends and trims from the front
// (buffer.slice(-N)), so the newest calls are last and those are kept.
const MAX_RESOURCES_ACCEPTED = 5000;
export const MAX_RESOURCES_KEPT = 1000;

export const LIST_RESOURCES_MESSAGE =
  "apty-debug-agent:list-observed-resources";
const RESOURCE_BODY_MESSAGE = "apty-debug-agent:get-resource-body";
/**
 * Longest body answer accepted, in characters. Sized for the Client's largest
 * content file (`themes.json`, about 600,000); the reference service worker's
 * `MAX_BODY_CHARS` is the same number.
 * @internal
 */
export const MAX_BODY_CHARS_ACCEPTED = 1_000_000;

const observedResourceSchema = z.object({
  requestId: z.string().max(200),
  url: z.string().max(4000),
  method: z.string().max(20),
  status: z.number().finite().optional(),
  mimeType: z.string().max(200).optional(),
  failed: z.boolean().optional(),
  errorText: z.string().max(2000).optional(),
  timestamp: z.number().finite(),
  /** True when the Client keeps this exact call's body. A Client that does not send it is read as "unknown". */
  hasBody: z.boolean().optional(),
  requestBody: z.string().max(MAX_BODY_CHARS_ACCEPTED).optional(),
});

/** @internal */
export const resourcesResponseSchema = z.object({
  resources: z.array(observedResourceSchema).max(MAX_RESOURCES_ACCEPTED),
  /** How many times the Client failed to save its call history; a nonzero count means a restart may lose calls. */
  saveFailures: z.number().int().nonnegative().optional(),
});

const BODY_MISSING_REASONS = [
  "too-large",
  "evicted",
  "unreadable",
  "none",
] as const;

/** @internal */
export const resourceBodyResponseSchema = z.object({
  found: z.boolean(),
  body: z.string().max(MAX_BODY_CHARS_ACCEPTED).optional(),
  base64Encoded: z.boolean().optional(),
  /** Why there is no body when `found` is false. A value this Agent does not know reads as absent. */
  reason: z.enum(BODY_MISSING_REASONS).optional().catch(undefined),
});

const WIDGET_CHAT_MESSAGE = "apty-debug-agent:get-widget-chat";
const MAX_WIDGET_CHATS_ACCEPTED = 50;
const MAX_WIDGET_CHAT_TURNS_ACCEPTED = 200;
const MAX_WIDGET_CHAT_TEXT_ACCEPTED = 20_000;

const widgetChatSuggestionSchema = z.object({
  id: z.string().max(200),
  name: z.string().max(500),
  type: z.string().max(100),
});

/** @internal */
export const widgetChatResponseSchema = z.object({
  ok: z.literal(true),
  chats: z
    .array(
      z.object({
        chatId: z.string().max(200),
        name: z.string().max(500),
        turns: z
          .array(
            z.object({
              role: z.enum(["user", "assistant", "system"]),
              text: z.string().max(MAX_WIDGET_CHAT_TEXT_ACCEPTED),
              suggestions: z
                .array(widgetChatSuggestionSchema)
                .max(50)
                .optional(),
            }),
          )
          .max(MAX_WIDGET_CHAT_TURNS_ACCEPTED),
      }),
    )
    .max(MAX_WIDGET_CHATS_ACCEPTED),
});

/**
 * The Widget's Ask Dapty conversations as the Client reports them, oldest
 * chat first, or why they could not be read.
 * @internal Used by the Ask Dapty check.
 */
export type AptyWidgetChatRead =
  | z.infer<typeof widgetChatResponseSchema>
  | {
      ok: false;
      failure: AptyPeerFailure | "not_configured";
      message: string;
    };

/** Result of validating an untrusted external response. */
type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

function validate<T>(schema: z.ZodType<T>, data: unknown): ValidationResult<T> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      reason: parsed.error.issues[0]?.message ?? "invalid shape",
    };
  }
  return { ok: true, value: parsed.data };
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
): Promise<Response | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export interface ServiceWorkerDiagnosticsConfig {
  extensionId?: string;
  diagnosticEndpoint?: string;
  /** Which Apty extension `extensionId` is; names it in errors. Default "client". */
  peer?: AptyPeer;
  /** The policy's `aptyClientRecord` by default. */
  clientRecord?: () => Promise<ClientRecordSetting>;
}

export class ConfiguredServiceWorkerDiagnosticsProvider
  implements AptyServiceWorkerDiagnosticsProvider
{
  constructor(private readonly config: ServiceWorkerDiagnosticsConfig) {}

  private get peer(): AptyPeer {
    return this.config.peer ?? "client";
  }

  /** Every Client request passes here first, so none is sent by default (SE flow WP3). */
  private async recordOff(): Promise<boolean> {
    if (this.peer !== "client") return false;
    const setting = this.config.clientRecord ?? policyClientRecord;
    return (await setting().catch(() => "off")) === "off";
  }

  async getStatus(): Promise<AptyServiceWorkerStatus> {
    if (await this.recordOff()) {
      return {
        status: "unavailable",
        peerFailure: "record_off",
        error: CLIENT_RECORD_OFF_MESSAGE,
      };
    }
    if (this.config.extensionId) {
      const outcome = await sendWithRetryDetailed(this.config.extensionId, {
        type: "apty-debug-agent:get-service-worker-status",
      });
      if (!outcome.ok) {
        return {
          status: "unavailable",
          peerFailure: outcome.failure,
          error: outcome.detail
            ? `${peerFailureMessage(this.peer, outcome.failure)} (Chrome: ${outcome.detail})`
            : peerFailureMessage(this.peer, outcome.failure),
        };
      }

      const result = validate(statusResponseSchema, outcome.response);
      if (!result.ok) {
        return {
          status: "error",
          peerFailure: "malformed_response",
          error: `The ${PEER_NAMES[this.peer].full} answered with an unexpected shape (${result.reason}). Its bridge module is likely out of date.`,
        };
      }
      return {
        status: "ok",
        running: result.value.running,
        lastActivity: result.value.lastActivity,
      };
    }

    if (this.config.diagnosticEndpoint) {
      const response = await fetchWithTimeout(
        `${this.config.diagnosticEndpoint}/status`,
        REQUEST_TIMEOUT_MS,
      );
      if (!response?.ok) return { status: "unavailable" };

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        return {
          status: "error",
          error: "diagnostic endpoint returned invalid JSON",
        };
      }

      const result = validate(statusResponseSchema, body);
      if (!result.ok) {
        return {
          status: "error",
          error: `malformed status response: ${result.reason}`,
        };
      }
      return {
        status: "ok",
        running: result.value.running,
        lastActivity: result.value.lastActivity,
      };
    }

    return { status: "not_configured" };
  }

  async getLogs(): Promise<AptyLog[]> {
    if (await this.recordOff()) return [];
    if (this.config.extensionId) {
      const raw = await sendExternalMessageWithRetry(this.config.extensionId, {
        type: "apty-debug-agent:get-service-worker-logs",
      });
      if (raw === undefined) return [];

      const result = validate(logsResponseSchema, raw);
      if (!result.ok) return [];
      return redactLogEntries(result.value.logs ?? []);
    }

    if (this.config.diagnosticEndpoint) {
      const response = await fetchWithTimeout(
        `${this.config.diagnosticEndpoint}/logs`,
        REQUEST_TIMEOUT_MS,
      );
      if (!response?.ok) return [];

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        return [];
      }

      const result = validate(logsResponseSchema, body);
      if (!result.ok) return [];
      return redactLogEntries(result.value.logs ?? []);
    }

    return [];
  }

  /** The peer's logs, or why they could not be read; `getLogs` answers [] for both. */
  async readLogs(): Promise<AptyLogRead> {
    if (await this.recordOff()) {
      return {
        ok: false,
        logs: [],
        failure: "record_off",
        error: CLIENT_RECORD_OFF_MESSAGE,
      };
    }
    if (!this.config.extensionId) {
      return {
        ok: false,
        logs: [],
        failure: "not_configured",
        error: "No Apty Client extension ID is saved.",
      };
    }
    const outcome = await sendWithRetryDetailed(this.config.extensionId, {
      type: "apty-debug-agent:get-service-worker-logs",
    });
    if (!outcome.ok) {
      return {
        ok: false,
        logs: [],
        failure: outcome.failure,
        error: peerFailureMessage(this.peer, outcome.failure),
      };
    }
    const result = validate(logsResponseSchema, outcome.response);
    if (!result.ok) {
      return {
        ok: false,
        logs: [],
        failure: "malformed_response",
        error: `The ${PEER_NAMES[this.peer].full} answered the logs request with an unexpected shape (${result.reason}).`,
      };
    }
    return { ok: true, logs: redactLogEntries(result.value.logs ?? []) };
  }

  /** `includeRequestBodies` keeps each call's `requestBody`, the end user's own chat text; without it the list carries none. */
  async listResources(
    options: { includeRequestBodies?: boolean } = {},
  ): Promise<AptyResourceList> {
    if (await this.recordOff()) {
      return {
        ok: false,
        resources: [],
        failure: "record_off",
        error: CLIENT_RECORD_OFF_MESSAGE,
      };
    }
    if (!this.config.extensionId) {
      return {
        ok: false,
        resources: [],
        failure: "not_configured",
        error:
          "No Apty Client extension ID is configured for resource inspection.",
      };
    }

    const outcome = await sendWithRetryDetailed(this.config.extensionId, {
      type: LIST_RESOURCES_MESSAGE,
    });
    if (!outcome.ok) {
      return {
        ok: false,
        resources: [],
        failure: outcome.failure,
        error:
          "The Apty Client extension did not respond. It may not be installed, may not allowlist this extension (externally_connectable), or may not implement the resource-inspection message contract yet.",
      };
    }

    const result = validate(resourcesResponseSchema, outcome.response);
    if (!result.ok) {
      return {
        ok: false,
        resources: [],
        failure: "malformed_response",
        error: `malformed resources response: ${result.reason}`,
      };
    }
    const kept = result.value.resources.slice(-MAX_RESOURCES_KEPT);
    return {
      ok: true,
      resources: options.includeRequestBodies
        ? kept
        : kept.map(({ requestBody: _, ...resource }) => resource),
      ...(result.value.saveFailures
        ? { saveFailures: result.value.saveFailures }
        : {}),
    };
  }

  /**
   * The Widget's Ask Dapty conversations, from the Widget's own state.
   * @internal Used by the Ask Dapty check.
   */
  async readWidgetChat(): Promise<AptyWidgetChatRead> {
    if (await this.recordOff()) {
      return {
        ok: false,
        failure: "record_off",
        message: CLIENT_RECORD_OFF_MESSAGE,
      };
    }
    if (!this.config.extensionId) {
      return {
        ok: false,
        failure: "not_configured",
        message: "No Apty Client extension ID is saved.",
      };
    }
    const outcome = await sendWithRetryDetailed(this.config.extensionId, {
      type: WIDGET_CHAT_MESSAGE,
    });
    if (!outcome.ok) {
      return {
        ok: false,
        failure: outcome.failure,
        message: peerFailureMessage(this.peer, outcome.failure),
      };
    }
    const result = validate(widgetChatResponseSchema, outcome.response);
    if (!result.ok) {
      return {
        ok: false,
        failure: "malformed_response",
        message: `The ${PEER_NAMES[this.peer].full} answered the widget chat request with an unexpected shape (${result.reason}).`,
      };
    }
    return result.value;
  }

  async getResourceBody(requestId: string): Promise<AptyResourceBody> {
    if (!this.config.extensionId || (await this.recordOff())) {
      return { found: false };
    }

    const raw = await sendExternalMessageWithRetry(this.config.extensionId, {
      type: RESOURCE_BODY_MESSAGE,
      requestId,
    });
    if (raw === undefined) return { found: false };

    const result = validate(resourceBodyResponseSchema, raw);
    if (!result.ok) return { found: false };

    // Returned as received: readResourceBody, its only caller, redacts it
    // once it is decoded, and only when it is short enough to redact whole.
    return {
      found: result.value.found,
      body: result.value.body,
      base64Encoded: result.value.base64Encoded,
      ...(result.value.reason ? { reason: result.value.reason } : {}),
    };
  }
}

export class NotConfiguredServiceWorkerDiagnosticsProvider
  implements AptyServiceWorkerDiagnosticsProvider
{
  async getStatus(): Promise<AptyServiceWorkerStatus> {
    return { status: "not_configured" };
  }
  async getLogs(): Promise<AptyLog[]> {
    return [];
  }
  async listResources(): Promise<AptyResourceList> {
    return {
      ok: false,
      resources: [],
      failure: "not_configured",
      error: "No Apty Client extension ID is configured.",
    };
  }
  async getResourceBody(): Promise<AptyResourceBody> {
    return { found: false };
  }
  /** @internal Used by the Ask Dapty check. */
  async readWidgetChat(): Promise<AptyWidgetChatRead> {
    return {
      ok: false,
      failure: "not_configured",
      message: "No Apty Client extension ID is configured.",
    };
  }
}
