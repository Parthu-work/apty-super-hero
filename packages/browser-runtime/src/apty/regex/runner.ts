/**
 * Runs a tenant's or a page's regular expression where it cannot freeze the
 * Agent (owner decision, 2026-11-28): in a worker, with a time limit per
 * match. A match that does not finish in time ends the worker; the next
 * request starts a new one.
 */
import type { RegexOutcome } from "@apty/agent-core";
import type { RegexAnswer } from "./answer.js";

/** Where the build puts the worker; must equal the path the extension's vite config emits it at. */
const REGEX_WORKER_FILE = "workers/regex-worker.js";

/**
 * The part of a worker the runner uses, so tests can give a Node worker.
 * @internal
 */
export interface RegexWorker {
  postMessage(message: unknown): void;
  onMessage(listener: (message: unknown) => void): void;
  terminate(): void;
}

interface RegexRunnerOptions {
  /** Starts a worker; undefined where none can run (a service worker). */
  spawn?: () => RegexWorker | undefined;
  /** Per match. */
  timeoutMs?: number;
  /** For a new worker to start, which is not counted against a match. */
  startupMs?: number;
}

export interface RegexRunner {
  test(pattern: string, input: string): Promise<RegexOutcome>;
  close(): void;
}

const MATCH_TIMEOUT_MS = 50;
const STARTUP_TIMEOUT_MS = 5_000;
const MAX_CACHED = 500;

function extensionWorker(): RegexWorker | undefined {
  if (typeof Worker === "undefined" || typeof chrome === "undefined") {
    return undefined;
  }
  const worker = new Worker(chrome.runtime.getURL(REGEX_WORKER_FILE));
  return {
    postMessage: (message) => worker.postMessage(message),
    onMessage: (listener) => {
      worker.onmessage = (event) => listener(event.data);
    },
    terminate: () => worker.terminate(),
  };
}

/** @internal The extension uses `regexRunner()`. */
export function createRegexRunner({
  spawn = extensionWorker,
  timeoutMs = MATCH_TIMEOUT_MS,
  startupMs = STARTUP_TIMEOUT_MS,
}: RegexRunnerOptions = {}): RegexRunner {
  let current: { worker: RegexWorker; ready: Promise<boolean> } | undefined;
  let waiting: ((message: unknown) => void) | undefined;
  let nextId = 1;
  let queue: Promise<unknown> = Promise.resolve();
  const cache = new Map<string, RegexOutcome>();

  const stop = () => {
    current?.worker.terminate();
    current = undefined;
    waiting = undefined;
  };

  /** Resolves with the next message, or undefined after `ms`. */
  const reply = (ms: number) =>
    new Promise<unknown>((resolve) => {
      const timer = setTimeout(() => {
        waiting = undefined;
        resolve(undefined);
      }, ms);
      waiting = (message) => {
        clearTimeout(timer);
        waiting = undefined;
        resolve(message);
      };
    });

  const started = ():
    | { worker: RegexWorker; ready: Promise<boolean> }
    | undefined => {
    if (current) return current;
    let worker: RegexWorker | undefined;
    try {
      worker = spawn();
    } catch {
      worker = undefined;
    }
    if (!worker) return undefined;
    worker.onMessage((message) => waiting?.(message));
    const answered = reply(startupMs);
    worker.postMessage("ping");
    current = { worker, ready: answered.then((m) => m === "pong") };
    return current;
  };

  async function run(pattern: string, input: string): Promise<RegexOutcome> {
    const key = `${pattern}\u0000${input}`;
    const known = cache.get(key);
    if (known) return known;
    const live = started();
    if (!live || !(await live.ready)) {
      stop();
      return "unavailable";
    }
    const id = nextId++;
    const answered = reply(timeoutMs);
    live.worker.postMessage({ id, pattern, input });
    const answer = (await answered) as RegexAnswer | undefined;
    if (!answer || answer.id !== id) {
      stop();
      return "timeout";
    }
    if (cache.size >= MAX_CACHED) cache.clear();
    cache.set(key, answer.outcome);
    return answer.outcome;
  }

  return {
    test(pattern, input) {
      const result = queue.then(() => run(pattern, input));
      queue = result.catch(() => undefined);
      return result;
    },
    close: stop,
  };
}

let shared: RegexRunner | undefined;

/** The extension's runner, shared by every check. */
export function regexRunner(): RegexRunner {
  shared ??= createRegexRunner();
  return shared;
}
