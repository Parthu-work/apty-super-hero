import type { AptyVersion } from "../content-source.js";
import { idShapeIssue } from "../ids.js";
import type { AptyIds, AptyVersionAdapter } from "./types.js";
import { adapter4x } from "./v4.js";
import { adapter5x } from "./v5.js";

export type {
  AptyIds,
  AptyVersionAdapter,
  ContentConfigs,
  EnvironmentMatch,
  TimestampInput,
} from "./types.js";
export {
  environmentOrder4x,
  fileTimestamp4x,
  mergedContentConfig4x,
  regexPatterns4x,
} from "./v4.js";
export { fileTimestamp5x, type SnippetMatch, snippetMatch5x } from "./v5.js";
export { wildcardMatches, wildcardMatchesWhole } from "./wildcard.js";

export const adapterFor = (version: AptyVersion): AptyVersionAdapter =>
  version === "4.x" ? adapter4x : adapter5x;

/**
 * The version the IDs' shapes say: UUIDs are 5.x; a short tenant key with
 * numeric application and environment IDs is 4.x. Undefined when the IDs
 * fit neither.
 */
export function versionFromIds(ids: AptyIds): AptyVersion | undefined {
  const given = Object.values(ids).some((id) => id !== undefined);
  if (!given) return undefined;
  const fits = (version: AptyVersion) =>
    (["tenant", "application", "environment"] as const).every((kind) => {
      const id = ids[`${kind}Id`];
      return id === undefined || idShapeIssue(version, kind, id) === undefined;
    });
  const five = fits("5.x");
  const four = fits("4.x");
  // A UUID also fits the 4.x tenant-key characters, but 4.x keys are short
  // shortids: a UUID tenant is 5.x, and with 4.x-shaped IDs beside it the
  // IDs contradict each other.
  const uuidTenant =
    ids.tenantId !== undefined &&
    idShapeIssue("5.x", "tenant", ids.tenantId) === undefined;
  if (uuidTenant) return five ? "5.x" : undefined;
  return five === four ? undefined : five ? "5.x" : "4.x";
}
