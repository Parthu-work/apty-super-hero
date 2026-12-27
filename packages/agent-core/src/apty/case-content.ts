import type { AgentInputItem } from "@openai/agents";

/**
 * Tools whose results hold what was read from the page, Apty's content
 * files or the Apty Client: a case's checks and file reads, and the Apty
 * evidence tools. Their results live in memory for the open panel and are
 * never written to storage (D-2, AUDIT A13).
 */
export const CASE_CONTENT_TOOLS: ReadonlySet<string> = new Set([
  "run_diagnosis",
  "case_intake",
  "guided_picker",
  "which_item",
  "lookup_content",
  "ask_ai_anyway",
  "ask_dapty_retry",
  "resolve_apty_context",
  "list_apty_files",
  "fetch_apty_file",
  "get_evidence_json",
  "get_apty_page_logs",
  "get_apty_widget_diagnostics",
  "get_apty_client_diagnostics",
  "get_apty_studio_diagnostics",
  "get_apty_service_worker_diagnostics",
  "get_apty_studio_service_worker_diagnostics",
  "inspect_extension_network",
  "list_extension_network_resources",
]);

/** What the stored history keeps in place of such a result. */
export const CASE_CONTENT_NOT_KEPT =
  "Not kept: what this case read from the page and Apty's content files is never stored. Run the check again to see it.";

/** The items as they may be stored: a case tool's result replaced by `CASE_CONTENT_NOT_KEPT`. */
export function withoutCaseContent(
  items: readonly AgentInputItem[],
): AgentInputItem[] {
  return items.map((item) =>
    item.type === "function_call_result" && CASE_CONTENT_TOOLS.has(item.name)
      ? {
          ...item,
          output: { type: "text" as const, text: CASE_CONTENT_NOT_KEPT },
        }
      : item,
  );
}
