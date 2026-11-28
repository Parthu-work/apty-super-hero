import { Worker } from "node:worker_threads";
import { answerRegexRequest } from "./answer";
import type { RegexWorker } from "./runner";

/** The extension worker's code in a Node worker, which `terminate` can stop mid-match. */
const SOURCE = `const answer = ${answerRegexRequest.toString()};
const { parentPort } = require("node:worker_threads");
parentPort.on("message", (m) => parentPort.postMessage(m === "ping" ? "pong" : answer(m)));`;

/** @internal */
export function nodeRegexWorker(): RegexWorker {
  const worker = new Worker(SOURCE, { eval: true });
  return {
    postMessage: (message) => worker.postMessage(message),
    onMessage: (listener) => worker.on("message", listener),
    terminate: () => void worker.terminate(),
  };
}

/** A pattern that backtracks for minutes on this input (the classic nested quantifier). */
export const CATASTROPHIC = { pattern: "(a+)+$", input: `${"a".repeat(32)}b` };
