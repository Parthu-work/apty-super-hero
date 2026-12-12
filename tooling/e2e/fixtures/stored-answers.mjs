/**
 * A stored chat of three model answers, for the panel layout suite
 * (KB-RAG K29, L5), in the panel's own storage format. Each answer is tall
 * enough to scroll and carries "Why this answer". It held three KB answers
 * before the local KB packs were removed (owner U-3). Synthetic data.
 */
const DECISION = {
  route: "model",
  version: "4.x",
  versionSource: "files",
};

const step = (n, i) =>
  `- In Studio, check FIXTURE setting ${i + 1} of answer ${n} and save it.`;

function turn(n) {
  const at = 1_700_000_000_000 + n * 1000;
  return [
    {
      id: `u-${n}`,
      role: "user",
      timestamp: at,
      parts: [{ type: "text", text: `FIXTURE question ${n}: the banner` }],
    },
    {
      id: `a-${n}`,
      role: "assistant",
      timestamp: at + 2,
      decision: DECISION,
      parts: [
        {
          type: "text",
          text: [
            `ANSWER ${n}: check the FIXTURE settings.`,
            "",
            ...Array.from({ length: 9 }, (_, i) => step(n, i)),
          ].join("\n"),
        },
      ],
    },
  ];
}

export function storedAnswers(turns = 3) {
  return {
    id: `conv_e2e_stored_answers_${turns}`,
    title: `FIXTURE ${turns} stored answers`,
    messages: Array.from({ length: turns }, (_, n) => turn(n)).flat(),
  };
}
