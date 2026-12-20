/**
 * A stuck step's element looked for again, as the player keeps looking for
 * it, to tell an element that is not on the page from one that renders
 * after the player has given up. Looks are 1 s apart, as both players poll
 * (5.x apty-dap `libs/client/tool-items-content-script/src/main/messaging/ipc.service.ts:358-376`;
 * 4.x apty-assist `player3.0/src/services/play-flow.service.ts:258-268` re-polls
 * every 1 to 2 s), up to a little past the player's wait and never more than
 * {@link WATCH_CAP_MS}. Times are counted from the Agent's first look, not
 * from when the player started the step.
 */

export interface WatchClock {
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Ends the watch early, as when the case is closed. */
  signal?: AbortSignal;
}

export type Seen = "found" | "missing" | "other";

export interface Watched<T> {
  /** Set when a later look found the element. */
  foundAfterMs?: number;
  /** Set when a later look could not be read: the page reloaded or navigated, or a frame could not be read. */
  unreadAfterMs?: number;
  /** Set when the watch was ended early by its signal. */
  stopped?: true;
  /** Up to the find, else up to the last look that still read the element as missing. */
  watchedMs: number;
  /** The look that ended the watch. */
  last?: T;
}

/** The wait a step's element gets from the player before it gives up, in ms. */
export interface StepWait {
  ms: number;
  /** The wait on older players, when the release is not known. */
  olderMs?: number;
  /** The player looks once more as the wait ends; otherwise its last look is a poll before it. */
  looksAtEnd?: boolean;
}

/** @internal */
export const WATCH_CAP_MS = 15_000;
const WATCH_EVERY_MS = 1_000;
const WATCH_PAST_WAIT_MS = 5_000;

const realSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export const longestWaitMs = (wait: StepWait): number =>
  Math.max(wait.ms, wait.olderMs ?? 0);

export const watchHorizonMs = (wait: StepWait): number =>
  Math.min(WATCH_CAP_MS, longestWaitMs(wait) + WATCH_PAST_WAIT_MS);

export async function watchUntilSeen<T>(
  look: () => Promise<{ seen: Seen; value: T }>,
  horizonMs: number,
  { sleep = realSleep, now = Date.now, signal }: WatchClock = {},
): Promise<Watched<T>> {
  const start = now();
  let slept = 0;
  let elapsed = 0;
  let missingAt = 0;
  while (elapsed < horizonMs) {
    const delay = Math.min(WATCH_EVERY_MS, horizonMs - elapsed);
    if (signal?.aborted) return { watchedMs: missingAt, stopped: true };
    await sleep(delay);
    if (signal?.aborted) return { watchedMs: missingAt, stopped: true };
    slept += delay;
    elapsed = Math.max(slept, now() - start);
    const got = await look();
    if (got.seen === "found") {
      return { foundAfterMs: elapsed, watchedMs: elapsed, last: got.value };
    }
    if (got.seen === "other") {
      return { unreadAfterMs: elapsed, watchedMs: missingAt, last: got.value };
    }
    missingAt = elapsed;
  }
  return { watchedMs: elapsed };
}

export type StepTiming = "late" | "lateByRelease" | "inTime" | "notSeen";

/**
 * Late when the Agent's look before the find, a poll earlier, came no sooner
 * than the player's last look: the player had stopped looking before the
 * element appeared. The 5.x player looks at once, then `maxAttempts` times
 * with no wait after the last, so its last look is 1 s before its wait ends
 * (apty-dap `libs/shared/core/src/utilities/retry-operation.ts:55-76`).
 */
export function stepTiming(
  watched: Pick<Watched<unknown>, "foundAfterMs">,
  wait: StepWait,
): StepTiming {
  const after = watched.foundAfterMs;
  if (after === undefined) return "notSeen";
  const lastLook = (ms: number) =>
    wait.looksAtEnd ? ms : Math.max(0, ms - WATCH_EVERY_MS);
  const missed = (ms: number) => after - WATCH_EVERY_MS >= lastLook(ms);
  if (missed(longestWaitMs(wait))) return "late";
  return missed(Math.min(wait.ms, wait.olderMs ?? wait.ms))
    ? "lateByRelease"
    : "inTime";
}

/** Milliseconds as seconds with one decimal: 6200 → 6.2. */
export const seconds = (ms: number): number => Math.round(ms / 100) / 10;
