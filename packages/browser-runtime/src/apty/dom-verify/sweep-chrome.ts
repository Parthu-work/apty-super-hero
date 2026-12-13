/**
 * The verify sweep's and the drift check's browser half: fresh visits by
 * navigation or reload, live frame keys after every visit, and messages
 * addressed to one frame.
 */
import { frameKeysByFrameId } from "../frame-audit.js";
import { sendFrameMessage } from "../frame-tree.js";
import {
  navigateTab,
  waitForDomStable,
  waitForTabLoad,
} from "../page-navigation.js";
import type { SweepDeps, SweepState } from "./sweep.js";

const VERIFY_MESSAGE_TIMEOUT_MS = 60_000;

function documentPart(url: string): string | null {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

/**
 * A navigation that only changes the fragment keeps the document (hash
 * routes), so the state is then reloaded to get a new one.
 */
async function loadFresh(tabId: number, state: SweepState): Promise<void> {
  const url = state.url!;
  const current = (await chrome.tabs.get(tabId).catch(() => null))?.url ?? "";
  const sameDocument =
    documentPart(current) !== null &&
    documentPart(current) === documentPart(url);
  if (sameDocument) {
    if (current !== url) await chrome.tabs.update(tabId, { url });
    await chrome.tabs.reload(tabId);
    await waitForTabLoad(tabId);
  } else {
    await navigateTab(tabId, url);
  }
  await waitForDomStable(tabId);
}

export function chromeSweepDeps(
  tabId: number,
  ignoredRoots: readonly string[] = [],
): SweepDeps {
  return {
    visit: (state) => loadFresh(tabId, state),
    async frames() {
      const keys = await frameKeysByFrameId(tabId, ignoredRoots);
      return [...keys].map(([frameId, frameKey]) => ({ frameId, frameKey }));
    },
    send: (frameId, request, payload) =>
      sendFrameMessage(
        tabId,
        frameId,
        { request, ...payload },
        VERIFY_MESSAGE_TIMEOUT_MS,
      ),
  };
}
