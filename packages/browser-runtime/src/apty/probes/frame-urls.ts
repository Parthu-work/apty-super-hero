/**
 * ADM4-01 / ADM5-01: the addresses of the page's cross-origin frames, as
 * origin and path only (no query or fragment), for comparing with the URLs
 * the Apty Client was built to run in. Frames of another scheme than http
 * and https, the browser's extension frames and Apty's own frames are left
 * out.
 */
import { type AuditFrame, getFrameTree } from "../frame-tree.js";

const MAX_FRAMES = 30;
const APTY_HOST = /(?:^|\.)apty\.(?:io|ai)$/i;

/** @internal */
export function crossOriginFrameUrls(tree: readonly AuditFrame[]): string[] {
  const top = tree.find((f) => f.frameType === "top")?.origin ?? null;
  const urls = new Set<string>();
  for (const frame of tree) {
    if (frame.frameType !== "child" || frame.origin === top) continue;
    let url: URL;
    try {
      url = new URL(frame.url);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    if (APTY_HOST.test(url.hostname)) continue;
    urls.add(`${url.origin}${url.pathname}`);
    if (urls.size >= MAX_FRAMES) break;
  }
  return [...urls];
}

export async function crossOriginFramesOnTab(
  tabId: number,
): Promise<string[] | undefined> {
  const tree = await getFrameTree(tabId);
  return tree ? crossOriginFrameUrls(tree) : undefined;
}
