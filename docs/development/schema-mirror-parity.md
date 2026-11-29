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

## 4.x causes

The 4.x player has no schema: a payload that is not `{status: 404}` reaches
the reducers as it is (4.x `player3.0/src/api/http.ts:249-285`).

| Cause | Check | 4.x line |
|---|---|---|
| A flow with no name in the locale is hidden and cannot be played | `flowsFile` | `player3.0/src/components/player-ui/body/content/tool-list/flows/flows.effects.ts:584-597` |
| An empty or non-list steps file | `stepsFile` | `player3.0/src/api/backend.ts:362-366` |
| `app-data.json` without `config.customConfig` runs on defaults | `appDataFile` | `player3.0/src/components/app/app.effects.ts:92-99`; `app.selectors.ts:90-170` |

## Not mirrored (partial), and why

- Inner shapes the checks do not read: a step's `element`, `toolPosition`,
  CTAs and screenshot, `app-data.json`'s `config`, a rule's `definition`
  (WP5 mirrors the rule grammar), `widgetDisplayConfig`. A fault there is
  not named; the player may still drop the item.
- Tooltip, launcher, validation, announcement, checklist and knowledge
  files: later work packages (PHASE-1-WORKFLOWS WP4 scope).
- 4.x `segments.json`, `rules.json`, `form.json`, `feature-flag.json`:
  nothing in them stops a list or a parse.
