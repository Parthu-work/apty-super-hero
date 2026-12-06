/**
 * What decided a chat turn (KB-RAG K25, A2): which route answered, and the
 * tab's Apty version and how it was known. Ids and codes only: never the
 * question. Kept with the turn in the side panel; nothing sends it anywhere.
 */

/**
 * `kb` was the local KB pack's route, removed with the packs (owner U-3);
 * it stays in the type only so a conversation stored before reads back.
 */
export type TurnRoute = "check" | "kb" | "file_fetch" | "model";
export type TabVersion = "4.x" | "5.x" | "unknown";
/** `question`: a content file the question named (KB-RAG K29, B3). */
export type TabVersionSource = "files" | "user" | "question" | "unknown";

export interface TurnDecision {
  route: TurnRoute;
  version: TabVersion;
  versionSource: TabVersionSource;
  /** A bare how-to question (D-KB1): it opens no case. */
  howTo?: true;
  /** With `check`: the check pack that answered. */
  checkPackId?: string;
  /**
   * A model turn that explained the check results already in the
   * conversation (K27, E6), under `KB_EXPLAIN_INSTRUCTION`.
   */
  grounding?: "conversation";
}

/**
 * Added to the system prompt of a model turn on an Apty product question
 * (KB-RAG K27, F2): the model has no Apty KB source in the chat, so it must
 * not state an Apty fact it was not given.
 */
export const KB_NO_CARD_INSTRUCTION =
  "You have no Apty KB source for this. Do not describe Apty settings, menus, paths, prices or features. Say you do not know, and suggest the KB owner or Studio and Admin.";

/**
 * Added instead of `KB_NO_CARD_INSTRUCTION` to a model turn in a conversation that already holds check results
 * (K27, E6): the model explains them and asks the next question, and states
 * no Apty fact they do not hold.
 */
export const KB_EXPLAIN_INSTRUCTION =
  "This conversation already holds Apty check results. Use them to explain what was found, then ask the one next question that moves the problem forward. State an Apty setting, menu, path, price or feature only when a check result you were given holds it. For anything they do not cover, say you do not know, and suggest the KB owner or Studio and Admin.";
