/**
 * What stops the 5.x player from starting at all (SE flow WP8, Load group),
 * from the application's own files. Only files the check read give a row.
 *
 * apty-dap @3f3adba, `packages/apps/player/src/main-content-script/` unless
 * marked `libs/`:
 * - `app-data.json` falls back to `null` and the player throws "No
 *   application found" (`cdn/cdn.service.ts:181-185`;
 *   `libs/shared/cdn-api/src/application-environment-files.ts:251-256`);
 * - `application-locales.json` falls back to `[]`; disabled rows are
 *   dropped, as are rows that fail their schema, and with none left the
 *   player throws "No language found"
 *   (`cdn.service.ts:208-226`, `locale/locale.service.ts:30-54`);
 * - the language's strings, the root file `locales/{code}.json`, fall back
 *   to `null` and the player throws "No locale resources found"
 *   (`cdn.service.ts:577-586`; `libs/shared/cdn-api/src/application-environment-files.ts:265-269`);
 * - `defaultThemeId` must be a theme in `theme.json` or the root
 *   `themes/default-themes.json`, else "No Default Theme available"
 *   (`themes/themes.service.ts:36`,
 *   `libs/client/tool-items-schema/src/mappers/theme.mapper.ts:27-31`).
 * Root files are read only from sources that can reach them (the content
 * CDN, a pinned case); unread, the language row stays as the
 * application's file says and a theme outside `theme.json` is "?".
 */

import { releaseOfEnvironment } from "../probes/player-release.js";
import { card5x } from "./cards-5x.js";
import type { Finding } from "./check-group.js";
import { defaultLanguage } from "./list-5x.js";
import {
  fileOf,
  isRec,
  jsonOf,
  makeGate,
  notThere,
  type Rec,
  records,
  text,
} from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import type { Group5x } from "./steps-5x.js";
import { DEFAULT_THEMES, defaultThemeIdOf } from "./theme-5x.js";
import type { Cause, ClientEvidence, GateResult, LoadedFile } from "./types.js";

const gate = (
  id: GateResult["id"],
  status: GateResult["status"],
  ruleId: GateResult["ruleId"],
  reason: GateResult["reason"],
  detail: string,
  params: GateResult["params"] = {},
) => makeGate(card5x(ruleId), id, status, ruleId, reason, detail, params);

const cause = (
  ruleId: Cause["ruleId"],
  params: Cause["params"],
  summary: string,
  fix: string,
  evidence: string[],
): Cause => ({
  ruleId,
  cardPageId: card5x(ruleId),
  params,
  summary,
  fix,
  evidence,
});

const LOCALE_CODE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/;

const localeFile = (evidence: ClientEvidence) => {
  const code = defaultLanguage(evidence);
  return code && LOCALE_CODE.test(code) ? `locales/${code}.json` : undefined;
};

export const defaultThemeId = (evidence: ClientEvidence) => {
  const appData = fileOf(evidence, "app-data.json");
  return appData.status === "ok" ? defaultThemeIdOf(appData.json) : undefined;
};

export const inThemes = (file: LoadedFile, themeId: string) =>
  records(file.json).some((t) => t.id === themeId);

/**
 * The root files the Load rows need once the application's own files are
 * read: the default language's strings, and Apty's built-in themes when the
 * default theme is not in `theme.json`.
 */
export function rootFiles5x(evidence: ClientEvidence): string[] {
  const locale = localeFile(evidence);
  const themeId = defaultThemeId(evidence);
  const themes = fileOf(evidence, "theme.json");
  const outsideApp =
    themeId !== undefined &&
    (themes.status === "ok" || themes.status === "empty") &&
    !inThemes(themes, themeId);
  return [...(locale ? [locale] : []), ...(outsideApp ? [DEFAULT_THEMES] : [])];
}

/**
 * C-1 (`libs/client/studio-components/src/helpers/player-version.helpers.ts:3-9`):
 * a player before 5.2.2 rejects a whole published file holding a value it
 * does not know, `EVERY_TIME` (auto-trigger frequency) or `CUSTOM_SCRIPT`
 * (an action): one such value hides every workflow, launcher or step the
 * file holds.
 */
const NEW_VALUES = new Set(["EVERY_TIME", "CUSTOM_SCRIPT"]);
const MIN_RELEASE = [5, 2, 2];

function newValuesIn(value: unknown, found: Set<string>): Set<string> {
  if (typeof value === "string") {
    if (NEW_VALUES.has(value)) found.add(value);
  } else if (Array.isArray(value)) {
    for (const v of value) newValuesIn(v, found);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) newValuesIn(v, found);
  }
  return found;
}

/** Whether `release` ("5.2.1", "5.2.1.3") is before 5.2.2; undefined when it is not a release number. @internal */
export function before522(release: string): boolean | undefined {
  if (!/^\d+\.\d+\.\d+(\.\d+)?$/.test(release)) return undefined;
  const parts = release.split(".").map(Number);
  for (const [i, min] of MIN_RELEASE.entries()) {
    const part = parts[i] ?? 0;
    if (part !== min) return part < min;
  }
  return false;
}

/**
 * The page's release, else, on an Injected page of this tab, the one the
 * snippet loads for the environment: a self-hosted snippet names none in
 * its URLs (A-28).
 */
function releaseOf(evidence: ClientEvidence): string | undefined {
  if (evidence.playerRelease) return evidence.playerRelease;
  const env = evidence.envId?.replace(/^env-/, "");
  if (!env || evidence.fromReplay || !evidence.presence?.injected) {
    return undefined;
  }
  return releaseOfEnvironment(jsonOf(evidence, "app-urls.json"), env);
}

function playerVersionRow(
  evidence: ClientEvidence,
  gates: GateResult[],
  causes: Cause[],
) {
  const files = Object.values(evidence.files)
    .filter((f) => f.status === "ok")
    .map((f) => ({ name: f.name, values: [...newValuesIn(f.json, new Set())] }))
    .filter((f) => f.values.length > 0);
  if (files.length === 0) return;
  const names = files.map((f) => f.name).join(", ");
  const evidenceLines = files.map((f) => `${f.name}: ${f.values.join(", ")}`);
  const release = releaseOf(evidence);
  const old = release ? before522(release) : undefined;
  if (old === false) return;
  if (old === undefined) {
    gates.push(
      gate(
        "load-player-version",
        "unknown",
        "LD5-C-1",
        "oldPlayerVersionUnknown",
        `${names} use values players before 5.2.2 reject with the whole file. The player's release is not known.`,
        { files: names },
      ),
    );
    return;
  }
  const summary = `This page runs player ${release}, which rejects all of ${names}: they hold values players before 5.2.2 do not know (EVERY_TIME, CUSTOM_SCRIPT), so everything in those files is missing.`;
  gates.push(
    gate(
      "load-player-version",
      "fail",
      "LD5-C-1",
      "oldPlayerDropsFiles",
      summary,
      { files: names, release: release ?? "" },
    ),
  );
  causes.push(
    cause(
      "LD5-C-1",
      { files: names, release: release ?? "" },
      summary,
      "Update the player to 5.2.2 or later (republish the extension through GPO, or pin a newer version for the injected environments), or remove those values from the content and publish.",
      [`player release: ${release}`, ...evidenceLines],
    ),
  );
}

/**
 * C-8 and C-9: the player on the page. No widget host and no window-script
 * in Extension mode means the Client's content scripts did not run here;
 * two hosts mean two Client builds inject (content scripts, `wxt.config.ts:59-84`); a
 * widget without window-script means the player has fallen back for good
 * to its isolated world, where page window variables read `undefined`
 * (`messaging/window-ipc.service.ts:27-33,105-134`). With a full
 * resource-timing buffer a missing script is not proof, so the row is "?".
 */
function presenceRow(
  evidence: ClientEvidence,
  gates: GateResult[],
  causes: Cause[],
) {
  const p = evidence.presence;
  // A pinned case replays another page's files: this tab proves nothing about it.
  if (!p || evidence.fromReplay) return;
  if (p.widgetHosts >= 2) {
    const summary = p.injected
      ? `This page has ${p.widgetHosts} Apty widgets: the site loads the Injected player, and a second one runs beside it (the Apty Client extension, or the snippet added twice).`
      : `This page has ${p.widgetHosts} Apty widgets: two builds of the Apty Client inject into it (for example the store build and a dev build).`;
    gates.push(
      gate("load-player-presence", "fail", "LD5-C-8", "playerTwice", summary, {
        count: String(p.widgetHosts),
      }),
    );
    causes.push(
      cause(
        "LD5-C-8",
        { variant: p.injected ? "twoInjected" : "two" },
        summary,
        p.injected
          ? "Keep one of them: turn off the Apty Client in chrome://extensions, or remove the extra Apty snippet from the site, then reload the page."
          : "Keep one Apty Client enabled in chrome://extensions, then reload the page.",
        [`<apty-widget> elements: ${p.widgetHosts}`],
      ),
    );
    return;
  }
  if (p.injected || p.windowScript) return;
  if (p.resourceBufferFull) {
    gates.push(
      gate(
        "load-player-presence",
        "unknown",
        "LD5-C-8",
        "presenceUnsure",
        "The page's resource list is full, so whether the Client's window-script.js loaded cannot be told.",
      ),
    );
    return;
  }
  if (p.widgetHosts === 0) {
    // Files from the Client's record or the page's capture mean the player
    // ran in this tab, so "no player" would contradict them.
    if (!evidence.fromCdn) return;
    if (p.clientInstalled) {
      // A-23: a build's content scripts match only the environment URLs it was built with (asset-downloads.service.ts:300-303@42f03ec6).
      const summary =
        "The Apty Client is installed and enabled, but it did not run on this page. A Client build runs only on the sites the tenant's environments listed when it was built, so a site added since is not one of them; its site access may also be \u201con click\u201d.";
      gates.push(
        gate(
          "load-player-presence",
          "fail",
          "LD5-C-8",
          "playerAbsent",
          summary,
          { variant: "notListed" },
        ),
      );
      causes.push(
        cause(
          "LD5-C-8",
          { variant: "notListed" },
          summary,
          "Check that an environment's URLs in Admin cover this page, then republish the Apty Client and roll the new build out; or set its site access to \u201cOn all sites\u201d in chrome://extensions.",
          [
            "<apty-widget> elements: 0",
            "window-script.js: not loaded",
            "Apty Client: installed and enabled",
          ],
        ),
      );
      return;
    }
    const summary =
      "No Apty player runs on this page: the Apty Client's scripts did not load here. Its site access may be \u201con click\u201d, a policy may block it, the page may be a file:// URL, or the extension was updated and the page not reloaded.";
    gates.push(
      gate("load-player-presence", "fail", "LD5-C-8", "playerAbsent", summary),
    );
    causes.push(
      cause(
        "LD5-C-8",
        {},
        summary,
        "Reload the page; if it stays, check the Apty Client's site access in chrome://extensions (\u201cOn all sites\u201d) and that it is enabled.",
        ["<apty-widget> elements: 0", "window-script.js: not loaded"],
      ),
    );
    return;
  }
  const summary =
    "The widget is on the page but the Client's window-script.js is not, so the player reads page window variables and the external user ID as undefined: window-variable rules fail and the Apty ID is used.";
  gates.push(
    gate(
      "load-player-presence",
      "fail",
      "LD5-C-9",
      "windowScriptDead",
      summary,
    ),
  );
  causes.push(
    cause(
      "LD5-C-9",
      {},
      summary,
      "Reload the page. If it stays, the page blocks the Client's window script; report it to Apty with this case.",
      ["<apty-widget> elements: 1", "window-script.js: not loaded"],
    ),
  );
}

/**
 * C-8 as a row beside the widget check. That the player is absent is not
 * said when the check already found why it cannot start here.
 */
export function presenceFinding5x(
  evidence: ClientEvidence,
  explained: boolean,
): Finding | undefined {
  const gates: GateResult[] = [];
  const causes: Cause[] = [];
  presenceRow(evidence, gates, causes);
  const [found] = gates;
  if (found?.ruleId !== "LD5-C-8") return undefined;
  const [why] = causes;
  const variant = why?.params.variant;
  if (explained && !String(variant).startsWith("two")) return undefined;
  return {
    ruleId: "LD5-C-8",
    condition: "C-8/seen",
    group: "Load",
    subject: "player-presence",
    label: "One Apty player runs on this page",
    status: found.status === "fail" ? "fail" : "unknown",
    source: "page",
    reason: why?.summary ?? found.detail,
    ...(why ? { fix: why.fix, evidence: why.evidence } : {}),
    ...(typeof variant === "string" ? { variant } : {}),
  };
}

/** Files the player reads above the environment: the tenant's, the application's, and root files (a path). */
const ABOVE_ENVIRONMENT = new Set([
  "app-urls.json",
  "content-config.json",
  "app-data.json",
  "application-locales.json",
]);

/**
 * W5-78: the player reads the application's files from `tenant-<t>/app-<a>/`
 * and every other content file from `tenant-<t>/app-<a>/env-<e>/`
 * (apty-dap @3f3adba `libs/shared/cdn-api/src/cdn-path.builder.ts:25-31`,
 * `path.ts:30-40`, `cdn-reader-api.ts:58-71`). With app-data.json read,
 * the tenant and application are right; when every environment file the
 * case read is not published, nothing is published at that environment
 * path, so the environment ID is the one to check.
 */
export function environmentUnpublished5x(
  evidence: ClientEvidence,
): { gate: GateResult; cause: Cause } | undefined {
  if (fileOf(evidence, "app-data.json").status !== "ok") return undefined;
  const files = Object.values(evidence.files).filter(
    (f) => !f.name.includes("/") && !ABOVE_ENVIRONMENT.has(f.name),
  );
  if (files.length < 2 || !files.every(notThere)) return undefined;
  const env = evidence.envId?.replace(/^env-/, "") ?? "?";
  const given = Boolean(evidence.idsGiven || evidence.fromReplay);
  const names = files.map((f) => f.name).join(", ");
  const summary = given
    ? `Nothing is published for environment ${env}, the one given for this case: ${names} are all not published (404) while app-data.json loads. A typed Environment ID may belong to another application, or to an environment never published.`
    : `Nothing is published for environment ${env}, the one matched from the page's address: ${names} are all not published (404) while app-data.json loads.`;
  const params = { env, ...(given ? { variant: "given" } : {}) };
  return {
    gate: gate(
      "load-environment",
      "fail",
      "LD5-04",
      "envNothingPublished",
      summary,
      params,
    ),
    cause: cause(
      "LD5-04",
      params,
      summary,
      given
        ? "Check the Environment ID against the application's environments in Admin, or clear it so the page's address picks the environment, then run the checks again. If it is right, publish to that environment."
        : "In Admin, publish the content to this environment, or check that the page's address matches the environment it should.",
      files.map((f) => `${f.name}: HTTP 404`),
    ),
  };
}

/** The sections every 5.x release requires in a language's strings (`libs/shared/contracts/src/dap/locale/locale.schema.ts:231-249`@7136bd44; the ones all six releases read share). */
const STRING_SECTIONS = [
  "widgetWheelOptions",
  "aiAssistant",
  "reminders",
  "configurations",
  "helpLibrary",
  "buttons",
  "validations",
  "workflows",
  "emptyWidget",
  "toolNames",
  "needHelp",
  "checklists",
];

/** Why the player reads the language's strings as none, when the file shows it. */
function stringsFault(
  file: LoadedFile,
): { variant: string; what: string } | undefined {
  if (notThere(file)) {
    return { variant: "strings", what: "are not published" };
  }
  if (file.status === "unparsable") {
    return { variant: "stringsBroken", what: "are not valid JSON" };
  }
  if (file.status !== "ok" && file.status !== "empty") return undefined;
  const missing = isRec(file.json)
    ? STRING_SECTIONS.filter((key) => !isRec((file.json as Rec)[key]))
    : STRING_SECTIONS;
  const [first] = missing;
  return first
    ? { variant: "stringsPartial", what: `have no "${first}" section` }
    : undefined;
}

function localeRows(
  evidence: ClientEvidence,
  gates: GateResult[],
  causes: Cause[],
) {
  const locales = fileOf(evidence, "application-locales.json");
  const stops = (
    reason: GateResult["reason"],
    params: GateResult["params"],
    summary: string,
    fix: string,
    seen: string,
  ) => {
    gates.push(gate("load-locales", "fail", "LD5-03", reason, summary, params));
    causes.push(cause("LD5-03", params ?? {}, summary, fix, [seen]));
  };
  const unread = (file: LoadedFile, error: string) =>
    gates.push(
      gate(
        "load-locales",
        "unknown",
        "LD5-03",
        "localesUnread",
        `The content host answered HTTP ${file.httpStatus} for ${file.name}. If the player gets the same, it stops (“${error}”) and shows nothing.`,
        { file: file.name, httpStatus: String(file.httpStatus) },
      ),
    );
  if (locales.status === "ok" || locales.status === "empty") {
    const rows = records(locales.json);
    const kept = keptRows(locales);
    const enabled = kept.filter((l) => l.enabled === true);
    const strings = localeFile(evidence);
    const stringsFile = strings ? fileOf(evidence, strings) : undefined;
    const fault = stringsFile && stringsFault(stringsFile);
    const [drop] = locales.dropped ?? [];
    if (enabled.length > 0 && strings && fault) {
      stops(
        fault.variant === "strings"
          ? "localeStringsMissing"
          : "localeStringsBroken",
        { variant: fault.variant, file: strings, what: fault.what },
        `The default language's player strings (${strings}) ${fault.what}, so the player stops (“No locale resources found”) and shows nothing.`,
        "Ask Apty to publish the language's player strings to the content CDN, or set a default language that has them, then reload the page.",
        fault.variant === "strings"
          ? `${strings}: HTTP 404`
          : `${strings}: the strings ${fault.what}`,
      );
    } else if (enabled.length > 0 && defaultLanguage(evidence) === undefined) {
      stops(
        "localeNoCode",
        { variant: "noCode" },
        "The default language in application-locales.json has no code, so the player finds no strings for it, stops (“No locale resources found”) and shows nothing.",
        "In Admin, add the language to the application again and publish.",
        "application-locales.json: localeCode is blank",
      );
    } else if (stringsFile?.status === "http_error") {
      unread(stringsFile, "No locale resources found");
    } else if (enabled.length > 0) {
      gates.push(
        gate(
          "load-locales",
          "pass",
          "LD5-03",
          "localesEnabled",
          `${enabled.length} enabled language(s).`,
          {
            languages: enabled.map((l) => text(l.localeCode) ?? "?").join(", "),
          },
        ),
      );
    } else if (drop && kept.length === 0) {
      const what = `${drop.field} ${drop.reason}`;
      stops(
        "localesDropped",
        { variant: "dropped", what },
        `The player drops every language in application-locales.json (${what}), so it has none and stops (“No language found”).`,
        "In Admin, save the application's languages again and publish.",
        `application-locales.json item ${drop.index + 1}: ${what}`,
      );
    } else {
      stops(
        "localesNoneEnabled",
        {},
        "The application has no enabled language in application-locales.json, so the player stops (“No language found”) and shows nothing.",
        "In Admin, enable at least one language for the application and publish.",
        `application-locales.json: ${rows.length} rows, none enabled`,
      );
    }
  } else if (notThere(locales)) {
    stops(
      "localesMissing",
      { variant: "missing" },
      "application-locales.json is not published, so the player has no language and stops (“No language found”).",
      "In Admin, check the application's languages and publish again.",
      "application-locales.json: HTTP 404",
    );
  } else if (locales.status === "unparsable") {
    stops(
      "localesBroken",
      { variant: "broken" },
      "application-locales.json is not valid JSON, so the player has no language and stops (“No language found”).",
      "In Admin, publish the application's languages again, then reload the page.",
      "application-locales.json: not JSON",
    );
  } else if (locales.status === "http_error") {
    unread(locales, "No language found");
  }
}

/** The Load rows for a 5.x application, with their causes. */
export function loadGroup5x(evidence: ClientEvidence): Group5x {
  const gates: GateResult[] = [];
  const causes: Cause[] = [];

  const appData = fileOf(evidence, "app-data.json");
  if (notThere(appData)) {
    const summary =
      "app-data.json is not published for this application, so the player stops (“No application found”) and shows nothing.";
    gates.push(
      gate("load-app-data", "fail", "LD5-01", "appDataMissing", summary),
    );
    causes.push(
      cause(
        "LD5-01",
        {},
        summary,
        "Publish the application from Admin, then reload the page.",
        ["app-data.json: HTTP 404"],
      ),
    );
  }

  localeRows(evidence, gates, causes);

  const themes = fileOf(evidence, "theme.json");
  const themeId = defaultThemeId(evidence);
  if (themeId && (themes.status === "ok" || themes.status === "empty")) {
    const builtIn = fileOf(evidence, DEFAULT_THEMES);
    if (inThemes(themes, themeId)) {
      gates.push(
        gate(
          "load-theme",
          "pass",
          "LD5-02",
          "themeFound",
          "The default theme is in theme.json.",
        ),
      );
    } else if (builtIn.status === "ok" && inThemes(builtIn, themeId)) {
      gates.push(
        gate(
          "load-theme",
          "pass",
          "LD5-02",
          "themeSystem",
          "The default theme is one of Apty's built-in themes.",
        ),
      );
    } else if (builtIn.status === "ok" || builtIn.status === "empty") {
      const summary =
        "The application's default theme is in neither theme.json nor Apty's built-in themes, so the player stops (“No Default Theme available”) and shows nothing.";
      gates.push(
        gate("load-theme", "fail", "LD5-02", "themeMissing", summary, {
          themeId,
        }),
      );
      causes.push(
        cause(
          "LD5-02",
          { themeId },
          summary,
          "In Admin, set the application's default theme to an existing theme and publish.",
          [
            `app-data.json: defaultThemeId ${themeId}`,
            `theme.json: ${records(themes.json).length} themes, not this one`,
            `${DEFAULT_THEMES}: ${records(builtIn.json).length} themes, not this one`,
          ],
        ),
      );
    } else {
      gates.push(
        gate(
          "load-theme",
          "unknown",
          "LD5-02",
          "themeNotInApp",
          "The default theme is not in theme.json. It must be one of Apty's built-in themes (themes/default-themes.json, not read), or the player stops (“No Default Theme available”).",
        ),
      );
    }
  }
  presenceRow(evidence, gates, causes);
  playerVersionRow(evidence, gates, causes);
  return { gates, causes };
}
