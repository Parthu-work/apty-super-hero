/**
 * The model's way into the check packs, for wording the router does not
 * recognise. It runs the same deterministic check the chat runs without a
 * model, and reads the Apty Client's files only from the extension ID saved
 * in Options: it takes no ID from the model.
 */
import { tool } from "@apty/agent-core";
import { z } from "zod";
import { getAptyIntegrationConfig } from "../apty/config.js";
import { readAptyFilesForTab } from "../apty/diagnosis/apty-files.js";
import {
  readDaptyFilesForTab,
  readDaptyForTab,
} from "../apty/diagnosis/dapty-sources.js";
import {
  itemOfModel,
  RUN_DIAGNOSIS,
  runPack,
  tabUrlOf,
} from "../apty/diagnosis/responder.js";
import { type ContentKind, KINDS } from "../apty/diagnosis/types.js";
import { tabElementProbeOf } from "../apty/element-probe.js";
import { recordToolCall } from "../apty/index.js";
import { tabConsoleOf } from "./apty.js";
import { tabDomHealthOf } from "./dom-health.js";
import type { ToolRunContext } from "./tab-utils";

const KIND_NAMES: [
  ContentKind | "widget" | "logs" | "page" | "dapty",
  ...Array<ContentKind | "logs" | "page" | "dapty">,
] = [
  "widget",
  "logs",
  "page",
  "dapty",
  ...(Object.keys(KINDS) as ContentKind[]),
];

const isContentKind = (kind: string): kind is ContentKind =>
  Object.hasOwn(KINDS, kind);

/** @internal */
export const runDiagnosisTool = tool({
  name: "run_diagnosis",
  description:
    "Runs Apty's read-only checks on the Apty Client's files and the page; findings cite KB cards. kind 'widget': why the widget is not visible; 'logs': errors in the Client's logs, calls and page console; 'page': what stops element selection (DOM Health); 'dapty': the Ask Dapty chat's call, answer and suggestions. A content kind: why that item is not visible, or with problem 'element-not-found', its stored selector run in every frame like the player. Without a name it lists every item of the kind with its blockers. Call it first for a 'not visible', 'element not found' or Ask Dapty question.",
  parameters: z.object({
    kind: z
      .enum(KIND_NAMES)
      .describe(
        "What is missing: a content kind, 'widget', 'logs', 'page' or 'dapty'.",
      ),
    name: z
      .string()
      .optional()
      .describe("The item's name or sourceId, if given."),
    problem: z
      .enum(["not-visible", "element-not-found"])
      .optional()
      .describe(
        "'element-not-found' when Apty cannot find its element or uses the wrong one; default 'not-visible'.",
      ),
    step: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        "The failing workflow step, a whole number, 1 or more, if named.",
      ),
    language: z
      .string()
      .regex(/^[a-z]{2}$/)
      .optional()
      .describe(
        "The users' language, two lowercase letters ('fr'), if one language.",
      ),
  }),
  execute: async ({ kind, name, language, problem, step }, context) => {
    const runContext = (context as ToolRunContext)?.context;
    recordToolCall(runContext?.conversationId, RUN_DIAGNOSIS, { kind });
    const config = await getAptyIntegrationConfig();
    const files = (names: readonly string[]) =>
      readAptyFilesForTab(runContext, config.clientExtensionId, names);
    const item =
      name && isContentKind(kind)
        ? await itemOfModel(
            {
              packId:
                problem === "element-not-found"
                  ? "element-not-found"
                  : "content-not-visible",
              kind,
              name,
            },
            {
              clientExtensionId: async () => config.clientExtensionId,
              filesOf: async (_context, _extensionId, names) => files(names),
            },
            runContext,
          )
        : undefined;
    if (item && "whichItem" in item) return item;
    const query = item?.query;
    return runPack(
      kind === "dapty"
        ? { packId: "dapty-conversation" }
        : kind === "widget"
          ? { packId: "widget-not-visible" }
          : kind === "logs"
            ? { packId: "logs-and-errors" }
            : kind === "page"
              ? { packId: "page-readiness" }
              : problem === "element-not-found"
                ? {
                    packId: "element-not-found",
                    kind,
                    ...(query ? { query } : {}),
                    ...(step ? { step } : {}),
                  }
                : {
                    packId: "content-not-visible",
                    kind,
                    ...(query ? { query } : {}),
                    ...(language ? { language } : {}),
                  },
      config.clientExtensionId,
      {
        pageUrl: () => tabUrlOf(runContext),
        pageConsole: () => tabConsoleOf(runContext),
        probeElement: tabElementProbeOf(runContext),
        domHealth: () => tabDomHealthOf(runContext),
        dapty: () => readDaptyForTab(runContext, config.clientExtensionId),
        daptyFiles: () =>
          readDaptyFilesForTab(runContext, config.clientExtensionId),
        files,
      },
    );
  },
});

export const diagnosisTools = [runDiagnosisTool];
