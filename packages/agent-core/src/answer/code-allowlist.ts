/**
 * The `code://<repo>:<path>:<line>` citations Ask AI anyway's quality check
 * accepts (SE flow WP12 item 4.2): the player sources the Agent's rules are
 * verified against (`docs/development/coverage-manifest.json`), by
 * `repo:path` prefix. Shipped here until the KB pack format carries one.
 */
export const CODE_ALLOWLIST: readonly string[] = [
  "apty-dap:packages/apps/player/",
  "apty-dap:packages/libs/client/",
  "apty-dap:packages/libs/shared/",
  "apty-assist:player3.0/src/",
];
