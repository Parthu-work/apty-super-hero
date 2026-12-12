/**
 * The regex worker's whole job, self-contained so it can run as the
 * extension's worker file and, in tests, as a Node worker: `new RegExp`
 * with no flags, then `test`, exactly as the players do. It runs only in a
 * worker, where a pattern that backtracks for seconds is stopped from outside.
 */
export interface RegexRequest {
  id: number;
  pattern: string;
  input: string;
}

export interface RegexAnswer {
  id: number;
  outcome: "match" | "no_match" | "invalid";
}

/** A request as the runner posts it; anything else gets no answer. */
export function isRegexRequest(data: unknown): data is RegexRequest {
  if (data === null || typeof data !== "object" || Array.isArray(data))
    return false;
  const { id, pattern, input } = data as Record<string, unknown>;
  return (
    Number.isSafeInteger(id) &&
    typeof pattern === "string" &&
    typeof input === "string"
  );
}

export function answerRegexRequest(request: RegexRequest): RegexAnswer {
  let regex: RegExp;
  try {
    regex = new RegExp(request.pattern);
  } catch {
    return { id: request.id, outcome: "invalid" };
  }
  return {
    id: request.id,
    outcome: regex.test(request.input) ? "match" : "no_match",
  };
}
