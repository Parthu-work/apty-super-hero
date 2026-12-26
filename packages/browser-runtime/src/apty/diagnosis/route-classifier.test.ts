import { describe, expect, it, vi } from "vitest";
import type { AskAiSlot } from "../../answer/runner";
import type { NamedItem } from "./named-item";
import {
  classifierPrompt,
  classifyRoute,
  parseClassification,
} from "./route-classifier";

const ITEMS: NamedItem[] = [
  { kind: "workflow", name: "Close Books", id: "1" },
  { kind: "tooltip", name: "Tax Code Hint", id: "2" },
] as NamedItem[];

const reply = (value: object) => JSON.stringify(value);

describe("parseClassification", () => {
  it("takes a listed route and item, fenced or not", () => {
    const text = reply({ routeId: "SKIPS", itemIndex: 0, confidence: 0.9 });
    const expected = {
      choice: { kind: "route", routeId: "SKIPS", item: ITEMS[0] },
      confidence: 0.9,
    };
    expect(parseClassification(text, ITEMS)).toEqual(expected);
    expect(parseClassification(`\`\`\`json\n${text}\n\`\`\``, ITEMS)).toEqual(
      expected,
    );
  });

  it("takes a listed hand-off", () => {
    expect(
      parseClassification(
        reply({
          routeId: "NOT_CHECKED_MOBILE",
          itemIndex: null,
          confidence: 0.8,
        }),
        ITEMS,
      ),
    ).toEqual({
      choice: { kind: "handoff", handoffId: "MOBILE" },
      confidence: 0.8,
    });
  });

  it.each([
    ["an invented route", { routeId: "REBOOT", itemIndex: 0, confidence: 1 }],
    [
      "a name every object has",
      { routeId: "constructor", itemIndex: null, confidence: 1 },
    ],
    [
      "an invented hand-off",
      { routeId: "NOT_CHECKED_X", itemIndex: null, confidence: 1 },
    ],
    ["an invented item", { routeId: "SKIPS", itemIndex: 7, confidence: 1 }],
    [
      "an item the route is not for",
      { routeId: "SKIPS", itemIndex: 1, confidence: 1 },
    ],
    [
      "a confidence out of range",
      { routeId: "SKIPS", itemIndex: 0, confidence: 9 },
    ],
    ["no confidence", { routeId: "SKIPS", itemIndex: 0 }],
  ])("refuses %s", (_case, value) => {
    expect(parseClassification(reply(value), ITEMS)).toBeUndefined();
  });

  it("refuses text that is not JSON, an address included", () => {
    expect(
      parseClassification("Open https://example.test/x", ITEMS),
    ).toBeUndefined();
    expect(parseClassification("null", ITEMS)).toBeUndefined();
  });
});

describe("classifierPrompt", () => {
  const input = { message: "it jumps ahead", items: ITEMS, sendsNames: true };

  it("sends the message, the routes and each item's index, kind and name only", () => {
    const body = JSON.parse(classifierPrompt(input).user);
    expect(Object.keys(body).sort()).toEqual(["items", "message", "routes"]);
    expect(body.items).toEqual([
      { index: 0, kind: "workflow", name: "Close Books" },
      { index: 1, kind: "tooltip", name: "Tax Code Hint" },
    ]);
  });

  it("leaves the names out when the policy says so, and never lists more than 50", () => {
    const many = Array.from({ length: 80 }, (_, i) => ({
      ...ITEMS[0],
      id: String(i),
    })) as NamedItem[];
    const { user } = classifierPrompt({
      ...input,
      items: many,
      sendsNames: false,
    });
    expect(user).not.toContain("Close Books");
    expect(JSON.parse(user).items).toHaveLength(50);
  });
});

describe("classifyRoute", () => {
  const input = { message: "it jumps ahead", items: ITEMS, sendsNames: true };
  const slot = (complete: AskAiSlot["complete"], more: object = {}) =>
    ({ id: "B", label: "mock", complete, ...more }) as AskAiSlot;

  it("gives up after the time limit, and on a failing model", async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const stop = new AbortController();
      setTimeout(() => stop.abort(), ms);
      return stop.signal;
    });
    try {
      const pending = classifyRoute([slot(() => new Promise(() => {}))], input);
      await vi.advanceTimersByTimeAsync(8_000);
      expect(await pending).toBeUndefined();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
    expect(
      await classifyRoute(
        [slot(async () => Promise.reject(new Error("401")))],
        input,
      ),
    ).toBeUndefined();
  });

  it("asks one usable model once", async () => {
    const complete = vi.fn(async () =>
      reply({ routeId: "SKIPS", itemIndex: 0, confidence: 0.9 }),
    );
    const other = vi.fn(async () => "");
    await classifyRoute(
      [slot(other, { unavailable: "no key" }), slot(complete), slot(other)],
      input,
    );
    expect(complete).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });
});
