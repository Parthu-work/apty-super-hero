# Task specs

Owner prompts saved verbatim so a session can re-read its scope. A spec stays
here while a document or code comment refers to it, or while it describes
work [`docs/STATUS.md`](../STATUS.md) lists as open; the rest are in
[`docs/archive/tasks/`](../archive/tasks/) under the same names.

- `llm/`, `prod/`: open in STATUS.md (LLM Phases B and C; R6 and R9), and linked from STATUS.md and `REVIEW.md`.
- `widget-network.md`: the Widget network calls item is open in STATUS.md.
- `kb-rag/`: KB retrieval is open in STATUS.md; `decisions.md` holds the owner decisions D-KB1 to D-KB9, which `DECISIONS.md` links to; `FIXES.md` is the K10–K20 prompt.
- `dom-readiness/`: DOM Readiness DR1 is open in STATUS.md; `MASTER-DR1.md` is the master prompt that runs all five parts; `FIXES-DR1.md` is the per-package detail for Parts B, F, V, S and K, with owner decisions D-DR1 to D-DR9. The design it implements is [`docs/development/dom-readiness-design.md`](../development/dom-readiness-design.md).
- `00-context.md`: `widget-network.md` takes its rules from it.
- `master/`: `DECISIONS.md` points to it for the hardening decisions.
- `wp1-apty-integration.md`: named by `00-context.md` and `STATUS_HISTORY.md`.
- `wp2-producer-handoff.md`: named by `master/B1.md`.
- `wp4-security.md`, `wp5-chat-resilience.md`, `wp6-ai-config.md`: named by `STATUS_HISTORY.md` (wp5, wp6 also by `docs/archive/DECISIONS.md`).
