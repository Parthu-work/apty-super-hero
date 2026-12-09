/**
 * The model's way to Apty's published content when the Apty Client does not
 * report its calls: the same read-only GETs the player makes, fetched by the
 * Agent (`../apty/replay/`). The check packs call the same functions without
 * the model.
 *
 * SECURITY: no tool takes a file URL. The host is the page's Apty content
 * URL or a `contentOrigin` the SE named, and either passes the one gate
 * (`checkContentHost`): an `https://*.apty.io` (4.x) or `https://*.apty.ai`
 * (5.x) host, or one the organization policy names. A file must be in the
 * player's catalogue; IDs must be plain path segments. Bodies pass the body deny list and redaction before the model
 * sees a summary, and live in memory for the case only.
 */
import {
  type AptyContentContext,
  type AptyFileResult,
  tool,
} from "@apty/agent-core";
import { z } from "zod";
import { noteSeen, saidIn } from "../apty/case-run/said-ids.js";
import { recordEvidence } from "../apty/evidence-store.js";
import { MAX_INLINE_BODY_CHARS } from "../apty/extension-network-inspector.js";
import { recordToolCall } from "../apty/index.js";
import { summarizeJsonBody } from "../apty/json-body-summary.js";
import { asRelease } from "../apty/probes/player-release.js";
import {
  caseReplay,
  pinContext,
  pinnedContext,
  pinPlayerRelease,
} from "../apty/replay/case-replay.js";
import type { ToolRunContext } from "./tab-utils";

const ID = z
  .string()
  .regex(/^[\w-]{1,128}$/)
  .describe("An Apty ID as the SE gave it (letters, digits, - and _).");

const runOf = (context: unknown) => (context as ToolRunContext)?.context;

/** What a context says about itself; the host only as an origin. */
function describe(context: AptyContentContext) {
  return {
    version: context.version,
    tenantId: context.tenantId,
    applicationId: context.applicationId,
    environmentId: context.environmentId,
    mode: context.mode,
    idsFrom: context.idsFrom,
    contentHost: new URL(context.contentURL).origin,
    ...(context.playerRelease ? { playerRelease: context.playerRelease } : {}),
  };
}

/** The case's pinned context, or the one the page shows. */
async function contextFor(context: unknown) {
  const run = runOf(context);
  const pinned = pinnedContext(run?.conversationId);
  const replay = caseReplay(run?.conversationId, run?.tabId ?? undefined);
  if (pinned) return { ok: true as const, context: pinned, replay };
  const resolved = await replay.source.resolveContext();
  if (resolved.ok)
    noteSeen(run?.conversationId, ...contextIds(resolved.context));
  return resolved.ok
    ? { ok: true as const, context: resolved.context, replay }
    : { ...resolved, replay };
}

const CONTEXT_IDS = ["tenantId", "applicationId", "environmentId"] as const;

const contextIds = (context: AptyContentContext) =>
  CONTEXT_IDS.map((field) => context[field]);

/**
 * The IDs a call passes that the SE never typed in this conversation and
 * that are not the case's pinned ones: a model that makes one up would pin
 * it, and every check would read another folder.
 */
function idsNotGiven(
  conversationId: string | undefined,
  input: Partial<Record<(typeof CONTEXT_IDS)[number], string>>,
  pinned: AptyContentContext | undefined,
): string[] {
  const said = saidIn(conversationId);
  if (!said) return [];
  return CONTEXT_IDS.filter((field) => {
    const id = input[field];
    return id !== undefined && !said.has(id) && pinned?.[field] !== id;
  });
}

/** @internal */
export const resolveAptyContextTool = tool({
  name: "resolve_apty_context",
  description:
    "Find the Apty tenant, application, environment, version and mode for this case: from the IDs the SE gave (pass them), or else from the page's Apty config and its URL. " +
    "IDs given here are pinned for the case: the checks then read the published files for them. Read-only; makes at most one request (app-urls.json). " +
    "When a check asks for the Apty player's version and the SE gives it (5.x Extension mode: the Apty Client's version on chrome://extensions), pass it as playerVersion, alone or with the IDs: it is kept for the case. " +
    "On failure returns a named reason: ids_missing, id_not_given, no_apty, host_missing, host_not_allowed, no_environment_match, or a fetch failure.",
  parameters: z.object({
    tenantId: ID.optional(),
    applicationId: ID.optional(),
    environmentId: ID.optional(),
    version: z.enum(["4.x", "5.x"]).optional(),
    playerVersion: z
      .string()
      .max(40)
      .optional()
      .describe(
        "The 5.x player's release the SE gives, such as 5.2.4: only when the SE says it.",
      ),
    contentOrigin: z
      .string()
      .optional()
      .describe(
        "The content host the SE gave when the page shows no Apty config (host_missing): an https://*.apty.io (4.x) or https://*.apty.ai (5.x) host, or one the policy names. A pasted content-file URL also works.",
      ),
  }),
  execute: async (input, context) => {
    const run = runOf(context);
    recordToolCall(run?.conversationId, "resolve_apty_context");
    const release = asRelease(input.playerVersion);
    if (input.playerVersion !== undefined && !release) {
      return {
        ok: false,
        failure: "ids_missing",
        detail: "A player version is three numbers, such as 5.2.4.",
      };
    }
    const given = Boolean(
      input.tenantId || input.applicationId || input.environmentId,
    );
    if (release) pinPlayerRelease(run?.conversationId, release);
    const pinned = pinnedContext(run?.conversationId);
    if (release && !given && pinned) {
      return { ok: true, pinned: true, ...describe(pinned) };
    }
    const unsaid = idsNotGiven(run?.conversationId, input, pinned);
    if (unsaid.length > 0) {
      return {
        ok: false,
        failure: "id_not_given",
        detail: `${unsaid.join(", ")}: the SE did not give ${unsaid.length === 1 ? "this ID" : "these IDs"} in this conversation and ${unsaid.length === 1 ? "it is" : "they are"} not the case's. Ask the SE for ${unsaid.length === 1 ? "it" : "them"}; never pass an ID that was not given.`,
      };
    }
    const replay = caseReplay(run?.conversationId, run?.tabId ?? undefined);
    const resolved = await replay.source.resolveContext({
      ...(input.tenantId ? { tenantId: input.tenantId } : {}),
      ...(input.applicationId ? { applicationId: input.applicationId } : {}),
      ...(input.environmentId ? { environmentId: input.environmentId } : {}),
      ...(input.version ? { version: input.version } : {}),
      ...(input.contentOrigin ? { contentURL: input.contentOrigin } : {}),
      ...(release ? { playerRelease: release } : {}),
    });
    if (!resolved.ok) return resolved;
    noteSeen(run?.conversationId, ...contextIds(resolved.context));
    if (given) {
      pinContext(run?.conversationId, resolved.context, {
        idsGiven: Boolean(
          input.tenantId && input.applicationId && input.environmentId,
        ),
      });
    }
    return { ok: true, pinned: given, ...describe(resolved.context) };
  },
});

/** @internal */
export const listAptyFilesTool = tool({
  name: "list_apty_files",
  description:
    "List the content files the Apty player requests for this case's tenant, application and environment, with each one's scope and purpose, and for 5.x whether content-config.json lists a publish time for it. " +
    "Read-only; makes at most one request (content-config.json).",
  parameters: z.object({}),
  execute: async (_input, context) => {
    recordToolCall(runOf(context)?.conversationId, "list_apty_files");
    const found = await contextFor(context);
    if (!found.ok)
      return { ok: false, failure: found.failure, detail: found.detail };
    const { context: ctx, replay } = found;
    const files = replay.source.listFiles(ctx.version);
    let listed: (scope: string, name: string) => boolean | undefined = () =>
      undefined;
    if (ctx.version === "5.x") {
      const config = await replay.source.fetchFile(ctx, "content-config.json");
      if (config.ok) {
        const json = config.json as Record<string, unknown>;
        const app = (json[`app-${ctx.applicationId}`] ?? {}) as Record<
          string,
          unknown
        >;
        const env = (app[`env-${ctx.environmentId}`] ?? {}) as Record<
          string,
          unknown
        >;
        listed = (scope, name) =>
          scope === "tenant"
            ? name in json
            : scope === "application"
              ? name in app
              : scope === "environment"
                ? name in env
                : undefined;
      }
    }
    return {
      ok: true,
      ...describe(ctx),
      files: files.map((f) => ({
        name: f.name,
        scope: f.scope,
        purpose: f.purpose,
        ...(f.needs ? { needs: f.needs } : {}),
        ...(listed(f.scope, f.name) !== undefined
          ? { inContentConfig: listed(f.scope, f.name) }
          : {}),
      })),
      note: "inContentConfig says whether content-config.json lists a publish time; fetch_apty_file is the proof a file is published now.",
    };
  },
});

function failureOut(result: AptyFileResult & { ok: false }) {
  return {
    ok: false,
    file: result.file,
    failure: result.failure,
    ...(result.httpStatus !== undefined
      ? { httpStatus: result.httpStatus }
      : {}),
    detail: result.detail,
  };
}

/** @internal */
export const fetchAptyFileTool = tool({
  name: "fetch_apty_file",
  description:
    "Fetch one of Apty's published content files for this case (the same GET the player makes, by the Agent, no credentials), e.g. 'tooltip.json', 'segment.json', 'workflow-<id>.json'. " +
    "Returns 'published now', not proof of what the Apty Client loaded. Read response.json (root type, item count, keys) first, then page with get_evidence_json(evidenceId, path). " +
    "Named failures: not_published, http_<code>, network, timeout, schema_mismatch, host_not_allowed, ids_missing, body_denied (do not try another way), too_large (one file over 5 MB), case_too_large (the case read 25 MB), aborted (the case was closed), unparsable, unknown_file. Never fabricated.",
  parameters: z.object({
    file: z
      .string()
      .min(1)
      .max(200)
      .describe("A file name from list_apty_files, or workflow-<id>.json."),
    workflowId: ID.optional(),
    userId: ID.optional(),
    chatId: ID.optional(),
    fresh: z
      .boolean()
      .default(false)
      .describe(
        "Ask the host again instead of the copy fetched earlier in this case.",
      ),
  }),
  execute: (input, context) => fetchAptyFileFor(input, context),
});

/**
 * `fetch_apty_file`'s answer; also what `inspect_extension_network` answers
 * when the Apty Client is not used (SE flow WP3).
 */
export async function fetchAptyFileFor(
  {
    file,
    workflowId,
    userId,
    chatId,
    fresh = false,
  }: {
    file: string;
    workflowId?: string;
    userId?: string;
    chatId?: string;
    fresh?: boolean;
  },
  context: unknown,
) {
  const run = runOf(context);
  recordToolCall(run?.conversationId, "fetch_apty_file", { file });
  const found = await contextFor(context);
  if (!found.ok)
    return { ok: false, file, failure: found.failure, detail: found.detail };
  const result = await found.replay.source.fetchFile(
    found.context,
    file,
    {
      ...(workflowId ? { workflowId } : {}),
      ...(userId ? { userId } : {}),
      ...(chatId ? { chatId } : {}),
    },
    { fresh },
  );
  if (!result.ok) return failureOut(result);
  if (/\.(js|css)$/.test(result.path)) {
    // A customer's script or style sheet: the checks read it on the device;
    // its text is never shown or sent to a model (AUDIT-CORRECTIONS A8).
    return {
      ok: true,
      file,
      source: "published file, fetched by the Agent",
      httpStatus: result.httpStatus,
      fetchedAt: new Date(result.fetchedAt).toISOString(),
      fromCache: result.fromCache,
      ...describe(found.context),
      response: {
        characters: result.text.length,
        empty: result.text.trim() === "",
        note: "A customer script or style sheet: its text is not shown or sent; the checks read it on the device.",
      },
    };
  }
  const evidence = recordEvidence({
    conversationId: run?.conversationId,
    source: "network",
    type: "network-response",
    timestamp: result.fetchedAt,
    tabId: null,
    scope: "shared",
    requestId: `replay:${result.path}`,
    url: `${found.context.contentURL}/${result.path}`,
    data: {
      replay: true,
      resourceName: file,
      status: result.httpStatus,
      mimeType: "application/json",
      isBinary: false,
      body: result.text,
    },
  });
  const summarized = summarizeJsonBody(result.text, MAX_INLINE_BODY_CHARS);
  return {
    ok: true,
    file,
    source: "published file, fetched by the Agent",
    httpStatus: result.httpStatus,
    fetchedAt: new Date(result.fetchedAt).toISOString(),
    fromCache: result.fromCache,
    ...describe(found.context),
    response: {
      evidenceId: evidence.evidenceId,
      json: summarized?.summary,
      bodyPreview:
        summarized?.preview ?? result.text.slice(0, MAX_INLINE_BODY_CHARS),
      ...(result.withheld
        ? {
            withheld: {
              ...result.withheld,
              note: 'The file is too large to redact whole: over-long values and each item\'s rich text ("…HTML") read "[withheld: N characters]". Their text was not read; do not say what it holds.',
            },
          }
        : {}),
    },
  };
}

export const aptyContentTools = [
  resolveAptyContextTool,
  listAptyFilesTool,
  fetchAptyFileTool,
];
