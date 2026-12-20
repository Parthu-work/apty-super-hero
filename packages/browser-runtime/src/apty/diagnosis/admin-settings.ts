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
  /**
   * 5.x publishes the application type's preset combined with the
   * application's own (`mergeDomConfig`, dom-config.merge.ts:34-62);
   * Admin's DOM analysis tab shows only the application's own.
   */
  merged?: true;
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
    name: "Workflow wait time",
    screen: {
      "5.x":
        "Application settings → Widget → Preferences → Workflow wait time (in seconds)",
    },
    path: {
      "5.x": "app-data.json: config.widgetConfig.workflow.workflowWaitTime",
    },
    read: (evidence) =>
      scalar(
        at(configOf(evidence), "widgetConfig", "workflow", "workflowWaitTime"),
      ),
  },
  restrictionPatterns: {
    name: "Restriction patterns",
    screen: {
      "5.x":
        "Application settings → Widget → Preferences → Restriction patterns",
    },
    path: { "5.x": "app-data.json: config.widgetConfig.restrictionPatterns" },
    read: restrictionPatterns5x,
  },
  debounce: {
    merged: true,
    name: "DOM change debounce",
    screen: {
      "5.x":
        "Application settings → Configuration → DOM analysis → DOM change debounce",
    },
    path: { "5.x": "app-data.json: config.domConfig.domDebounceTime" },
    read: (evidence) =>
      scalar(at(configOf(evidence), "domConfig", "domDebounceTime")),
  },
  ignoreDomEvents: {
    merged: true,
    name: "Ignore DOM events",
    screen: {
      "5.x":
        "Application settings → Configuration → DOM analysis → Ignore DOM events",
      "4.x":
        "Manage Application → General Settings → Customize → Advanced Options → Ignore DOM events",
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
    merged: true,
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
      "4.x":
        "Manage Application → General Settings → Customize → Advanced Options → Max Z-Index",
    },
    path: { "4.x": "app-data.json: config.customConfig.zindex" },
    read: (evidence) =>
      scalar(at(configOf(evidence), "customConfig", "zindex")),
  },
};

/** The words that name each setting in a question, longest first within each. */
const SETTING_WORDS: [AdminSettingId, RegExp][] = [
  ["waitTime", /^(?:(?:workflow|step)\s+)?wait(?:\s*time)?$/],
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
