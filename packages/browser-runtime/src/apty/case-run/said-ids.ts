/**
 * What the SE typed in each conversation, as tokens, and the IDs its page
 * gave, so a model's tool call can be held to those rather than IDs it made
 * up. Memory only, forgotten with the case.
 */
import { onCaseForgotten } from "../replay/case-replay.js";

const MAX_CONVERSATIONS = 50;
const MAX_TOKENS = 2_000;
const TOKEN = /[\w-]{1,128}/g;
const PATH_ID = /^(?:tenant|app|env)-([\w-]+)$/;

const said = new Map<string, Set<string>>();

/** Records the SE's message, or the values the SE typed into the intake card. */
export function noteSaid(
  conversationId: string,
  ...texts: ReadonlyArray<string | undefined>
): void {
  let tokens = said.get(conversationId);
  if (!tokens) {
    if (said.size >= MAX_CONVERSATIONS) {
      said.delete(said.keys().next().value as string);
    }
    tokens = new Set();
    said.set(conversationId, tokens);
  }
  for (const text of texts) {
    for (const token of text?.match(TOKEN) ?? []) {
      // A content file's path, `tenant-{t}/app-{a}/env-{e}`, gives each ID bare.
      const id = PATH_ID.exec(token)?.[1];
      for (const value of id ? [token, id] : [token]) {
        tokens.delete(value);
        tokens.add(value);
      }
    }
  }
  while (tokens.size > MAX_TOKENS) {
    tokens.delete(tokens.values().next().value as string);
  }
}

/** IDs the page's context gave: known to a conversation whose messages are recorded. */
export function noteSeen(
  conversationId: string | undefined,
  ...ids: ReadonlyArray<string | undefined>
): void {
  if (conversationId === undefined || !said.has(conversationId)) return;
  noteSaid(conversationId, ...ids);
}

/** Undefined when no message of this conversation was seen, as for a call from the MCP bridge. */
export function saidIn(
  conversationId: string | undefined,
): ReadonlySet<string> | undefined {
  return conversationId === undefined ? undefined : said.get(conversationId);
}

onCaseForgotten((conversationId) => {
  if (conversationId !== undefined) said.delete(conversationId);
});
