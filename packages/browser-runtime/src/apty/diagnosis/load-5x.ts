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
 *   dropped, and with none left the player throws "No language found"
 *   (`cdn.service.ts:208-226`, `locale/locale.service.ts:30-54`);
 * - `properties.defaultThemeId` must be a theme in `theme.json` or the root
 *   `themes/default-themes.json`, else "No Default Theme available"
 *   (`themes/themes.service.ts:36`,
 *   `libs/client/tool-items-schema/src/mappers/theme.mapper.ts:27-31`). The
 *   root file is not read here, so a theme missing from `theme.json` is "?".
 */

import { fileOf, makeGate, type Rec, records, text } from "./pack-kit.js";
import type { Group5x } from "./steps-5x.js";
import type { Cause, ClientEvidence, GateResult, LoadedFile } from "./types.js";

const CARD_PAGE_ID = "1496842241";

const notPublished = (file: LoadedFile) =>
  file.status === "http_error" && file.httpStatus === 404;

const gate = (
  id: GateResult["id"],
  status: GateResult["status"],
  ruleId: GateResult["ruleId"],
  reason: GateResult["reason"],
  detail: string,
  params: GateResult["params"] = {},
) => makeGate(CARD_PAGE_ID, id, status, ruleId, reason, detail, params);

const cause = (
  ruleId: Cause["ruleId"],
  params: Cause["params"],
  summary: string,
  fix: string,
  evidence: string[],
): Cause => ({
  ruleId,
  cardPageId: CARD_PAGE_ID,
  params,
  summary,
  fix,
  evidence,
});

/** The Load rows for a 5.x application, with their causes. */
export function loadGroup5x(evidence: ClientEvidence): Group5x {
  const gates: GateResult[] = [];
  const causes: Cause[] = [];

  const appData = fileOf(evidence, "app-data.json");
  if (notPublished(appData)) {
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

  const locales = fileOf(evidence, "application-locales.json");
  if (locales.status === "ok" || locales.status === "empty") {
    const enabled = records(locales.json).filter((l) => l.enabled === true);
    if (enabled.length > 0) {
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
    } else {
      const summary =
        "The application has no enabled language in application-locales.json, so the player stops (“No language found”) and shows nothing.";
      gates.push(
        gate("load-locales", "fail", "LD5-03", "localesNoneEnabled", summary),
      );
      causes.push(
        cause(
          "LD5-03",
          {},
          summary,
          "In Admin, enable at least one language for the application and publish.",
          [
            `application-locales.json: ${records(locales.json).length} rows, none enabled`,
          ],
        ),
      );
    }
  } else if (notPublished(locales)) {
    const summary =
      "application-locales.json is not published, so the player has no language and stops (“No language found”).";
    gates.push(
      gate("load-locales", "fail", "LD5-03", "localesMissing", summary),
    );
    causes.push(
      cause(
        "LD5-03",
        { variant: "missing" },
        summary,
        "In Admin, check the application's languages and publish again.",
        ["application-locales.json: HTTP 404"],
      ),
    );
  }

  const themes = fileOf(evidence, "theme.json");
  const themeId = text(
    (
      (appData.status === "ok" ? (appData.json as Rec | undefined) : undefined)
        ?.properties as Rec | undefined
    )?.defaultThemeId,
  );
  if (themeId && (themes.status === "ok" || themes.status === "empty")) {
    const found = records(themes.json).some((t) => t.id === themeId);
    gates.push(
      found
        ? gate(
            "load-theme",
            "pass",
            "LD5-02",
            "themeFound",
            "The default theme is in theme.json.",
          )
        : gate(
            "load-theme",
            "unknown",
            "LD5-02",
            "themeNotInApp",
            "The default theme is not in theme.json. It must be one of Apty's system themes (themes/default-themes.json, not read here), or the player stops (“No Default Theme available”).",
          ),
    );
  }
  return { gates, causes };
}
