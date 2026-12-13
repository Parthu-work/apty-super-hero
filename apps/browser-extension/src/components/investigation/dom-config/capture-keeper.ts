/**
 * The held DOM Config capture, kept on the device so an SE can close the
 * panel and come back (KB-RAG K26, C1, D-DOM1; this changes D12, memory
 * only). What is kept is the capture minimised (D-DR8, `minimiseCapture`):
 * identifier-shaped values stay, every other value is a salted token with
 * what the engine reads from it, the salt kept with the capture. The
 * crawl's own result is kept without its report and without the runs'
 * profiles; the report is analyzed again from the kept capture. Expired
 * captures are deleted when the keeper opens and before every write, after
 * the policy's `domConfigRetentionDays` (30 by default), and by Discard
 * capture or Clear results. A state URL is kept only when it carries no
 * record-shaped value (`keepableUrl`), a click path only when its start
 * URL and frame keys may be kept (`keepableClickPath`), and a path the SE
 * recorded with its start cut to origin and path (`keepableRecordedPath`).
 */
import { domConfigRetentionDays, type OrgPolicyState } from "@apty/agent-core";
import {
  type DomConfigApplicationCapture,
  minimiseCapture,
} from "@apty/browser-runtime/apty/dom-config/index";
import {
  type DriftBaseline,
  keepableClickPath,
  keepableRecordedPath,
  keepableUrl,
} from "@apty/browser-runtime/apty/dom-verify/index";
import { loadOrgPolicy } from "@apty/browser-runtime/runtime/org-policy";
import { DOM_CONFIG_DB } from "@apty/browser-runtime/storage/database-names";
import {
  indexedDbRecords,
  type KeyValueRecords,
} from "@apty/browser-runtime/storage/indexed-db-records";
import type {
  CompletedCapture,
  CoverageMarks,
  DomConfigStartOptions,
} from "./dom-config-store";

/** The crawl's result as kept: its report is analyzed again on resume, and its runs keep only their labels and states. */
export type KeptOutcome = Omit<CompletedCapture, "report" | "markdown">;

export interface KeptCapture {
  savedAt: string;
  capture: DomConfigApplicationCapture;
  outcome: KeptOutcome | null;
  coverageMarks: CoverageMarks;
  crawlMs: number | null;
  crawlOptions: DomConfigStartOptions | null;
  /** The verified proposal's selections for "Check for drift", minimised by `driftBaseline`; absent in captures kept before DOM Config v2. */
  drift?: DriftBaseline | null;
}

export type CaptureToKeep = Omit<KeptCapture, "savedAt" | "outcome"> & {
  outcome: CompletedCapture | null;
};

export interface CaptureKeeper {
  /** Settles once the keeper has deleted an expired capture it found on opening. */
  opened: Promise<void>;
  save(kept: CaptureToKeep): Promise<void>;
  /** The kept capture, or undefined when there is none or it is past its retention (then deleted). */
  load(): Promise<KeptCapture | undefined>;
  discard(): Promise<void>;
}

const KEY = "held";
const DAY_MS = 86_400_000;

/** A keeper that keeps nothing: where IndexedDB is missing. */
const NO_KEEPER: CaptureKeeper = {
  opened: Promise.resolve(),
  save: async () => undefined,
  load: async () => undefined,
  discard: async () => undefined,
};

export function randomSalt(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The capture's pages with their recorded paths as they may be kept, or without them. */
function withKeptPaths(
  capture: DomConfigApplicationCapture,
): DomConfigApplicationCapture {
  return {
    ...capture,
    pages: capture.pages.map(({ recordedPath, ...page }) => {
      const kept = keepableRecordedPath(recordedPath);
      return kept ? { ...page, recordedPath: kept } : page;
    }),
  };
}

function keptOutcome(
  outcome: CompletedCapture,
  capture: DomConfigApplicationCapture,
): KeptOutcome {
  const { report: _report, markdown: _markdown, ...rest } = outcome;
  return {
    ...rest,
    capture,
    states: outcome.states.map((visit) => ({
      ...visit,
      url: keepableUrl(visit.url ?? null),
      clickPath: keepableClickPath(visit.clickPath),
      runs: visit.runs.map((run) => ({
        meta: run.meta,
        profile: { tags: {}, attributes: {} },
      })),
    })),
  };
}

/** @internal exported for tests, which give it records in memory. */
export function createCaptureKeeper({
  records,
  now = () => new Date(),
  policy = loadOrgPolicy,
  salt = randomSalt,
}: {
  records: KeyValueRecords;
  now?: () => Date;
  policy?: () => Promise<OrgPolicyState>;
  salt?: () => string;
}): CaptureKeeper {
  const discard = () => records.moveAll([], [KEY]);
  /** The kept capture, after deleting it when it is past its retention. */
  const current = async () => {
    const kept = await records.get<KeptCapture>(KEY);
    if (!kept) return undefined;
    const days = domConfigRetentionDays(await policy());
    if (now().getTime() - Date.parse(kept.savedAt) > days * DAY_MS) {
      await discard();
      return undefined;
    }
    return kept;
  };
  const opened = current().then(
    () => undefined,
    () => undefined,
  );
  return {
    opened,
    async save(kept) {
      await opened;
      await current();
      const capture = withKeptPaths(
        minimiseCapture(kept.capture, { salt: salt() }),
      );
      await records.putAll([
        [
          KEY,
          {
            ...kept,
            capture,
            outcome: kept.outcome ? keptOutcome(kept.outcome, capture) : null,
            savedAt: now().toISOString(),
          } satisfies KeptCapture,
        ],
      ]);
    },
    async load() {
      await opened;
      return current();
    },
    discard,
  };
}

/** This browser's keeper, in its own IndexedDB database. */
export function browserCaptureKeeper(): CaptureKeeper {
  if (typeof indexedDB === "undefined") return NO_KEEPER;
  return createCaptureKeeper({ records: indexedDbRecords(DOM_CONFIG_DB) });
}
