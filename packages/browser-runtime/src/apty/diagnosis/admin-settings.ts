/**
 * Single-setting questions ("what is the restriction pattern", "what's the
 * workflow wait time"): each setting's Admin screen and where the published
 * files hold it, read with no check run (admin research §3.1, item 4).
 */
import { isRec, jsonOf, type Rec, records, text, texts } from "./pack-kit.js";
import { restrictionPatterns5x } from "./restriction-5x.js";
import type { ClientEvidence } from "./types.js";

export type AdminSettingId =
  | "waitTime"
  | "restrictionPatterns"
  | "debounce"
  | "ignoreDomEvents"
  | "ignoreSelectors"
  | "environmentUrls"
  | "maxZIndex";

interface AdminSetting {
  /** The setting's name in a reply. */
  name: string;
  /** Admin's screen and field, per version; absent where that version has none. */
  screen: Partial<Record<"4.x" | "5.x", string>>;
  /** What the player uses when the setting is unset, per version, where its source says. */
  unset?: Partial<Record<"4.x" | "5.x", string>>;
  /** What the published value does not show on its own, per version. */
  note?: Partial<Record<"4.x" | "5.x", string>>;
  /** Where the published files hold it, per version. */
  path: Partial<Record<"4.x" | "5.x", string>>;
  read: (evidence: ClientEvidence, version: "4.x" | "5.x") => string[];
}

const configOf = (evidence: ClientEvidence): Rec | undefined => {
  const appData = jsonOf(evidence, "app-data.json");
  return isRec(appData) && isRec(appData.config) ? appData.config : undefined;
};

const at = (root: unknown, ...keys: string[]): unknown =>
  keys.reduce<unknown>(
    (node, key) => (isRec(node) ? node[key] : undefined),
    root,
  );

/**
 * 5.x publishes the application type's preset combined with the
 * application's own (`mergeDomConfig`, dom-config.merge.ts:34-62);
 * Admin's DOM analysis tab shows only the application's own.
 */
const MERGED_5X =
  "Published: the application type's preset combined with this application's own; Admin shows only the application's own";

const ADVANCED_4X =
  "Manage Application → General Settings → Customize → Advanced Options →";

const scalar = (value: unknown): string[] =>
  typeof value === "number" || typeof value === "boolean"
    ? [String(value)]
    : typeof value === "string" && value !== ""
      ? [value]
      : [];

/** A rule tree's conditions, one line each, as Admin lists them. */
function conditionLines(node: unknown): string[] {
  if (!isRec(node)) return [];
  if (node.type === "group") {
    return (Array.isArray(node.children) ? node.children : []).flatMap(
      conditionLines,
    );
  }
  if (node.type !== "condition") return [];
  const left = isRec(node.left) ? node.left : {};
  const right = isRec(node.right) ? node.right : {};
  const value = Array.isArray(right.value)
    ? right.value.map((v) => JSON.stringify(v)).join(", ")
    : JSON.stringify(right.value ?? null);
  return [
    `${String(left.key ?? "?")} ${String(node.operator ?? "?")} ${value}`,
  ];
}

/** The current application's entry in app-urls.json. */
function ownApp(evidence: ClientEvidence): Rec | undefined {
  const id = at(jsonOf(evidence, "app-data.json"), "id");
  return records(jsonOf(evidence, "app-urls.json")).find(
    (app) => String(app.id ?? "") === String(id ?? ""),
  );
}

export const ADMIN_SETTINGS: Record<AdminSettingId, AdminSetting> = {
  waitTime: {
    // constants/workflow.ts:5 (DEFAULT_WORKFLOW_WAIT_TIME); 5 s before 5.2.4.
    unset: { "5.x": "8 s on players from 5.2.4, 5 s on older ones" },
    name: "Workflow wait time",
    screen: {
      "5.x":
        "Application settings → Widget → Preferences → Workflow wait time (in seconds)",
      "4.x": `${ADVANCED_4X} Workflow Failure Wait Time (seconds).`,
    },
    path: {
      "5.x": "app-data.json: config.widgetConfig.workflow.workflowWaitTime",
      "4.x": "app-data.json: config.customConfig.workflowWaitTime",
    },
    read: (evidence, version) =>
      scalar(
        version === "5.x"
          ? at(
              configOf(evidence),
              "widgetConfig",
              "workflow",
              "workflowWaitTime",
            )
          : at(configOf(evidence), "customConfig", "workflowWaitTime"),
      ),
  },
  restrictionPatterns: {
    name: "Restriction patterns",
    screen: {
      "5.x":
        "Application settings → Widget → Preferences → Restriction patterns",
      "4.x":
        "Manage Application → General Settings → Player Restriction Patterns",
    },
    path: {
      "5.x": "app-data.json: config.widgetConfig.restrictionPatterns",
      "4.x": "app-data.json: restrictURLs",
    },
    read: (evidence, version) =>
      version === "5.x"
        ? restrictionPatterns5x(evidence)
        : // An empty entry is kept: it matches every page but is falsy, so once the 4.x player reaches it nothing is restricted (load-4x.ts).
          texts(at(jsonOf(evidence, "app-data.json"), "restrictURLs")).map(
            (p) =>
              p === "" ? "(empty: once reached, nothing is restricted)" : p,
          ),
  },
  debounce: {
    // 5.x dom-change.service.ts:25,75; 4.x dom-tracking.service.ts:94.
    unset: { "5.x": "100 ms", "4.x": "100 ms" },
    note: {
      "5.x": MERGED_5X,
      "4.x":
        "The Client uses it only while the DomChangeDebounce feature flag is on (Admin shows the field only then); otherwise, or at 0, it debounces DOM changes by 100 ms",
    },
    name: "DOM change debounce",
    screen: {
      "5.x":
        "Application settings → Configuration → DOM analysis → DOM change debounce",
      "4.x": `${ADVANCED_4X} DOM Change Debounce`,
    },
    path: {
      "5.x": "app-data.json: config.domConfig.domDebounceTime",
      "4.x": "app-data.json: config.customConfig.domChangeDebounce",
    },
    read: (evidence, version) =>
      scalar(
        version === "5.x"
          ? at(configOf(evidence), "domConfig", "domDebounceTime")
          : at(configOf(evidence), "customConfig", "domChangeDebounce"),
      ),
  },
  ignoreDomEvents: {
    note: { "5.x": MERGED_5X },
    name: "Ignore DOM events",
    screen: {
      "5.x":
        "Application settings → Configuration → DOM analysis → Ignore DOM events",
      "4.x": `${ADVANCED_4X} Ignore DOM events`,
    },
    path: {
      "5.x": "app-data.json: config.domConfig.ignoreDomChangeConditions",
      "4.x": "app-data.json: config.customConfig.ignoreDOMConditions",
    },
    read: (evidence, version) =>
      version === "5.x"
        ? conditionLines(
            at(configOf(evidence), "domConfig", "ignoreDomChangeConditions"),
          )
        : records(
            at(configOf(evidence), "customConfig", "ignoreDOMConditions"),
          ).map(
            (c) =>
              `${String(c.key ?? "?")} ${String(c.relation ?? "?")} ${texts(
                c.value,
              )
                .map((v) => JSON.stringify(v))
                .join(", ")}`,
          ),
  },
  ignoreSelectors: {
    note: { "5.x": MERGED_5X },
    name: "Ignore selector conditions",
    screen: {
      "5.x":
        "Application settings → Configuration → DOM analysis → Ignore selector condition",
    },
    path: {
      "5.x": "app-data.json: config.domConfig.ignoreElementSelectionConditions",
    },
    read: (evidence) =>
      conditionLines(
        at(configOf(evidence), "domConfig", "ignoreElementSelectionConditions"),
      ),
  },
  environmentUrls: {
    name: "Environment URLs",
    screen: {
      "5.x": "Application settings → Configuration → Environments",
      "4.x": "Manage Application → Environments",
    },
    path: {
      "5.x": "app-urls.json: this application's environments[].urls",
      "4.x": "app-urls.json: this application's environments{}.url",
    },
    read: (evidence, version) => {
      const app = ownApp(evidence);
      if (!app) return [];
      const envs = Array.isArray(app.environments)
        ? app.environments
        : isRec(app.environments)
          ? Object.values(app.environments)
          : [];
      return envs.flatMap((env) => {
        if (!isRec(env)) return [];
        const name = text(env.name) ?? "?";
        const urls = version === "5.x" ? texts(env.urls) : texts([env.url]);
        return urls.map((url) => `${name}: ${url}`);
      });
    },
  },
  maxZIndex: {
    name: "Max Z-Index",
    screen: {
      "4.x": `${ADVANCED_4X} Max Z-Index`,
    },
    path: { "4.x": "app-data.json: config.customConfig.zindex" },
    read: (evidence) =>
      scalar(at(configOf(evidence), "customConfig", "zindex")),
  },
};

/** The words that name each setting in a question, longest first within each. */
const SETTING_WORDS: [AdminSettingId, RegExp][] = [
  // A step's own wait is its optional timeout, not this setting.
  ["waitTime", /^(?:workflow\s+)?wait(?:\s*time)?$/],
  [
    "restrictionPatterns",
    /^(?:widget\s+)?restriction(?:\s+(?:patterns?|urls?|rules?))?$/,
  ],
  ["debounce", /^(?:dom(?:\s+change)?\s+)?debounce(?:\s+time)?$/],
  ["ignoreDomEvents", /^ignore\s+dom(?:\s+(?:events?|conditions?|changes?))?$/],
  ["ignoreSelectors", /^ignore\s+selectors?(?:\s+conditions?)?$/],
  ["environmentUrls", /^(?:environment|env|app|application)\s+urls?$/],
  ["maxZIndex", /^(?:max(?:imum)?\s+)?z[-\s]?index$/],
];

/** The setting a phrase names ("the workflow wait time setting"), or undefined. */
export function adminSettingNamed(phrase: string): AdminSettingId | undefined {
  const core = phrase
    .toLowerCase()
    .replace(/^(?:the|our|my|this\s+(?:app|application)'s|this)\s+/, "")
    .replace(
      /\s+(?:in|on|from|for)\s+(?:admin|apty|this\s+(?:app|application|tenant))$/,
      "",
    )
    .replace(/\s+(?:setting|settings|value|values|config(?:uration)?)$/, "")
    .trim();
  return SETTING_WORDS.find(([, words]) => words.test(core))?.[0];
}
