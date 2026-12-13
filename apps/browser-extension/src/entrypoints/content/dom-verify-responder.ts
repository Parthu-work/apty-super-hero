/**
 * The frame half of DOM Config v2's verify sweep and drift check
 * (`dom-verify` in browser-runtime): `dom-config-verify-capture` records the
 * selection 5.x would store for each element under each config, and
 * `dom-config-verify-replay` plays stored selections back. Both report the
 * document's navigation facts, which prove each visit was a fresh document.
 */
import {
  type CapturedElementSelections,
  captureSelections,
  collectElementRecords,
  compileDomConfig,
  type DomConfigSchema,
  domConfigSchema,
  readNavigationFacts,
  replaySelections,
  ruleCanAffect,
  toDomConfigSchema,
} from "@apty/dom-snapshot";

type SendResponse = (response: unknown) => void;

/** @internal */
export const DOM_VERIFY_CAPTURE = "dom-config-verify-capture";
/** @internal */
export const DOM_VERIFY_REPLAY = "dom-config-verify-replay";

const SCHEMA_KEYS = Object.keys(domConfigSchema()) as Array<
  keyof DomConfigSchema
>;

interface VerifyRequest {
  salt: string;
  frameKey: string;
  ignoredRoots: string[];
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function verifyRequest(message: Record<string, unknown>): VerifyRequest {
  if (
    typeof message.salt !== "string" ||
    typeof message.frameKey !== "string"
  ) {
    throw new Error("A verify request needs a salt and a frame key.");
  }
  return {
    salt: message.salt,
    frameKey: message.frameKey,
    ignoredRoots: strings(message.ignoredRoots),
  };
}

/**
 * What `config` adds to `baseline`: the fields it changes, defaults
 * elsewhere. A merged field reads as wholly changed, which only makes
 * `ruleCanAffect` say yes more often: a skipped capture would be wrong,
 * an extra one only costs time.
 * @internal
 */
export function addedOverrides(
  config: DomConfigSchema,
  baseline: DomConfigSchema,
): DomConfigSchema {
  const changed: Partial<Record<keyof DomConfigSchema, unknown>> = {};
  for (const key of SCHEMA_KEYS) {
    if (JSON.stringify(config[key]) !== JSON.stringify(baseline[key])) {
      changed[key] = config[key];
    }
  }
  if (changed.partialSelectorsConditions !== undefined) {
    changed.partialSelectorsFunction = config.partialSelectorsFunction;
  }
  return domConfigSchema(changed as Partial<DomConfigSchema>);
}

/** @internal */
export function verifyCapture(doc: Document, message: Record<string, unknown>) {
  const { salt, frameKey, ignoredRoots } = verifyRequest(message);
  const schemas = Object.entries(
    (message.configs ?? {}) as Record<string, unknown>,
  ).flatMap(([id, value]): Array<[string, DomConfigSchema]> => {
    const schema = toDomConfigSchema(value);
    return schema ? [[id, schema]] : [];
  });
  const baseline = schemas[0]?.[1];
  const overrides = new Map(
    schemas
      .slice(1)
      .map(([id, schema]) => [id, addedOverrides(schema, baseline!)]),
  );
  const maxElements =
    typeof message.maxElements === "number" && message.maxElements > 0
      ? message.maxElements
      : undefined;
  const evidence = collectElementRecords(doc, {
    salt,
    frameKey,
    ignoredRoots,
    maxElements,
  });
  const result = captureSelections(
    doc,
    schemas.map(([id, schema]) => ({
      id,
      config: compileDomConfig(schema).desConfig,
    })),
    evidence.records,
    {
      salt,
      frameKey,
      ignoredRoots,
      maxElements,
      affects: (configId, _record, element) => {
        const candidate = overrides.get(configId);
        return !candidate || ruleCanAffect(candidate, element, { baseline });
      },
    },
  );
  return {
    selections: result.selections,
    partial: result.partial || evidence.partial,
    computations: result.computations,
    closedShadowSuspects: evidence.closedShadowSuspects,
    navigationFacts: readNavigationFacts(),
  };
}

/** @internal */
export function verifyReplay(doc: Document, message: Record<string, unknown>) {
  const { salt, frameKey, ignoredRoots } = verifyRequest(message);
  const stored = Array.isArray(message.stored)
    ? (message.stored as CapturedElementSelections[])
    : [];
  const result = replaySelections(doc, stored, {
    salt,
    frameKey,
    ignoredRoots,
  });
  return { ...result, navigationFacts: readNavigationFacts() };
}

function respond(
  sendResponse: SendResponse,
  fallbackError: string,
  work: () => unknown,
): true {
  Promise.resolve()
    .then(work)
    .then(
      (data) => sendResponse({ success: true, data }),
      (error: unknown) =>
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : fallbackError,
        }),
    );
  return true;
}

/** Answers the two verify requests; any other message is not this responder's (false). */
export function handleDomVerifyMessage(
  message: { request?: unknown } & Record<string, unknown>,
  sendResponse: SendResponse,
): boolean {
  switch (message?.request) {
    case DOM_VERIFY_CAPTURE:
      return respond(sendResponse, "Failed to capture selections", () =>
        verifyCapture(document, message),
      );
    case DOM_VERIFY_REPLAY:
      return respond(sendResponse, "Failed to replay selections", () =>
        verifyReplay(document, message),
      );
    default:
      return false;
  }
}
