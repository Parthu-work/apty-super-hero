/** The extension's regex worker (emitted as a file of its own; see `REGEX_WORKER_FILE`). */
import { answerRegexRequest, type RegexRequest } from "./answer.js";

self.onmessage = (event: MessageEvent<RegexRequest | "ping">) => {
  self.postMessage(
    event.data === "ping" ? "pong" : answerRegexRequest(event.data),
  );
};
