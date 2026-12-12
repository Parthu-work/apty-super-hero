/**
 * The second record of a state reached by URL (run type `sibling-record`):
 * another discovered URL with the same template, so record-specific values
 * (ids, names, row counts) show up as differences.
 */
import { urlTemplate } from "../frame-identity.js";

const RECORD_PLACEHOLDER = /(?:^|[/#?&=])(?::id|:tenant)(?=$|[/#?&=])/;

/** True when the template has an `:id` or `:tenant` segment (`frame-identity.ts` placeholders). */
export function hasRecordSegment(template: string): boolean {
  return RECORD_PLACEHOLDER.test(template);
}

function recordValues(url: string): string {
  return JSON.stringify(
    urlTemplate(url).replacements.map((replacement) => replacement.value),
  );
}

/**
 * A discovered URL of the same template (one frame's template, as
 * `urlTemplate` writes it) that names a different record, or null.
 * Deterministic: the lowest such URL in code-unit order.
 */
export function pickSiblingRecordUrl(
  stateUrl: string,
  template: string,
  discoveredUrls: readonly string[],
): string | null {
  if (!hasRecordSegment(template)) return null;
  const own = recordValues(stateUrl);
  let best: string | null = null;
  for (const url of discoveredUrls) {
    if (url === stateUrl || (best !== null && url >= best)) continue;
    if (urlTemplate(url).template !== template) continue;
    if (recordValues(url) === own) continue;
    best = url;
  }
  return best;
}
