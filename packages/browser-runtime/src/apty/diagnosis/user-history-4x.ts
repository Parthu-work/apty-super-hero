/**
 * The 4.x user-history rows for "save for later" (Phase 3, UH4): S-SAVE.
 * A 4.x favourite is the widget's star, stored by item id in the user's
 * file. The file is only read (GET, once per case) and never written.
 * Paths are under apty-assist `player3.0/src/` at `bbb4cbc`.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import { flowNames, resolveFlows } from "./content-not-visible-4x.js";
import type { Tool4xInput } from "./item-gates-4x.js";
import { namedKc4x } from "./kc-4x.js";
import { fileOf, isRec, jsonOf, type Rec, records } from "./pack-kit.js";
import { autoTriggerHistory } from "./page-facts-4x.js";
import { flagsRead4x } from "./publishing-4x.js";
import type { RuleId } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

const V: AptyVersion = "4.x";
/** `common-models.types.ts:915`: the ID the player uses when it identifies no user. */
const DEFAULT_USER = "defaultLetznavUser";

/** @internal */
export type UserHistory4xInput = Tool4xInput;

const row = (condition: string, subject: string) => ({
  ruleId: `UH4-${condition}` as RuleId,
  condition,
  group: "User history" as const,
  subject,
});

/**
 * U4-01: the star shows only with `clientFavoriteContent`, off by default
 * (`list-item-row.component.tsx:133,170`; `feature-flag.selector.ts:84-87`;
 * `feature-flag.types.ts:176-179`).
 */
function starFinding(input: UserHistory4xInput): Finding {
  const base = row("U4-01", "favourites");
  const flags = fileOf(input.evidence, "feature-flag.json");
  if (flagsRead4x(flags) === "unread") {
    return {
      ...base,
      label: "The widget shows the star to save an item",
      status: "unknown",
      candidate: true,
      reason:
        "The feature flags could not be read, so whether the favourites flag (off by default) shows the star isn't known.",
    };
  }
  return flagOn(flags.json, "clientFavoriteContent")
    ? {
        ...base,
        label: "The widget shows the star to save an item",
        status: "pass",
      }
    : {
        ...base,
        label: "The widget shows the star to save an item",
        status: "fail",
        reason:
          flags.status === "ok"
            ? "The favourites flag is off (its default), so the 4.x widget shows no star and nothing can be saved for later."
            : "feature-flag.json could not be loaded, so the 4.x player uses its defaults, with the favourites flag off: the widget shows no star and nothing can be saved for later.",
        fix: "Turn on the tenant's ClientFavoriteContent feature flag, publish and reload.",
        evidence: [
          flags.status === "ok"
            ? "feature-flag.json: clientFavoriteContent off"
            : `feature-flag.json: ${flags.status}`,
        ],
      };
}

/**
 * U4-02 and U4-03: the player loads the user's file only for an identified
 * user and when not self-hosted (`user-identification.effects.ts:412-443`),
 * but saves a star whatever the user (`:466-475`), so a saved star is not
 * loaded back after a reload.
 */
function loadFindings(input: UserHistory4xInput): Finding[] {
  const out: Finding[] = [];
  if (flagOn(jsonOf(input.evidence, "feature-flag.json"), "selfHosted")) {
    out.push({
      ...row("U4-02", "self-hosted"),
      label: "The player loads the user's saved items",
      status: "unknown",
      candidate: true,
      reason:
        "With the self-hosted flag the 4.x player never reads the user's file, so a star saved earlier is not loaded from it after a reload; whether the browser keeps it is NOT VERIFIED.",
    });
  }
  const userId = autoTriggerHistory(input.page.persistentFractions)?.userId;
  if (userId === DEFAULT_USER) {
    out.push({
      ...row("U4-03", "user-id"),
      label: "The player identified the user",
      status: "fail",
      reason:
        "The 4.x player on this page runs as its default user, so it never loads a user's file: every star is saved under one shared ID and is not loaded back after a reload.",
      fix: "Fix the application's user identification so the player gets the user's ID, then reload.",
      evidence: [
        "persistent fractions: userDetailsState.userData.id is the default user",
      ],
    });
  }
  return out;
}

function namedItem(
  input: UserHistory4xInput,
):
  | { item: Rec; name: string; key: "workflows" | "knowledgeCenter" }
  | undefined {
  if (!input.query) return undefined;
  const flows = resolveFlows(
    records(jsonOf(input.evidence, "flow.json")),
    input.query,
  );
  if (flows.length === 1) {
    const item = flows[0] as Rec;
    return {
      item,
      name: flowNames(item)[0] ?? String(item.id),
      key: "workflows",
    };
  }
  const kc = namedKc4x(
    records(jsonOf(input.evidence, "knowledge-content.json")),
    input.query,
  );
  return kc
    ? { item: kc, name: String(kc.name ?? kc.id), key: "knowledgeCenter" }
    : undefined;
}

/**
 * U4-04: the star stores the item's id under `favorites.workflows` or
 * `favorites.knowledgeCenter` (`list-item-row.component.tsx:82-96`) and
 * saves the whole file with a POST whose failure only logs
 * (`backend.ts:389-398`; `user-identification.effects.ts:466-475,498`).
 */
function savedFinding(input: UserHistory4xInput): Finding | undefined {
  const named = namedItem(input);
  if (!named) return undefined;
  const base = row("U4-04", String(named.item.id));
  const user = Object.values(input.evidence.files).find((f) =>
    /^users\/[^/]+\.json$/.test(f.name),
  );
  const json =
    user?.status === "ok" && isRec(user.json) ? user.json : undefined;
  if (!json) {
    return {
      ...base,
      label: `"${named.name}" is saved in the user's file`,
      status: "unknown",
      reason:
        "The user's file was not read: give the user's ID to check what the player saved.",
    };
  }
  const favorites = isRec(json.favorites) ? json.favorites : {};
  const ids = favorites[named.key];
  const saved =
    Array.isArray(ids) && ids.map(String).includes(String(named.item.id));
  return saved
    ? {
        ...base,
        label: `"${named.name}" is saved in the user's file`,
        status: "pass",
      }
    : {
        ...base,
        label: `"${named.name}" is saved in the user's file`,
        status: "unknown",
        candidate: true,
        reason:
          "If the user starred it, the save failed silently: the 4.x player sends the whole file and only logs a failure, and the star stays on screen until the page reloads.",
        fix: "Ask the user to star it again, reload, and check the file again; if the star is still missing, send the support bundle.",
        evidence: [`users/{userId}.json: favorites.${named.key}`],
      };
}

/** @internal */
export function runUserHistory4x(input: UserHistory4xInput): GroupOutput {
  if (!input.symptoms.includes("S-SAVE")) return { rows: [], causes: [] };
  const star = starFinding(input);
  if (star.status === "fail") return collect(V, [star]);
  const saved = savedFinding(input);
  return collect(V, [star, ...loadFindings(input), ...(saved ? [saved] : [])]);
}

export const userHistory4x: CheckGroupPack<UserHistory4xInput> = {
  id: "user-history-4x",
  version: V,
  groups: ["User history"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && symptom === "S-SAVE"
      ? ["feature-flag.json", "flow.json", "knowledge-content.json"]
      : [],
  run: runUserHistory4x,
};
