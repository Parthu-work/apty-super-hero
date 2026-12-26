#!/usr/bin/env node
/**
 * Compares `docs/development/kb-cards.json` with the live KB, by hand, for
 * someone who may read it. Never run it in CI, and the extension never calls
 * Confluence. It asks for page metadata only (id, space, last-modified date),
 * drops everything else, and prints:
 *
 * - cards changed since `verifiedAt`: re-read the card against its rules, then
 *   move the date;
 * - cards never checked, or in another space than listed;
 * - pages under the RAG card trees that are not listed.
 *
 * Usage:
 *   CONFLUENCE_BASE_URL=https://<site>/wiki CONFLUENCE_EMAIL=… \
 *   CONFLUENCE_API_TOKEN=… node tooling/scripts/kb-refresh.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { KB_CARDS } from "./check-kb-cards.mjs";

const PAGE_SIZE = 100;
const IDS_PER_QUERY = 50;

/** Only these three facts of a page leave the response. */
export const metadataOf = (page) => ({
  pageId: String(page.id),
  space: page.space?.key ?? "",
  modified: (page.history?.lastUpdated?.when ?? "").slice(0, 10),
});

const handoffCards = (list) =>
  (list.handoffs ?? []).map((h) => ({ ...h, citedBy: [h.handoff] }));

/** What to look at again: `live` holds the metadata of the listed cards, `inTrees` of every page under the roots. */
export function refreshReport(list, live, inTrees) {
  const byId = new Map(live.map((page) => [page.pageId, page]));
  const cards = [...list.cards, ...handoffCards(list)];
  const listed = new Set([
    ...cards.map((c) => c.pageId),
    ...list.routingPages,
    ...Object.values(list.roots),
  ]);
  const lines = [];
  for (const card of cards) {
    const page = byId.get(card.pageId);
    const cited =
      card.citedBy.length > 0 ? ` (${card.citedBy.join(", ")})` : "";
    if (!page) {
      lines.push(
        `missing ${card.pageId}: no such page, or not readable${cited}`,
      );
      continue;
    }
    if (page.space !== card.space)
      lines.push(
        `moved ${card.pageId}: ${card.space} -> ${page.space}${cited}`,
      );
    if (card.verifiedAt === null)
      lines.push(`unchecked ${card.pageId}: modified ${page.modified}${cited}`);
    else if (page.modified > card.verifiedAt)
      lines.push(
        `changed ${card.pageId}: ${card.verifiedAt} -> ${page.modified}${cited}`,
      );
  }
  for (const page of inTrees) {
    if (!listed.has(page.pageId))
      lines.push(
        `new ${page.pageId}: in ${page.space}, modified ${page.modified}, not listed`,
      );
  }
  return lines;
}

async function search(site, cql) {
  const found = [];
  for (;;) {
    const url = new URL(`${site.base}/rest/api/content/search`);
    url.search = new URLSearchParams({
      cql,
      expand: "space,history.lastUpdated",
      limit: String(PAGE_SIZE),
      start: String(found.length),
    }).toString();
    const response = await fetch(url, {
      headers: {
        authorization: site.authorization,
        accept: "application/json",
      },
      redirect: "error",
    });
    if (!response.ok) throw new Error(`Confluence answered ${response.status}`);
    const { results, _links: links } = await response.json();
    found.push(...results.map(metadataOf));
    if (!links?.next || results.length === 0) return found;
  }
}

async function main() {
  if (process.env.CI) throw new Error("kb-refresh is run by hand, never in CI");
  const { CONFLUENCE_BASE_URL, CONFLUENCE_EMAIL, CONFLUENCE_API_TOKEN } =
    process.env;
  if (!CONFLUENCE_BASE_URL || !CONFLUENCE_EMAIL || !CONFLUENCE_API_TOKEN)
    throw new Error(
      "set CONFLUENCE_BASE_URL, CONFLUENCE_EMAIL and CONFLUENCE_API_TOKEN",
    );
  const base = new URL(CONFLUENCE_BASE_URL);
  if (base.protocol !== "https:" || !base.hostname.endsWith(".atlassian.net"))
    throw new Error("CONFLUENCE_BASE_URL must be an https atlassian.net site");
  const site = {
    base: base.href.replace(/\/$/, ""),
    authorization: `Basic ${Buffer.from(`${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}`).toString("base64")}`,
  };
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const list = JSON.parse(readFileSync(join(root, KB_CARDS), "utf8"));
  const ids = [
    ...new Set([...list.cards, ...handoffCards(list)].map((c) => c.pageId)),
  ];
  const live = [];
  for (let i = 0; i < ids.length; i += IDS_PER_QUERY)
    live.push(
      ...(await search(
        site,
        `type = page and id in (${ids.slice(i, i + IDS_PER_QUERY).join(",")})`,
      )),
    );
  const inTrees = await search(
    site,
    `type = page and ancestor in (${Object.values(list.roots).join(",")})`,
  );
  const lines = refreshReport(list, live, inTrees);
  console.log(
    lines.length > 0 ? lines.join("\n") : "Every listed card is current.",
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`kb-refresh: ${error.message}`);
    process.exit(1);
  });
}
