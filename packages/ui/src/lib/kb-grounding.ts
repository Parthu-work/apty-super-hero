/**
 * Marks an answer's ungrounded phrases in the rendered message (KB-RAG K18).
 * The checks themselves are pure and live in agent-core (SE flow WP12 moved
 * them there for Ask AI anyway's quality check); they are re-exported here.
 */
export { ungroundedLocations, ungroundedPhrases } from "@apty/agent-core";

const SKIPPED = "code, pre, a, [data-kb-ungrounded]";

/**
 * Wraps each occurrence of `phrases` in the rendered answer with a dotted
 * underline and `title`, outside code and links. The text stays as it was;
 * running it again changes nothing.
 */
export function markUngrounded(
  root: HTMLElement,
  phrases: readonly string[],
  title: string,
): void {
  if (phrases.length === 0) return;
  const lower = phrases.map((phrase) => phrase.toLowerCase());
  const walker = root.ownerDocument.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
  );
  const texts: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest(SKIPPED)) texts.push(node as Text);
  }
  for (const text of texts) {
    let node: Text | null = text;
    while (node) {
      const value = node.data.toLowerCase();
      let at = -1;
      let length = 0;
      lower.forEach((phrase) => {
        const found = value.indexOf(phrase);
        if (found !== -1 && (at === -1 || found < at)) {
          at = found;
          length = phrase.length;
        }
      });
      if (at === -1) break;
      const match = node.splitText(at);
      const rest = match.splitText(length);
      const mark = root.ownerDocument.createElement("span");
      mark.dataset.kbUngrounded = "";
      mark.title = title;
      mark.className = "underline decoration-dotted underline-offset-2";
      match.replaceWith(mark);
      mark.append(match);
      node = rest;
    }
  }
}
