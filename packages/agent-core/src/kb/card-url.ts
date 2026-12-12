/**
 * Links to Apty's KB cards on Confluence. Check rules name the card that
 * explains their cause by page id (`cardPageId`); the link goes to the
 * space that version's cards live in.
 */
export type KbAptyVersion = "4.x" | "5.x" | "common";

const KB_CARD_SPACE: Record<KbAptyVersion, string> = {
  "4.x": "https://apty.atlassian.net/wiki/spaces/A4PKH/pages/",
  "5.x": "https://apty.atlassian.net/wiki/spaces/A5PKH/pages/",
  common: "https://apty.atlassian.net/wiki/spaces/JA/pages/",
};

export function kbCardUrl(
  pageId: string,
  { aptyVersion = "5.x" }: { aptyVersion?: KbAptyVersion } = {},
): string {
  return `${KB_CARD_SPACE[aptyVersion]}${pageId}`;
}
