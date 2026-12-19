/**
 * A stuck step's element looked for again, as the player keeps looking for
 * it, to tell an element that is not on the page from one that renders
 * after the player has given up. Looks are 1 s apart, as both players poll
 * (5.x apty-dap `libs/client/tool-items-content-script/src/main/messaging/ipc.service.ts:358-376`;
 * 4.x apty-assist `player3.0/src/services/play-flow.service.ts:258-266` re-polls
 * every 1 to 2 s), up to a little past the player's wait and never more than
 * {@link WATCH_CAP_MS}. Times are counted from the Agent's first look, not
 * from when the player started the step.
 */

export interface WatchClock {
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export type Seen = "found" | "missing" | "other";

export interface Watched<T> {
  /** Set when a later look no longer finds the element missing. */
  foundAfterMs?: number;
  watchedMs: number;
  /** The look that ended the watch. */
  last?: T;
}

/** The wait a step's element gets from the player before it gives up, in ms. */
export interface StepWait {
  ms: number;
  /** The wait on older players, when the release is not known. */
  olderMs?: number;
}

export const WATCH_CAP_MS = 15_000;
const WATCH_EVERY_MS = 1_000;
const WATCH_PAST_WAIT_MS = 5_000;

const realSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export const watchHorizonMs = (wait: StepWait): number =>
  Math.min(
    WATCH_CAP_MS,
    Math.max(wait.ms, wait.olderMs ?? 0) + WATCH_PAST_WAIT_MS,
  );

export async function watchUntilSeen<T>(
  look: () => Promise<{ seen: Seen; value: T }>,
  horizonMs: number,
  { sleep = realSleep, now = Date.now }: WatchClock = {},
): Promise<Watched<T>> {
  const start = now();
  let slept = 0;
  let elapsed = 0;
  while (elapsed < horizonMs) {
    const delay = Math.min(WATCH_EVERY_MS, horizonMs - elapsed);
    await sleep(delay);
    slept += delay;
    elapsed = Math.max(slept, now() - start);
    const got = await look();
    if (got.seen !== "missing") {
      return { foundAfterMs: elapsed, watchedMs: elapsed, last: got.value };
    }
  }
  return { watchedMs: elapsed };
}

export type StepTiming = "late" | "lateByRelease" | "inTime" | "notSeen";

export function stepTiming(
  watched: Pick<Watched<unknown>, "foundAfterMs">,
  wait: StepWait,
): StepTiming {
  const after = watched.foundAfterMs;
  if (after === undefined) return "notSeen";
  const longest = Math.max(wait.ms, wait.olderMs ?? 0);
  const shortest = Math.min(wait.ms, wait.olderMs ?? wait.ms);
  if (after > longest) return "late";
  return after > shortest ? "lateByRelease" : "inTime";
}

/** Milliseconds as seconds with one decimal: 6200 → 6.2. */
export const seconds = (ms: number): number => Math.round(ms / 100) / 10;
