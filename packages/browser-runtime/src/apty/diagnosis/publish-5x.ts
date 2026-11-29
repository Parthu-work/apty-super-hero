/**
 * WP17 C-5 as its own group, so it adds content-config.json to the case's
 * files without changing what the workflow group reads.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { isRec, jsonOf } from "./pack-kit.js";
import type { PageFacts5x } from "./workflow-5x.js";

/**
 * C-5: the player keeps every content file, content-config.json included,
 * for the page's lifetime (apty-dap @3f3adba `cdn/cdn.service.ts:90-104,145-156,240-256`):
 * a publish after the page loaded is not seen until a reload. The newest
 * publish time content-config.json lists for this environment's files,
 * against the page's load time.
 */
function publishedAfterLoad(
  input: GroupInputBase & { page: PageFacts5x },
): Finding | undefined {
  const loadedAt = input.page.loadedAt;
  const env = input.evidence.envId;
  const raw = jsonOf(input.evidence, "content-config.json");
  if (!loadedAt || !env || !isRec(raw)) return undefined;
  const config = isRec(raw.payload) ? raw.payload : raw;
  let newest = 0;
  let newestFile = "";
  for (const [key, app] of Object.entries(config)) {
    if (!key.startsWith("app-") || !isRec(app)) continue;
    // `envId` is the path's `env-<id>` segment.
    const envFiles = app[env.startsWith("env-") ? env : `env-${env}`];
    if (!isRec(envFiles)) continue;
    for (const [file, at] of [
      ...Object.entries(envFiles),
      ["app-data.json", app["app-data.json"]] as const,
    ]) {
      // Epoch milliseconds only: a smaller number is a version, not a time.
      if (typeof at === "number" && at > 1e12 && at > newest) {
        newest = at;
        newestFile = file;
      }
    }
  }
  if (newest <= loadedAt) return undefined;
  const published = new Date(newest).toISOString().replace(/\.\d{3}Z$/, "Z");
  return {
    ruleId: "LD5-C-5",
    condition: "C-5",
    group: "Load",
    subject: "published-after-load",
    label: "Published after this page loaded: reload the page",
    status: "fail",
    reason: `${newestFile} was published at ${published}, after this page loaded, and the player keeps the files it read for the page's lifetime, so it does not see the new content until the page is reloaded.`,
    fix: "Reload the page, then check again.",
    evidence: [`content-config.json: ${newestFile} ${published}`],
  };
}

const CASE_SYMPTOMS = new Set<SymptomId>([
  "S-LIST",
  "S-AUTO",
  "S-LAUNCH",
  "S-STEP",
]);

export const publish5x: CheckGroupPack<GroupInputBase & { page: PageFacts5x }> =
  {
    id: "publish-5x",
    version: "5.x",
    groups: ["Load"],
    files: (version: AptyVersion, symptom: SymptomId) =>
      version === "5.x" && CASE_SYMPTOMS.has(symptom)
        ? ["content-config.json"]
        : [],
    run: (input) => {
      const stale = publishedAfterLoad(input);
      return collect("5.x", stale ? [stale] : []);
    },
  };
