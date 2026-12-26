import type { RegexOutcome } from "@apty/agent-core";
import kbCards from "../../../../../docs/development/kb-cards.json";
import { answerRegexRequest } from "../regex/answer";
import type { AptyObservedResource } from "../types.js";
import appData4x from "./fixtures/content-4x/app-data.json";
import appUrls4x from "./fixtures/content-4x/app-urls.json";
import featureFlag4x from "./fixtures/content-4x/feature-flag.json";
import flow4x from "./fixtures/content-4x/flow.json";
import flowSteps4x from "./fixtures/content-4x/flow-18515.json";
import rules4x from "./fixtures/content-4x/rules.json";
import segments4x from "./fixtures/content-4x/segments.json";
import announcement from "./fixtures/content-5x/announcement.json";
import appData from "./fixtures/content-5x/app-data.json";
import appUrls from "./fixtures/content-5x/app-urls.json";
import checklist from "./fixtures/content-5x/checklist.json";
import knowledgeContent from "./fixtures/content-5x/knowledge-content.json";
import launcher from "./fixtures/content-5x/launcher.json";
import rule from "./fixtures/content-5x/rule.json";
import segment from "./fixtures/content-5x/segment.json";
import tooltip from "./fixtures/content-5x/tooltip.json";
import validation from "./fixtures/content-5x/validation.json";
import workflow from "./fixtures/content-5x/workflow.json";
import { patternsOf } from "./regex-outcomes";
import type { ClientEvidence, LoadedFile } from "./types.js";

export const ENV_PATH =
  "https://client.apty.example/tenant-0f000000-0000-7000-8000-000000000000/app-0a000000-0000-7000-8000-000000000001/env-0e000000-0000-7000-8000-000000000002";

/** The cards the rules may cite (ids and dates only). */
export const KB_CARDS = kbCards;

export type Capture = Record<string, unknown>;

const SETS: Record<"content-5x" | "content-4x", Capture> = {
  "content-5x": {
    "workflow.json": workflow,
    "segment.json": segment,
    "rule.json": rule,
    "app-urls.json": appUrls,
    "app-data.json": appData,
    "tooltip.json": tooltip,
    "launcher.json": launcher,
    "announcement.json": announcement,
    "validation.json": validation,
    "checklist.json": checklist,
    "knowledge-content.json": knowledgeContent,
  },
  "content-4x": {
    "app-urls.json": appUrls4x,
    "app-data.json": appData4x,
    "feature-flag.json": featureFlag4x,
    "segments.json": segments4x,
    "rules.json": rules4x,
    "flow.json": flow4x,
    "flow-18515.json": flowSteps4x,
  },
};

/** The synthetic content files, by name, as a fresh copy on every call. */
/** An injected 4.x snippet that says which Client it loads. */
export const snippet4x = (clientVersion: string) => ({
  selfHosted: null,
  regExpUrl: null,
  clientVersion,
});

export function capture(set: keyof typeof SETS = "content-5x"): Capture {
  return JSON.parse(JSON.stringify(SETS[set])) as Capture;
}

/** The same files as the loader would hand them over, every one read. */
export function evidenceFrom(files: Capture): ClientEvidence {
  return {
    connection: { ok: true },
    observedNames: Object.keys(files),
    files: Object.fromEntries(
      Object.entries(files).map(([name, json]): [string, LoadedFile] => [
        name,
        {
          name,
          status: Array.isArray(json) && json.length === 0 ? "empty" : "ok",
          httpStatus: 200,
          json,
        },
      ]),
    ),
    envId: "env-0e000000-0000-7000-8000-000000000002",
  };
}

export interface ServedFile {
  name: string;
  body?: string;
  status?: number;
  failed?: boolean;
}

/** The Client's resource list for served files, as the bridge reports it. */
export function resourcesFor(files: ServedFile[]): AptyObservedResource[] {
  return files.map((file, index) => ({
    requestId: `r${index + 1}`,
    url: `${ENV_PATH}/${file.name}?timestamp=${1000 + index}`,
    method: "GET",
    ...(file.failed ? { failed: true, errorText: "net::ERR_FAILED" } : {}),
    ...(file.failed ? {} : { status: file.status ?? 200 }),
    mimeType: "application/json",
    timestamp: 1000 + index,
    hasBody: file.body !== undefined,
  }));
}

export function served(files: Capture): ServedFile[] {
  return Object.entries(files).map(([name, json]) => ({
    name,
    body: JSON.stringify(json),
  }));
}

export interface HarEntry {
  name: string;
  body?: string;
  status?: number;
  at?: string;
  base64?: boolean;
}

/** A HAR file recorded on `page`, with one call per content file. */
export function harOf(
  entries: HarEntry[],
  page = "https://uat.crm.example.com/leads",
) {
  return {
    log: {
      entries: [
        {
          _resourceType: "document",
          startedDateTime: "2026-10-29T10:00:00.000Z",
          request: { method: "GET", url: page },
          response: { status: 200, content: { mimeType: "text/html" } },
        },
        ...entries.map((e, i) => ({
          startedDateTime: e.at ?? `2026-10-29T10:00:0${i + 1}.000Z`,
          request: {
            method: "GET",
            url: `${ENV_PATH}/${e.name}?timestamp=${i}`,
          },
          response: {
            status: e.status ?? 200,
            content: {
              mimeType: "application/json",
              ...(e.body === undefined
                ? {}
                : e.base64
                  ? {
                      text: Buffer.from(e.body).toString("base64"),
                      encoding: "base64",
                    }
                  : { text: e.body }),
            },
          },
        })),
      ],
    },
  };
}

export const harEntriesOf = (files: Capture): HarEntry[] =>
  Object.entries(files).map(([name, json]) => ({
    name,
    body: JSON.stringify(json),
  }));

/**
 * The evidence with the regex worker's outcomes for the page, worked out by
 * the worker's own answer function: the patterns in these tests are small,
 * so they can run here (the extension runs them only in the worker).
 */
export function withTestRegex(
  evidence: ClientEvidence,
  pageUrl: string | undefined,
): ClientEvidence {
  if (!pageUrl) return evidence;
  return {
    ...evidence,
    regex: {
      pageUrl,
      outcomes: Object.fromEntries(
        patternsOf(evidence).map((pattern) => [
          pattern,
          testRegex(pageUrl)(pattern),
        ]),
      ),
    },
  };
}

/** The worker's answer for each pattern on `input`, for tests. */
export const testRegex =
  (input: string) =>
  (pattern: string): RegexOutcome =>
    answerRegexRequest({ id: 0, pattern, input }).outcome;
