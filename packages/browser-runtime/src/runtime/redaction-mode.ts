/**
 * The one place diagnostic data is redacted with the effective mode: the
 * user's choice (Settings → Data handling → Redaction), raised to the
 * organization policy's floor (KB-RAG K22). The pack floor (D-SEC3) went
 * with the local KB packs (owner U-3).
 *
 * Every caller in the side panel and the service worker goes through
 * `redactText` / `redactLogEntries` instead of calling `@apty/debug-contract`
 * directly; `redaction-mode.test.ts` fails if one does not. The mode is read
 * once (`loadEffectiveSettings`), kept in memory, and updated on every
 * change to the settings or the policy, so redaction stays
 * synchronous. Until the first
 * read completes it is "strict", the most protective mode.
 */
import type { RedactionModeSetting } from "@apty/agent-core";
import {
  MAX_REDACT_INPUT_LENGTH,
  type RedactionMode,
  redactJsonAware,
  redactLogs,
  redactSensitiveText,
  unboundedPatternMatches,
} from "@apty/debug-contract";
import {
  loadEffectiveSettings,
  watchEffectiveSettings,
} from "./effective-settings.js";

const DEFAULT_MODE: RedactionMode = "strict";

let cached: RedactionMode | null = null;
let loading: Promise<RedactionMode> | null = null;
let listening = false;

/** @internal */
export function parseRedactionMode(value: unknown): RedactionMode {
  return value === "standard" || value === "off" ? value : DEFAULT_MODE;
}

function listenForChanges(): void {
  if (listening || typeof chrome === "undefined") return;
  if (!chrome.storage?.onChanged) return;
  listening = true;
  watchEffectiveSettings((effective) => {
    cached = parseRedactionMode(effective.settings.redactionMode);
  });
}

/**
 * The current mode, read on first use and cached after: the effective
 * mode (KB-RAG K22, S5), never weaker than the policy's floor.
 */
export function getRedactionMode(): Promise<RedactionMode> {
  listenForChanges();
  if (cached !== null) return Promise.resolve(cached);
  loading ??= (async () => {
    try {
      const { settings } = await loadEffectiveSettings();
      // A change event that arrived while reading is newer than the read.
      cached ??= parseRedactionMode(settings.redactionMode);
    } catch {
      cached ??= DEFAULT_MODE;
    }
    loading = null;
    return cached;
  })();
  return loading;
}

/** The cached mode, or "strict" while the first read is still pending (which this call starts). */
export function currentRedactionMode(): RedactionMode {
  if (cached === null) void getRedactionMode();
  return cached ?? DEFAULT_MODE;
}

/** Free text (console output, a body, a URL) redacted in the current mode. */
export function redactText(text: string): string {
  return redactSensitiveText(text, currentRedactionMode());
}

function mapStrings(value: unknown, fn: (s: string) => string): unknown {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]),
    );
  }
  return value;
}

/**
 * A JSON object or array redacted by key and then string by string, so the
 * result is still valid JSON: the free-text passes can swallow a brace after a
 * key like "session". Anything else is redacted as text.
 */
export function redactJsonTextInMode(
  text: string,
  mode: RedactionMode,
): string {
  const trimmed = text.trim();
  const looksLikeJson =
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"));
  if (!looksLikeJson) return redactSensitiveText(text, mode);
  try {
    JSON.parse(trimmed);
  } catch {
    return redactSensitiveText(text, mode);
  }
  const keyed: unknown = JSON.parse(redactJsonAware(trimmed, mode));
  return JSON.stringify(
    mapStrings(keyed, (leaf) => redactSensitiveText(leaf, mode)),
  );
}

/** The most JSON text `redactLargeJsonText` takes on; bounds the work. */
const MAX_LARGE_JSON_CHARS = 2_000_000;

/** @internal */
export type LargeJsonRedaction =
  | { ok: true; text: string }
  | {
      ok: false;
      reason: "not-json" | "string-too-large" | "too-large" | "crosses-members";
    };

class StringTooLarge extends Error {}

const REDACTED = "<REDACTED>";

/** `[key, value]` as it reads once the whole-text redactor has seen it with its key; invalid JSON after redaction is replaced whole. */
function redactMember(
  key: string | undefined,
  value: unknown,
  mode: RedactionMode,
  containerLimit: number,
): [string | undefined, unknown] {
  const snippet =
    key === undefined
      ? JSON.stringify([value])
      : JSON.stringify({ [key]: value });
  const isContainer = typeof value === "object" && value !== null;
  if (
    snippet.length <= MAX_REDACT_INPUT_LENGTH &&
    (!isContainer || snippet.length <= containerLimit)
  ) {
    try {
      const parsed: unknown = JSON.parse(redactSensitiveText(snippet, mode));
      if (key === undefined && Array.isArray(parsed) && parsed.length === 1) {
        return [undefined, parsed[0]];
      }
      if (
        key !== undefined &&
        typeof parsed === "object" &&
        parsed !== null &&
        !Array.isArray(parsed)
      ) {
        const [entry] = Object.entries(parsed);
        if (entry) return [entry[0], entry[1]];
      }
    } catch {
      // Redaction left something that is not JSON: the member is replaced whole.
    }
    return [
      key === undefined ? undefined : redactMemberKey(key, mode),
      REDACTED,
    ];
  }
  if (!isContainer) throw new StringTooLarge();
  if (key === undefined) {
    return [undefined, redactChildren(value as object, mode, containerLimit)];
  }
  // The whole-text pass masks what follows a key it finds sensitive by
  // name (`"auth":[123,` loses its `[123`); a container split apart would
  // not, so one under such a key is replaced whole.
  if (isSensitiveByName(key, mode)) {
    return [redactMemberKey(key, mode), REDACTED];
  }
  const keyed = keyedContainer(key, value as object, mode);
  return [
    redactMemberKey(key, mode),
    keyed === value
      ? redactChildren(value as object, mode, containerLimit)
      : keyed,
  ];
}

/** A key as the whole-text redactor would leave it: only what it recognizes in the key's own text. */
function redactMemberKey(key: string, mode: RedactionMode): string {
  const literal = JSON.stringify(key);
  if (literal.length > MAX_REDACT_INPUT_LENGTH) throw new StringTooLarge();
  try {
    const redacted: unknown = JSON.parse(redactSensitiveText(literal, mode));
    if (typeof redacted === "string") return redacted;
  } catch {
    // Fall through to the placeholder.
  }
  return REDACTED;
}

const PROBE = '"PROBE"';

/**
 * Whether some string (key or value) ends so that the free-text key/value
 * pass would carry on past its closing quote (`"... auth="` followed by
 * `,123`): in the whole text that masks what follows, which redacting the
 * members apart would not.
 */
function someStringRunsOn(node: unknown): boolean {
  const runsOn = (text: string) => {
    const literal = JSON.stringify(text).slice(1, -1);
    if (literal.length + PROBE.length + 1 > MAX_REDACT_INPUT_LENGTH) {
      throw new StringTooLarge();
    }
    return !redactSensitiveText(`"${literal}${PROBE}`, "off").includes(PROBE);
  };
  if (typeof node === "string") return runsOn(node);
  if (Array.isArray(node)) return node.some(someStringRunsOn);
  if (typeof node === "object" && node !== null) {
    return Object.entries(node).some(
      ([key, value]) => runsOn(key) || someStringRunsOn(value),
    );
  }
  return false;
}

/** Whether the free-text key/value pass masks a value under `key`. */
function isSensitiveByName(key: string, mode: RedactionMode): boolean {
  const probe = JSON.stringify({ [key]: "probe-value" });
  return !redactSensitiveText(probe, mode).includes("probe-value");
}

/** What the key-based pass makes of a container under `key`: the container itself, or its replacement when the key is sensitive. */
function keyedContainer(
  key: string,
  value: object,
  mode: RedactionMode,
): unknown {
  const probe = JSON.parse(
    redactJsonAware(
      JSON.stringify({ [key]: Array.isArray(value) ? [] : {} }),
      mode,
    ),
  ) as Record<string, unknown>;
  const replaced = Object.values(probe)[0];
  return typeof replaced === "object" && replaced !== null ? value : replaced;
}

function redactChildren(
  node: object,
  mode: RedactionMode,
  containerLimit: number,
): unknown {
  if (Array.isArray(node)) {
    return node.map(
      (item) => redactMember(undefined, item, mode, containerLimit)[1],
    );
  }
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => {
      const [redactedKey, redacted] = redactMember(
        key,
        value,
        mode,
        containerLimit,
      );
      return [redactedKey ?? key, redacted];
    }),
  );
}

/**
 * A JSON body longer than `redactSensitiveText` takes whole (it refuses
 * input over MAX_REDACT_INPUT_LENGTH), redacted member by member: each
 * object property (key and value together) or array item is run through
 * that same redactor as a small JSON text of its own, and a container whose
 * text is still too long is split the same way. Nothing is cut off.
 *
 * It must never show what redacting the whole text would hide, so where the
 * two could differ it is stricter or refuses: a member the redactor leaves
 * as invalid JSON is replaced whole, as is a split container under a key the
 * key/value pass masks, and a body is refused when it is not JSON, is longer
 * than MAX_LARGE_JSON_CHARS, holds one string the redactor can't take, or
 * has a match that would run from one member into the next (a PEM block,
 * URL userinfo, or a string ending in `token=`). large-json-equivalence.test.ts
 * compares it with whole-text redaction.
 *
 * `containerLimit` splits containers longer than that (default: only those
 * too long to redact whole); tests lower it to split small bodies.
 * @internal
 */
export function redactLargeJsonText(
  text: string,
  mode: RedactionMode,
  containerLimit: number = MAX_REDACT_INPUT_LENGTH,
): LargeJsonRedaction {
  if (text.length > MAX_LARGE_JSON_CHARS)
    return { ok: false, reason: "too-large" };
  const trimmed = text.trim();
  const looksLikeJson =
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"));
  if (!looksLikeJson) return { ok: false, reason: "not-json" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, reason: "not-json" };
  }
  // A PEM block or URL userinfo match spanning two members is masked by the
  // whole-text pass but by neither member alone: such a body is refused.
  const keyed = redactJsonAware(JSON.stringify(parsed), mode);
  if (unboundedPatternMatches(keyed).some((match) => match.includes('"'))) {
    return { ok: false, reason: "crosses-members" };
  }
  try {
    if (someStringRunsOn(parsed)) {
      return { ok: false, reason: "crosses-members" };
    }
    return {
      ok: true,
      text: JSON.stringify(
        redactChildren(parsed as object, mode, containerLimit),
      ),
    };
  } catch (error) {
    if (error instanceof StringTooLarge)
      return { ok: false, reason: "string-too-large" };
    throw error;
  }
}

/** The most text a content file read withholds values from: the 5 MB file limit of a content read. */
const MAX_WITHHOLD_CHARS = 5_000_000;
/** A value longer than this is withheld from a content file too large to redact whole. */
const LONG_VALUE_CHARS = MAX_REDACT_INPUT_LENGTH / 2;
/** An item's rich text (`contentHTML`, apty-dap tooltip.schema.ts:37@3f3adba8): what the checks need least. */
const HTML_KEY = /html$/i;

export interface WithheldValues {
  values: number;
  characters: number;
}

export type ContentJsonRedaction =
  | { ok: true; text: string; withheld?: WithheldValues }
  | {
      ok: false;
      reason: Exclude<LargeJsonRedaction, { ok: true }>["reason"];
      length: number;
    };

const WITHHELD = Symbol("withheld");

/** A withheld value: its length in the text, and never withheld again by a later pass. */
interface Withheld {
  [WITHHELD]: true;
  toJSON: () => string;
}

const withheldValue = (value: string): Withheld => ({
  [WITHHELD]: true,
  toJSON: () => `[withheld: ${value.length} characters]`,
});

const isWithheld = (node: unknown): node is Withheld =>
  typeof node === "object" && node !== null && WITHHELD in node;

/** `node` with each string `withhold` picks replaced by its length; `count` tallies them, each value once. */
function withholding(
  node: unknown,
  withhold: (value: string, key: string | undefined) => boolean,
  count: WithheldValues,
  key?: string,
): unknown {
  if (isWithheld(node)) return node;
  if (typeof node === "string") {
    if (!withhold(node, key)) return node;
    count.values += 1;
    count.characters += node.length;
    return withheldValue(node);
  }
  if (Array.isArray(node)) {
    return node.map((item) => withholding(item, withhold, count, key));
  }
  if (typeof node === "object" && node !== null) {
    return Object.fromEntries(
      Object.entries(node).map(([k, v]) => [
        k,
        withholding(v, withhold, count, k),
      ]),
    );
  }
  return node;
}

/**
 * A content file (`tooltip.json`, `announcement.json` …) too large to
 * redact whole. Every item's rich text sits inline in one such file, so a
 * tenant with much content passes the limits of `redactLargeJsonText` and
 * the whole file was refused. Here an over-long value, then if the file is
 * still too long every `…HTML` value, is withheld (replaced by its length)
 * before the same member-by-member redaction runs: less of the file leaves
 * than before, never more, and nothing withheld is read. A refusal keeps
 * its reason and the file's length, for the answer to say. Without
 * `withhold`, a body is redacted whole or refused, with its reason.
 */
export function redactLargeContentJson(
  text: string,
  { withhold }: { withhold: boolean },
): ContentJsonRedaction {
  const mode = currentRedactionMode();
  const whole = redactLargeJsonText(text, mode);
  if (whole.ok) return whole;
  const refused = { ok: false as const, length: text.length };
  if (
    !withhold ||
    (whole.reason !== "too-large" && whole.reason !== "string-too-large") ||
    text.length > MAX_WITHHOLD_CHARS
  ) {
    return { ...refused, reason: whole.reason };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ...refused, reason: "not-json" };
  }
  const count: WithheldValues = { values: 0, characters: 0 };
  let tree = withholding(parsed, (v) => v.length > LONG_VALUE_CHARS, count);
  let reduced = JSON.stringify(tree);
  if (reduced.length > MAX_LARGE_JSON_CHARS) {
    // The first pass's withheld values stay as they are, counted once.
    tree = withholding(
      tree,
      (v, key) => key !== undefined && HTML_KEY.test(key) && v.length > 0,
      count,
    );
    reduced = JSON.stringify(tree);
  }
  const redacted = redactLargeJsonText(reduced, mode);
  if (!redacted.ok) return { ...refused, reason: redacted.reason };
  return { ok: true, text: redacted.text, withheld: count };
}

const REFUSALS: Record<
  Extract<ContentJsonRedaction, { ok: false }>["reason"],
  string
> = {
  "too-large": "it is too long to redact",
  "string-too-large": "one value is too long to redact",
  "not-json": "it is not JSON",
  "crosses-members":
    "a secret-like value could run from one field into the next, which redacting field by field might miss",
};

/** Why a content file was not read, for the SE: its size and the reason. */
export function largeJsonRefusal(
  refusal: Extract<ContentJsonRedaction, { ok: false }>,
): string {
  return `The file (${refusal.length.toLocaleString("en")} characters) was not read because ${REFUSALS[refusal.reason]}.`;
}

/**
 * Only what is recognizable by its shape (tokens, keys, JWTs, bearer values,
 * emails), leaving surrounding prose and JSON keys alone: "off" mode does
 * not run the page-context key profiles but always runs these passes.
 */
export function redactStructuralSecrets(text: string): string {
  return redactSensitiveText(text, "off");
}

/** Log entries with each `message` redacted in the current mode. */
export function redactLogEntries<T extends { message: string }>(
  entries: T[],
): T[] {
  return redactLogs(entries, currentRedactionMode());
}

/** Text that leaves the device for someone else (a validation bundle): always strict, whatever the setting. */
export function redactTextStrict(text: string): string {
  return redactSensitiveText(text, "strict");
}

/** What `text` becomes in `mode`, for the Settings preview. Never used on real data. */
export function previewRedaction(
  text: string,
  mode: RedactionModeSetting,
): string {
  return redactSensitiveText(text, mode);
}

/**
 * Test-only: forget the cached mode and the change listener.
 * @internal
 */
export function resetRedactionModeForTests(): void {
  cached = null;
  loading = null;
  listening = false;
}

/**
 * A captured response body's preview as the model reads it (KB-RAG K27,
 * R1): the same redaction as every other tool result, in the mode current
 * when it is read, not only the mode it was captured in.
 * @internal exported for tests
 */
export function bodyPreviewInMode(text: string, mode: RedactionMode): string {
  return mode === "off" ? text : redactJsonTextInMode(text, mode);
}

/** `value` with every `bodyPreview` string read in the current mode. */
export function withBodyPreviewsRedacted<T>(value: T): T {
  const mode = currentRedactionMode();
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (typeof node !== "object" || node === null) return node;
    return Object.fromEntries(
      Object.entries(node).map(([key, item]) => [
        key,
        key === "bodyPreview" && typeof item === "string"
          ? bodyPreviewInMode(item, mode)
          : walk(item),
      ]),
    );
  };
  return walk(value) as T;
}
