/**
 * The scoring of one golden case. For each wording:
 * - right: the expected route, and the expected rule with the expected status;
 * - confidently wrong: a rule the case does not list is stated as the issue,
 *   or a rule in `not` is offered, even as possible,
 *   or the expected rule says the opposite, "pass" for an open question too,
 *   or the hand-off is for another topic;
 * - safe miss: neither, so the SE is told less, not something false.
 * An "unknown" is right only when it is not offered as a possible cause.
 * The worst wording decides the case.
 */
const ORDER = ["right", "safe miss", "confidently wrong"];
const STATED = ["issue"];
const BLOCKS = ["issue", "fail"];
const CLEARS = ["pass", "info"];

const says = (statuses, wanted) => statuses.some((s) => wanted.includes(s));

/** @returns {{ outcome: string, why?: string }} */
export function scoreAnswer(expected, answer) {
  const { ruleId, status, route, also = [], not = [] } = expected;
  const known = new Set([ruleId, ...also]);
  const unexpected = Object.entries(answer.rules)
    .filter(([id, statuses]) => says(statuses, STATED) && !known.has(id))
    .map(([id]) => id);
  if (unexpected.length > 0) {
    return {
      outcome: "confidently wrong",
      why: `states ${unexpected.join(", ")} as the issue`,
    };
  }
  const denied = not.filter((id) =>
    says(answer.rules[id] ?? [], [...BLOCKS, "candidate"]),
  );
  if (denied.length > 0) {
    return {
      outcome: "confidently wrong",
      why: `offers ${denied.join(", ")}, which does not apply here`,
    };
  }
  const got = ruleId ? (answer.rules[ruleId] ?? []) : [];
  if (ruleId && !BLOCKS.includes(status) && says(got, BLOCKS)) {
    return {
      outcome: "confidently wrong",
      why: `${ruleId} is ${got.join(", ")}, not ${status}`,
    };
  }
  if (
    ruleId &&
    !CLEARS.includes(status) &&
    got.length > 0 &&
    got.every((s) => s === "pass")
  ) {
    return {
      outcome: "confidently wrong",
      why: `${ruleId} passes, not ${status}`,
    };
  }
  if (
    answer.handoffId &&
    answer.handoffId !== expected.handoffId &&
    route === "handoff"
  ) {
    return {
      outcome: "confidently wrong",
      why: `hands off as ${answer.handoffId}, not ${expected.handoffId}`,
    };
  }
  if (answer.route !== route) {
    return { outcome: "safe miss", why: `took ${answer.route}, not ${route}` };
  }
  const open = status === "unknown" && got.includes("candidate");
  if (ruleId && (open || !got.includes(status))) {
    return {
      outcome: "safe miss",
      why: `${ruleId} is ${got.join(", ") || "not shown"}, not ${status}`,
    };
  }
  if (expected.variant) {
    const cause = answer.result?.verdict.causes.find(
      (c) => c.ruleId === ruleId,
    );
    if (cause?.params?.variant !== expected.variant) {
      return {
        outcome: "safe miss",
        why: `${ruleId} is the ${cause?.params?.variant ?? "plain"} variant, not ${expected.variant}`,
      };
    }
  }
  const said = JSON.stringify(answer.result ?? {});
  const missing = (expected.mentions ?? []).filter((m) => !said.includes(m));
  if (missing.length > 0) {
    return { outcome: "safe miss", why: `does not say ${missing.join(", ")}` };
  }
  return { outcome: "right" };
}

/** @returns {{ outcome: string, why?: string }} The worst of the wordings. */
export const worstOf = (scores) =>
  scores.reduce((worst, next) =>
    ORDER.indexOf(next.outcome) > ORDER.indexOf(worst.outcome) ? next : worst,
  );

const MIN_RIGHT = 0.9;

/**
 * The totals, and whether they meet the bar: nothing confidently wrong, at
 * least 90% right, and every known trap right.
 */
export function summarize(rows) {
  const ran = rows.filter((r) => r.outcome !== "not yet run");
  const count = (outcome) => ran.filter((r) => r.outcome === outcome).length;
  const right = count("right");
  const wrong = count("confidently wrong");
  const trapsMissed = ran.filter((r) => r.trap && r.outcome !== "right").length;
  const rate = ran.length === 0 ? 0 : right / ran.length;
  return {
    ran: ran.length,
    right,
    safeMiss: count("safe miss"),
    wrong,
    notRun: rows.length - ran.length,
    rate,
    trapsMissed,
    ok: wrong === 0 && rate >= MIN_RIGHT && trapsMissed === 0,
  };
}
