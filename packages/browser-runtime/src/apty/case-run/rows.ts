/**
 * The live checklist's rows as the checks run (SE flow WP7): a channel the
 * responder pushes rows into and the agent drains, and the rows for the
 * case's context and each content file read.
 */
import type {
  AptyFileResult,
  AptyVersion,
  ChecklistRow,
  Intake,
} from "@apty/agent-core";
import type { ValuePolicy } from "@apty/dom-snapshot";
import { applyResultPrivacy } from "../../runtime/result-privacy.js";
import type { CaseFetchEvent } from "../replay/case-replay.js";

export interface RowChannel {
  push(row: ChecklistRow): void;
  close(): void;
  rows: AsyncIterable<ChecklistRow>;
}

/** Rows pushed before the reader asks are kept; the iteration ends at `close`. */
export function createRowChannel(): RowChannel {
  const queue: ChecklistRow[] = [];
  let closed = false;
  let wake: (() => void) | undefined;
  const notify = () => {
    wake?.();
    wake = undefined;
  };
  return {
    push(row) {
      if (closed) return;
      queue.push(row);
      notify();
    },
    close() {
      closed = true;
      notify();
    },
    rows: {
      async *[Symbol.asyncIterator]() {
        for (;;) {
          const next = queue.shift();
          if (next) {
            yield next;
            continue;
          }
          if (closed) return;
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
        }
      },
    },
  };
}

/** A content file the Agent's own request took longer than this to read is reported as slow. */
const SLOW_FILE_MS = 3_000;

function doneRow(
  result: AptyFileResult,
): Pick<ChecklistRow, "status" | "reason" | "ruleId" | "evidence"> {
  if (result.ok && (result.durationMs ?? 0) > SLOW_FILE_MS) {
    const took = Math.round((result.durationMs ?? 0) / 100) / 10;
    return {
      status: "info",
      ruleId: "LOAD-01",
      reason: `Read, but it took ${took} s to arrive from the content host. Content that needs this file cannot show before it arrives, so a host this slow delays it.`,
      evidence: [`request time: ${result.durationMs} ms`],
    };
  }
  if (result.ok) return { status: "pass" };
  switch (result.failure) {
    case "not_published":
      return { status: "info", reason: "Not published (404)." };
    case "body_denied":
      return {
        status: "unknown",
        reason: "Read, but the body is on the deny list.",
      };
    case "unknown_file":
    case "ids_missing":
      return { status: "unknown", reason: result.detail };
    default:
      return { status: "fail", reason: result.detail || result.failure };
  }
}

/** The Load row for a content file the case reads: pending while it is read, then its outcome. */
export function loadRow(
  event: CaseFetchEvent,
  version: AptyVersion | "unknown",
): ChecklistRow {
  const base = {
    id: `load:${event.file}`,
    group: "Load" as const,
    label: event.file,
    source: "agent" as const,
    version,
  };
  return event.phase === "start"
    ? { ...base, status: "unknown", pending: true }
    : { ...base, ...doneRow(event.result) };
}

/** The Context row: the IDs the checks use and where they came from. */
export function contextRow(intake: Intake): ChecklistRow {
  const field = (name: string) => intake.fields.find((f) => f.field === name);
  const version = field("version")?.value as AptyVersion | undefined;
  const tenant = field("tenantId");
  const fromPage = tenant?.from === "page";
  return {
    id: "context",
    group: "Context",
    label: tenant?.value
      ? `Apty ${version ?? "?"}, tenant ${tenant.value}`
      : `Apty ${version ?? "?"}`,
    status: tenant?.value ? "pass" : "info",
    source: fromPage ? "page" : "agent",
    ...(fromPage ? {} : { reason: "IDs given for this case." }),
    version: version ?? "unknown",
  };
}

/**
 * Owner U-1: the rows the completed result keeps, as the result card shows
 * them (masked in the redaction mode). A row's evidence stays in memory with
 * the check's own card.
 */
export function keptChecklist(
  rows: readonly ChecklistRow[],
  policy: ValuePolicy,
): ChecklistRow[] {
  return rows.map(
    ({ evidence: _evidence, ...row }) =>
      applyResultPrivacy(row, policy) as ChecklistRow,
  );
}
