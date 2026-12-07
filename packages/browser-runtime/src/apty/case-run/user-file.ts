/**
 * The affected user's own file, `users/{userId}.json`, for the User history
 * rows (SE flow WP8; Phase 3 on 4.x, whose player reads it too,
 * `backend.ts:385-390@bbb4cbc`): read through the case's replay with the
 * user ID the SE gave in the intake, else the one the page holds. GET only,
 * once per case (the replay serves a repeat from its cache); never written.
 *
 * The player reads it with `getWithFallback`: a 404 or a file its schema
 * rejects gives empty preferences, so "no record" is what the player sees
 * (apty-dap @3f3adba `libs/shared/cdn-api/src/cdn-reader-api.ts:86-98`).
 * The file keeps its template name here, so no row shows the user's ID.
 */
import type { LoadedFile } from "../diagnosis/types.js";
import {
  caseReplay,
  pinnedContext,
  pinnedUser,
} from "../replay/case-replay.js";
import { pageUserOf } from "./case-intake.js";

const USER_FILE = "users/{userId}.json";

export async function readUserFile(
  conversationId: string | undefined,
  tabId: number | undefined,
): Promise<LoadedFile | undefined> {
  const { source } = caseReplay(conversationId, tabId);
  const pinned = pinnedContext(conversationId);
  const resolved = pinned
    ? { ok: true as const, context: pinned }
    : await source.resolveContext({});
  if (!resolved.ok) return undefined;
  const given = pinnedUser(conversationId);
  const fromPage =
    given || tabId === undefined
      ? undefined
      : await pageUserOf(conversationId, tabId).catch(() => undefined);
  const userId =
    given ?? (typeof fromPage === "object" ? fromPage.value : undefined);
  if (!userId) return undefined;
  const read = await source.fetchFile(resolved.context, USER_FILE, { userId });
  if (read.ok) return { name: USER_FILE, status: "ok", json: read.json };
  return read.failure === "not_published"
    ? { name: USER_FILE, status: "ok", json: {} }
    : undefined;
}
