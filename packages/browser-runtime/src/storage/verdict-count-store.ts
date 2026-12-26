/**
 * The verdict counters' place: `chrome.storage.local`, on this device only.
 * Each read and write drops the days past the policy's
 * `caseRetentionDays`. Nothing here is sent anywhere.
 */
import {
  caseRetentionDays,
  keptVerdictCounts,
  parseVerdictCounts,
  STORAGE_KEYS,
  type VerdictCount,
  type VerdictKey,
  type VerdictVote,
  withVote,
} from "@apty/agent-core";
import { loadOrgPolicy } from "../runtime/org-policy.js";
import { ChromeStorageAdapter } from "./storage-adapter.js";

const storage = new ChromeStorageAdapter<unknown>();
let queue: Promise<unknown> = Promise.resolve();

/** One change at a time, so two votes in a row both count. */
function next<T>(act: () => Promise<T>): Promise<T> {
  const done = queue.then(act, act);
  queue = done.catch(() => undefined);
  return done;
}

async function kept(now: Date): Promise<VerdictCount[]> {
  const [raw, policy] = await Promise.all([
    storage.load(STORAGE_KEYS.VERDICT_COUNTS),
    loadOrgPolicy(),
  ]);
  return keptVerdictCounts(
    parseVerdictCounts(raw),
    now,
    caseRetentionDays(policy),
  );
}

export const countVerdict = (
  keys: readonly VerdictKey[],
  vote: VerdictVote,
  now = new Date(),
): Promise<void> =>
  next(async () => {
    await storage.save(
      STORAGE_KEYS.VERDICT_COUNTS,
      withVote(await kept(now), keys, vote, now),
    );
  });

export const verdictCounts = (now = new Date()): Promise<VerdictCount[]> =>
  next(async () => {
    const counts = await kept(now);
    await storage.save(STORAGE_KEYS.VERDICT_COUNTS, counts);
    return counts;
  });

export const clearVerdictCounts = (): Promise<void> =>
  next(() => storage.delete(STORAGE_KEYS.VERDICT_COUNTS));
