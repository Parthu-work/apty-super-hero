/**
 * The extension's regex worker (emitted as a file of its own; see
 * `REGEX_WORKER_FILE`). A dedicated Worker takes messages only from the
 * extension page that created it, so there is no origin to check; it still
 * answers only "ping" and a well-formed request.
 */
import { answerRegexRequest, isRegexRequest } from "./answer.js";

self.onmessage = (event: MessageEvent<unknown>) => {
  if (event.data === "ping") self.postMessage("pong");
  else if (isRegexRequest(event.data))
    self.postMessage(answerRegexRequest(event.data));
};
