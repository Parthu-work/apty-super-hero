import { describe, expect, it } from "vitest";
import {
  stepTiming,
  WATCH_CAP_MS,
  watchHorizonMs,
  watchUntilSeen,
} from "./step-watch.js";

const fakeClock = () => {
  const slept: number[] = [];
  return {
    slept,
    clock: {
      sleep: async (ms: number) => {
        slept.push(ms);
      },
      now: () => 0,
    },
  };
};

describe("watchUntilSeen", () => {
  it("looks once a second and reports when the element stopped being missing", async () => {
    const { slept, clock } = fakeClock();
    const answers = ["missing", "missing", "found"] as const;
    let looks = 0;
    const watched = await watchUntilSeen(
      async () => ({ seen: answers[looks++] ?? "found", value: looks }),
      10_000,
      clock,
    );
    expect(watched).toEqual({ foundAfterMs: 3000, watchedMs: 3000, last: 3 });
    expect(slept).toEqual([1000, 1000, 1000]);
  });

  it("stops at the horizon, with the last sleep cut short, when the element never appears", async () => {
    const { slept, clock } = fakeClock();
    const watched = await watchUntilSeen(
      async () => ({ seen: "missing" as const, value: null }),
      2_500,
      clock,
    );
    expect(watched).toEqual({ watchedMs: 2500 });
    expect(slept).toEqual([1000, 1000, 500]);
  });

  it("ends the watch on a look it cannot read, without calling the element found", async () => {
    const { clock } = fakeClock();
    const answers = ["missing", "missing", "other"] as const;
    let looks = 0;
    const watched = await watchUntilSeen(
      async () => ({ seen: answers[looks++] ?? "found", value: "unread" }),
      5_000,
      clock,
    );
    expect(watched).toEqual({
      unreadAfterMs: 3000,
      watchedMs: 2000,
      last: "unread",
    });
  });

  it("stops looking once its signal aborts", async () => {
    const controller = new AbortController();
    let looks = 0;
    const watched = await watchUntilSeen(
      async () => {
        if (++looks === 2) controller.abort();
        return { seen: "missing" as const, value: null };
      },
      10_000,
      { sleep: async () => {}, now: () => 0, signal: controller.signal },
    );
    expect(looks).toBe(2);
    expect(watched).toEqual({ watchedMs: 2000, stopped: true });
  });

  it("counts the time the looks themselves take", async () => {
    let t = 0;
    let looks = 0;
    const watched = await watchUntilSeen(
      async () => {
        t += 2_000;
        looks++;
        return { seen: "missing" as const, value: null };
      },
      5_000,
      {
        sleep: async (ms) => {
          t += ms;
        },
        now: () => t,
      },
    );
    expect(looks).toBe(3);
    expect(watched.watchedMs).toBe(7000);
  });
});

describe("watchHorizonMs", () => {
  it("watches 5 s past the longer wait, never past the cap", () => {
    expect(watchHorizonMs({ ms: 5_000 })).toBe(10_000);
    expect(watchHorizonMs({ ms: 8_000, olderMs: 5_000 })).toBe(13_000);
    expect(watchHorizonMs({ ms: 30_000 })).toBe(WATCH_CAP_MS);
  });
});

describe("stepTiming", () => {
  const byRelease = { ms: 8_000, olderMs: 5_000 };
  it("is late only when the look before the find came after the player's last look, on every wait it may use", () => {
    expect(stepTiming({ foundAfterMs: 8_000 }, byRelease)).toBe("late");
    expect(stepTiming({ foundAfterMs: 7_000 }, byRelease)).toBe(
      "lateByRelease",
    );
    expect(stepTiming({ foundAfterMs: 5_000 }, byRelease)).toBe(
      "lateByRelease",
    );
    expect(stepTiming({ foundAfterMs: 4_000 }, byRelease)).toBe("inTime");
    expect(stepTiming({}, byRelease)).toBe("notSeen");
  });

  it("puts the 5.x player's last look a second before its wait ends", () => {
    expect(stepTiming({ foundAfterMs: 5_000 }, { ms: 5_000 })).toBe("late");
    expect(stepTiming({ foundAfterMs: 4_000 }, { ms: 5_000 })).toBe("inTime");
    expect(stepTiming({ foundAfterMs: 1_000 }, { ms: 0 })).toBe("late");
  });

  it("counts a last look as the wait ends when the player makes one", () => {
    const optional = { ms: 3_000, looksAtEnd: true };
    expect(stepTiming({ foundAfterMs: 3_000 }, optional)).toBe("inTime");
    expect(stepTiming({ foundAfterMs: 4_000 }, optional)).toBe("late");
    expect(
      stepTiming({ foundAfterMs: 1_000 }, { ms: 0, looksAtEnd: true }),
    ).toBe("late");
  });
});
