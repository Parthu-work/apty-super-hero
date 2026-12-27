/**
 * The one place an inferred condition becomes a candidate (master prompt
 * §3: "INFERRED or NOT VERIFIED conditions report as `candidate`, never as
 * a definite ✗"; owner Q5, 2026-12-04). Both lists mirror the coverage
 * manifest's `inferred` conditions, which a test keeps in step.
 */

/** Conditions whose every ✗ rests on an inference: each is a candidate. */
export const INFERRED_CONDITIONS: ReadonlySet<string> = new Set([
  "C-8",
  "COEX4-01",
  "COEX5-01",
  "C-17",
  "C-19",
  "CAP-07/5x",
  "CSP-5x-03",
  "CSP-5x-04",
  "D-03",
  "D-18",
  "D-19",
  "D-22",
  "F4-41",
  "F4-75",
  "F4-81",
  "F4-83",
  "SCR-06/4x",
  "SCR-08/4x",
  "SCR-08/5x",
  "SCR-14/5x",
  "SCR-23/5x",
  "SCR-26/5x",
  "W5-01",
  "W5-70",
  "W5-75",
  "W5-76",
  "SEL-19/5x",
  "TH4-07/4x",
]);

/**
 * Conditions with a verified part and an inferred part under one ID: the
 * check marks the inferred finding (`inferred: true`), and only that one is
 * a candidate. SCR-03/5x: a returned Promise's effect; SCR-04/5x: a
 * DOM_CHANGE script that only returns nothing or null; SCR-05/5x: a load
 * script using apty with no test of the frame or of apty; SCR-14/4x: a result
 * that cannot be cloned for postMessage; F4-87: a cross-origin frame no
 * published URL covers (the files leave out part of the Client's build list);
 * SCR-25/5x: a 4.x API name read through window or after a typeof test.
 */
export const PARTLY_INFERRED_CONDITIONS: ReadonlySet<string> = new Set([
  "F4-87",
  "SCR-03/5x",
  "SCR-04/5x",
  "SCR-05/5x",
  "SCR-14/4x",
  "SCR-25/5x",
]);

/** Whether a finding that would be ✗ is reported as a candidate instead. */
export function isInferredFinding(
  condition: string | undefined,
  marked?: boolean,
): boolean {
  return (
    marked === true ||
    (condition !== undefined && INFERRED_CONDITIONS.has(condition))
  );
}
