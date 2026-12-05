# Schema-drop mirrors: parity with the players (SE flow WP4)

The Agent's mirrors (`packages/agent-core/src/apty/schema-mirror/`) say why
the player drops a content item or reads a whole file as empty. They are
written in the Agent, never imported from Apty. Each row names the Apty line
the check mirrors, at the pinned commits: apty-dap `3f3adba`, apty-assist
`bbb4cbc`. Paths are under apty-dap `packages/libs/` unless marked 4.x.

## How the 5.x player reads

| Rule | Mirrored as | Apty line |
|---|---|---|
| A list file is parsed item by item; an item that fails is dropped, the rest kept | `mirror5x` per-item files | `shared/axios-client/src/axios-client.ts:116-140`; `shared/cdn-api/src/cdn-reader-api.ts:48-56` |
| A non-list payload falls back to `[]` | `wholeFileRejected: not a list` | `axios-client.ts:121-124` (`z.array(z.unknown())`) |
| Step files are parsed whole: one bad step, the workflow has no steps | `stepsFile` | `cdn-reader-api.ts:73-84` (`getWorkflowFlowSteps`, `getWithFallback`) |
| `app-urls.json` is parsed whole | `appUrlsFile` | `cdn-reader-api.ts:100-109` |
| `app-data.json`, `users/{id}.json` are parsed whole | `appDataFile`, `userPreferenceFile` | `cdn-reader-api.ts:50-56,86-98,127-134`; `application-environment-files.ts` `APPLICATION_FILES_CONFIG`, `IRREGULAR_APPLICATION_FILES_CONFIG` |
| `content-config.json` is parsed whole | `contentConfigFile` | `cdn-api/src/types/content-config.ts` (`ContentConfigSchema`) |
| A `{status: 404}` body is "not published", not a fault | the loader's `isNotFoundBody` | `axios-client.ts:45-54` |
| `tooltip.json`, `launcher.json`, `validation.json`, `validation-disable-element.json` and `popup.json` are parsed item by item (Phase 2) | `mirror5x` per-item files | `shared/cdn-api/src/application-environment-files.ts:174-179,187,194,198`; `cdn-reader-api.ts:48-56` |
| `announcement.json`, `checklist.json`, `knowledge-content.json`, `tag.json`, `labels.json`, `theme.json` and `smart-canvas-template.json` are parsed item by item; `most-used-content.json` whole (Phase 3) | `mirror5x` per-item / whole files | `shared/cdn-api/src/application-environment-files.ts:165-201` |

## 5.x causes

| Cause | Check | Apty line |
|---|---|---|
| `id` or `sourceId` is not a UUID | `uuid` | `shared/contracts/src/api.schema.ts:88-90`; `dap/workflow/workflow.schema.ts:50` |
| A missing or non-boolean flag (`enableSuccess`, `hideFromWidget`, …) | `bool` | `workflow.schema.ts:52-72` |
| `order` outside 1–9999 | `orderingRank` | `dap/common.schema.ts:55-62` |
| A blank workflow `locales[].name` | `name` | `workflow.schema.ts:33`; `common.schema.ts:98-103` |
| Empty success or feedback HTML | `html` (`hasNonEmptyHTMLContent`) | `workflow.schema.ts:35-42`; `shared/core/src/utilities/smart-canvas-utils.ts:192-198` |
| The visibility pair mismatched | `visibilityPair` | `dap/tool/tool.schema.ts:7-21,42-46` |
| The auto-trigger trio mismatched (any frequency passes: it falls back to ONCE) | `autoTriggerTrio` | `tool.schema.ts:23-40,55-59`; `shared/core/src/types/rules.ts:22` |
| A bad `stepsAutoTrigger` item | `STEP_AUTO_TRIGGER` | `workflow.schema.ts:150-169,178` |
| A non-UUID `themeId` or `popupSourceId` | `nullable(uuid)` | `workflow.schema.ts:51,71` |
| Missing audit fields | `AUDIT` | `api.schema.ts:104-109` |
| A step `order` below 0 | `STEP_BASE.order` | `dap/workflow/workflow-step.schema.ts:120` |
| A step `optionalTimeOut` below 1 | `STEP_BASE.optionalTimeOut` | `workflow-step.schema.ts:131` |
| An empty `advanceOn` | `STEP_BASE.advanceOn` | `workflow-step.schema.ts:136` |
| Empty step HTML | `stepLocale` | `workflow-step.schema.ts:61-64` |
| A bad `splitStep` (a jump needs UUIDs; an end needs both blank) | `splitStep` | `workflow-step.schema.ts:32-54` |
| An unknown `stepType` | `stepItem` | `workflow-step.schema.ts:209-214` (`discriminatedUnion`) |
| A missing step `screenshotConfig` (null passes) | `STEP_BASE.screenshotConfig` | `workflow-step.schema.ts:218` |
| A segment with blank conditions, or a non-UUID linked ID | `segmentItem` | `dap/segment/segment.schema.ts:55-74` |
| A rule without its element pool | `ruleItem` | `dap/rule/rule.schema.ts:16-20,44-48,140-146` |
| An app-urls environment with a non-URL pattern, a blank name, or a half-set visibility pair | `APP_URL_ENVIRONMENT` | `shared/contracts/src/accounts/application/application.schema.ts:81-92,111-114,279-282` |
| An application locale missing a flag | `applicationLocaleItem` | `dap/application-locale/application-locale.schema.ts:17-30` |
| A user's file without favorites, progress or reminders | `userPreferenceFile` | `client/tool-items-schema/src/schemas/user-preference.schema.ts:106-110` |
| A tooltip with one blank `locales[].contentHTML` (dropped in every language, T5-01) | `tooltipItem` (`html`) | `dap/tooltip/tooltip.schema.ts:35-42` |
| A tooltip name blank or over 255 characters (the read schema keeps `nameSchema`) | `tooltipItem` (`name`) | `tooltip.schema.ts:46,80` |
| A missing tooltip flag (`enableAutoPilot`, `isAiRecommended`, `autoPosition`) or a non-number `autoPilotDelay` | `tooltipItem` | `tooltip.schema.ts:44-66` |
| A tool's `element` that is not the element shape (selectors as text, frame and shadow paths as lists, `elementDefinition` with a rect) | `toolElement` / `ELEMENT` | `dap/element-identification/element.schema.ts:9-60`; `shared/core/src/types/shapes.ts:3-8` |
| A tool's `screenshotConfig` missing or malformed (null fails, unlike a step's) | `SCREENSHOT` | `dap/common.schema.ts:146-159` |
| A `publish` entry without a UUID `environmentId` | `PUBLISH` | `dap/tool/tool.schema.ts:74-85` |
| `toolType` not the file's own type, or a non-UUID `applicationId` | `literal`, `uuid` | `tooltip.schema.ts:84-85`; `launcher.schema.ts:147-148`; `validation.schema.ts:181-182` |
| A launcher action the player cannot read: an unknown `launcherType`, a blank or non-UUID `toolId` / `stepId`, a blank custom script (L5-06) | `launcherAction` | `dap/launcher/launcher.schema.ts:43-47`; `shared/core/src/types/launcher.ts:5-59` |
| A launcher `locales` row without its `locale` | `launcherItem` | `launcher.schema.ts:33-41` |
| A validation without `isRequiredValidator` (null passes), a defaulted flag set to null, or a non-whole length bound | `validationItem` (`nullable(bool)`, `optional(bool)`, `int`) | `dap/validation/validation.schema.ts:48-55` |
| A validation's inline disable group with no elements, a blank name, or an element without its UUID | `DISABLE_GROUP` | `dap/validation-disable-element/validation-disable-element.schema.ts:7-13`; `validation.schema.ts:195` |
| A `validation-disable-element.json` group without its UUID or audit fields | `disableGroupItem` | `validation-disable-element.schema.ts:17-19` |
| A popup without a definition, translations, `isTemplate` or a valid name | `popupItem` | `dap/popup/popup.schema.ts:18-23,46-58` |
| An announcement button the player cannot read: a blank `label`, a non-UUID `id`, an unknown `actionType`, a launch button without a UUID `toolId` (and `stepId` for a step), a blank custom script; style, alignment and `displayAs` fall back | `canvasCta` | `shared/core/src/types/smart-canvas.ts:33-80` |
| An announcement canvas row, column or image without its numbers, or `contentHTML` that is not text | `CANVAS`, `CANVAS_ROW`, `IMAGE_CONFIG` | `smart-canvas.ts:12-31,82-98`; `dap/announcement/announcement.schema.ts:22-27,42-48` |
| An announcement `recurrenceConfig` without `summary`; ONCE without a full range; REPEAT whose range lacks the end date it ends on, with a bad `HH:MM` time, or a repeat option missing its day, week or month | `recurrenceConfig` | `announcement.schema.ts:53-198` |
| An announcement name blank or over 255, `order` outside 1–9999, or a non-UUID `popupSourceId` / `themeId` | `announcementItem` | `announcement.schema.ts:200-225,230-245` |
| A checklist with no tasks or no locale, a blank name, a task whose `targetId` is not a UUID or whose `order` is outside 1–9999; an unknown task `type` passes (falls back to WORKFLOW) | `checklistItem` | `dap/checklist/checklist.schemas.ts:16-58,86-100`; `dap/common.schema.ts:88-91` |
| A knowledge content with a blank name, a non-boolean `hideFromWidget` (absent passes: it defaults to true, K5-01) or no `contentURL` text; an unknown `type` passes (falls back to URL) | `knowledgeContentItem` | `dap/knowledge-content/knowledge-content.schema.ts:32-56,159-172`; `shared/core/src/types/knowledge-content.ts:10` |
| A tag with a blank name | `tagItem` | `dap/tag/tag.schema.ts:6-13,26` |
| A label whose names are not text, or whose lists are not lists of text | `labelItem` | `dap/label/label.schema.ts:3-15` |
| A theme without a section object, a name, or `customCSS` as text or null (`mode` and `platform` fall back) | `themeItem` | `dap/theme/theme.schema.ts:224-255` |
| A smart-canvas template without its HTML, CSS or `contentJSON` lists | `smartCanvasTemplateItem` | `dap/smart-canvas-template/smart-canvas-template.schema.ts:22-45`; `dap/common.schema.ts:45-51` |
| `most-used-content.json` with a non-text ID: the player uses `{}` | `mostUsedContentFile` | `client/tool-items-schema/src/schemas/widget.schema.ts:15-18` |
| Values that fall back and never drop an item: tooltip `type` (ICON), launcher `type` (ICON), `toolPosition` (RIGHT), element `identificationType` (ELEMENT_PICKER), publish `status`, validation `displayMode` / `messageTrigger` | not checked | `tooltip.schema.ts:33`; `shared/core/src/types/launcher.ts:72`; `dap/common.schema.ts:29`; `shared/core/src/types/element.ts:21-23`; `shared/core/src/types/publish.ts:9`; `shared/core/src/types/validation.ts:18,26` |
| Launcher and validation names take any text on read (the 255 cap is for writes) | `str` | `launcher.schema.ts:144-145`; `validation.schema.ts:179-180` |

## 4.x causes

The 4.x player has no schema: a payload that is not `{status: 404}` reaches
the reducers as it is (4.x `player3.0/src/api/http.ts:249-285`).

| Cause | Check | 4.x line |
|---|---|---|
| A flow with no name in the locale is hidden and cannot be played | `flowsFile` | `player3.0/src/components/player-ui/body/content/tool-list/flows/flows.effects.ts:584-597` |
| An empty or non-list steps file | `stepsFile` | `player3.0/src/api/backend.ts:362-366` |
| `app-data.json` without `config.customConfig` runs on defaults | `appDataFile` | `player3.0/src/components/app/app.effects.ts:92-99`; `app.selectors.ts:90-170` |
| A non-list `tooltip.json` throws in the load saga: no tooltip loads | `tooltipsFile` | `player3.0/src/components/tools-ui/tooltips/tooltips.effects.ts:92-100` |
| A tooltip with an empty `hoverMessage` never shows its indicator | `tooltipsFile` | `tooltips/tooltips.component.tsx:149-152` |
| A non-list `validation.json` throws in the load saga: no validation runs | `validationsFile` | `tools-ui/validations/validations.effects.ts:307-314` |
| A launcher `checkLocaleId` fails: no hoverMessage; with the SE's locale, a text message whose `localeId` differs or an object without that key (no fallback, L4-04) | `launchersFile` | `player3.0/src/shared/helpers/publishing.helpers.ts:75-85`; `tools-ui/launchers/launchers.selectors.ts:49-54` |
| A non-list `announcement.json` throws in the sort: no announcement loads | `announcementsFile` | `tools-ui/announcements/announcements.effects.ts:549-563`; `shared/helpers/array.helpers.ts:77-81` |
| An announcement with no `properties`, or (with the SE's locale) neither `properties[locale]` nor `properties[1]`: the player throws when it shows it (A4-15) | `announcementsFile` | `shared/helpers/publishing.helpers.ts:102-105`; `app/i18n/i18n.effects.ts:94`; `announcements/announcements.tsx:501-503` |
| An onboarding task with no items, or (with the SE's locale) no `name[locale]` (any non-empty value counts) | `onboardingFile` | `player-ui/body/content/onboarding/onboarding.selector.ts:30,39` |
| A knowledge content with no `locales[locale]` (with the SE's locale; no fallback) | `knowledgeContentFile` | `tool-list/tool-list.selectors.ts:73-85` |

## Not mirrored (partial), and why

- Inner shapes the checks do not read: a step's `element`, `toolPosition`,
  CTAs and screenshot, `app-data.json`'s `config`, a rule's `definition`
  (WP5 mirrors the rule grammar), `widgetDisplayConfig`. A fault there is
  not named; the player may still drop the item.
- Inside the Phase 3 files: a theme's sections and a template's `contentJSON` entries (only their presence is checked), an announcement's `contentHTML` (any text). The user file is mirrored at its top level only. A fault there is not named.
- 5.x `baseline-journey.json` and its step files: analytics only (C-23), nothing shown.
- 4.x `onboarding.json` and `knowledge-content.json` as a non-list: what the selectors do with it is NOT VERIFIED, so only per-item faults are mirrored. `activities.json`, `themes.json`, `custom-css.css` and `tags.json` stop nothing in a list.
- Inside the Phase 2 files: an element's desktop and mobile descriptors,
  a popup's `definition` block tree and `translations` (only their
  presence is checked). A fault there is not named.
- 4.x: a non-list `launcher.json` or `smart-canvas-templates.json`
  reaches selectors that would throw on it; the effect is INFERRED, so
  it is not mirrored. A tooltip `hoverMessage` object without key `1`
  shows an empty balloon (T4-06): the item is kept, so it is a check-group
  row, not a drop. Validators (regex syntax, custom-script syntax) are
  read by the check groups, not the file mirror (D-12, V5-09).
- 4.x `segments.json`, `rules.json`, `form.json`, `feature-flag.json`:
  nothing in them stops a list or a parse.
