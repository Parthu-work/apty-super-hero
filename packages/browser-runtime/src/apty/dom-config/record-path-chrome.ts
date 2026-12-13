/**
 * The browser half of recording a path: arms every frame of the tab, and
 * each frame that loads while recording, re-arming on a timer so a frame
 * the panel forgets (the panel closed) disarms itself; hands each frame
 * report of this tab, from this extension, with this recording's salt,
 * to the recorder.
 */
import { captureFingerprint } from "../application-crawl.js";
import { frameKeysByFrameId } from "../frame-audit.js";
import { sendFrameMessage } from "../frame-tree.js";
import { waitForDomStable } from "../page-navigation.js";
import {
  createPathRecorder,
  PATH_RECORD_ARM,
  PATH_RECORD_DISARM,
  pathEventOf,
  type RecordingView,
} from "./record-path.js";

const REARM_EVERY_MS = 10_000;
/** Long enough for the second click of a double-click to be reported first. */
const DOUBLE_CLICK_WINDOW_MS = 450;
const ARM_TIMEOUT_MS = 3_000;

export interface PathRecording {
  view(): RecordingView;
  /** Stops listening, disarms the frames, and gives the path once every click is handled. */
  stop(): Promise<RecordingView>;
}

export interface PathRecordingOptions {
  tabId: number;
  salt: string;
  ignoredRoots?: readonly string[];
  onChange?: (view: RecordingView) => void;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts recording on the tab's current screen; throws when that screen cannot be read. */
export async function startPathRecording({
  tabId,
  salt,
  ignoredRoots = [],
  onChange,
}: PathRecordingOptions): Promise<PathRecording> {
  const tab = await chrome.tabs.get(tabId);
  const start = await captureFingerprint(tabId, ignoredRoots);
  if (!tab.url || !start) {
    throw new Error(
      "This screen could not be read, so no path can start here.",
    );
  }
  const recorder = createPathRecorder(
    { startUrl: tab.url, startFingerprint: start.fingerprint, salt },
    {
      async frameKeyOf(frameId) {
        if (frameId === 0) return "top";
        const keys = await frameKeysByFrameId(tabId, ignoredRoots);
        return keys.get(frameId) ?? null;
      },
      async settle() {
        await sleep(DOUBLE_CLICK_WINDOW_MS);
        await waitForDomStable(tabId);
      },
      async fingerprint() {
        return (
          (await captureFingerprint(tabId, ignoredRoots))?.fingerprint ?? null
        );
      },
    },
  );

  const tell = (frameId: number, request: string) =>
    sendFrameMessage(tabId, frameId, { request, salt }, ARM_TIMEOUT_MS).catch(
      () => null,
    );
  const everyFrame = async (request: string) => {
    const keys = await frameKeysByFrameId(tabId, ignoredRoots).catch(
      () => new Map<number, string>([[0, "top"]]),
    );
    await Promise.all(
      [...keys.keys()].map((frameId) => tell(frameId, request)),
    );
  };

  const onMessage = (
    message: unknown,
    sender: chrome.runtime.MessageSender,
  ) => {
    if (sender.id !== chrome.runtime.id || sender.tab?.id !== tabId) return;
    const event = pathEventOf(message, salt);
    if (!event) return;
    void recorder
      .receive(event, sender.frameId ?? 0)
      .then(() => onChange?.(recorder.view()));
    onChange?.(recorder.view());
  };
  const onLoaded = (
    details: chrome.webNavigation.WebNavigationFramedCallbackDetails,
  ) => {
    if (details.tabId === tabId) void tell(details.frameId, PATH_RECORD_ARM);
  };

  chrome.runtime.onMessage.addListener(onMessage);
  chrome.webNavigation?.onCompleted.addListener(onLoaded);
  const timer = setInterval(
    () => void everyFrame(PATH_RECORD_ARM),
    REARM_EVERY_MS,
  );
  await everyFrame(PATH_RECORD_ARM);

  return {
    view: () => recorder.view(),
    async stop() {
      clearInterval(timer);
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.webNavigation?.onCompleted.removeListener(onLoaded);
      await everyFrame(PATH_RECORD_DISARM);
      await recorder.idle();
      return recorder.view();
    },
  };
}

/**
 * The tab's URL as the start of a recorded path, only while the tab shows
 * the screen the recording started on (its fingerprint); null otherwise.
 */
export async function currentPathStart(
  tabId: number,
  startFingerprint: string,
  ignoredRoots: readonly string[] = [],
): Promise<string | null> {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.url) return null;
  const live = await captureFingerprint(tabId, ignoredRoots);
  return live?.fingerprint === startFingerprint ? tab.url : null;
}
