/** Captures and crawl outcomes shared by the DOM Config card tests. */
import {
  buildReportFromCapture,
  type DomConfigApplicationCapture,
  type DomConfigCaptureOutcome,
  type DomProfileV2,
} from "@apty/browser-runtime/apty/dom-config/index";
import type { SweepDeps } from "@apty/browser-runtime/apty/dom-verify/index";
import {
  verifyCapture,
  verifyReplay,
} from "../../../entrypoints/content/dom-verify-responder";

export const ORIGIN = "https://app.example.test";
export const TAB_ID = 5;

export function profile(attributes: DomProfileV2["attributes"]): DomProfileV2 {
  return {
    schema: 2,
    tags: { html: 1, head: 1, body: 1, div: 4 },
    attributes,
    maxZIndex: 10,
    zIndexSources: [],
    frames: [],
    shadow: [],
    meta: {
      elementCount: 7,
      urlShape: `${ORIGIN}/home`,
      aptyPresent: false,
      extensionNoisePresent: false,
    },
  };
}

function runOf(
  label: "initial" | "after-reload",
  load: number,
): DomConfigApplicationCapture["pages"][number]["runs"][number] {
  return {
    meta: {
      label,
      capturedAt: `2026-10-24T08:0${load}:00.000Z`,
      urlShape: `${ORIGIN}/home`,
      aptyPresent: false,
      extensionNoisePresent: false,
    },
    profile: profile({
      id: { [`ui-id-${load}`]: 1, [`ui-id-${load + 1}`]: 1, main: 1 },
      href: { [`/a?nocache=${load}`]: 1 },
      "data-row-id": { "98765": 1 },
      // A framework counter: two loads of one session cannot verify it, so it stays a review rule.
      "data-view-id": { ember42: 1 },
      name: { search: 1 },
    }),
  };
}

export const CAPTURE: DomConfigApplicationCapture = {
  applicationName: "app.example.test",
  pages: [
    {
      pageId: `${ORIGIN}/home`,
      label: `${ORIGIN}/home`,
      runs: [runOf("initial", 1), runOf("after-reload", 3)],
    },
  ],
};

export function outcome(
  patch: Partial<Extract<DomConfigCaptureOutcome, { available: true }>> = {},
): DomConfigCaptureOutcome {
  return {
    available: true,
    capture: CAPTURE,
    inventory: [],
    states: [
      {
        pageId: `${ORIGIN}/home`,
        url: `${ORIGIN}/home`,
        runs: CAPTURE.pages[0]!.runs,
        frames: [],
        revisitIssue: null,
        failedRuns: [],
      },
    ],
    limitsReached: { maxPages: false, maxTotalMs: false },
    aborted: false,
    returnedToSeed: { success: true, reason: null },
    ...buildReportFromCapture(CAPTURE),
    ...patch,
  };
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/**
 * The fixture's /home page as a live document: links whose only value is a
 * per-load `nocache` URL, framework counters, and a CSS-in-JS class
 * that a release rebuilds.
 */
export function homePage(load: number, cssHash = "a1b2c3"): string {
  return `
    <main>
      <button id="save" name="save">Save</button>
      <a href="/a?nocache=${load}" name="open">Open</a>
      <a href="/b?nocache=${load}" name="share">Share</a>
      <span role="button" tabindex="0" class="css-${cssHash}">Menu</span>
      <div role="button" tabindex="0" data-view-id="ember${40 + load}" aria-label="More">More</div>
      <div role="button" tabindex="0" data-view-id="ember${60 + load}" aria-label="Less">Less</div>
    </main>`;
}

/**
 * The crawl's tab as one frame, in a document of its own so it never
 * touches the side panel under test; every visit renders it again as a
 * new document (a new timeOrigin).
 */
export function verifyWorld() {
  let load = 0;
  let render = (n: number) => homePage(n);
  const page = document.implementation.createHTMLDocument("home");
  page.body.innerHTML = render(0);
  const facts = () => ({ timeOrigin: 1000 + load, navigationType: "reload" });
  const deps: SweepDeps = {
    async visit() {
      load++;
      page.body.innerHTML = render(load);
    },
    async frames() {
      return [{ frameId: 0, frameKey: "top" }];
    },
    async send<T>(
      _frameId: number,
      request: string,
      payload: Record<string, unknown>,
    ) {
      const data =
        request === "dom-config-verify-capture"
          ? verifyCapture(page, payload)
          : verifyReplay(page, payload);
      return {
        success: true,
        data: { ...data, navigationFacts: facts() } as T,
      };
    },
  };
  return {
    deps,
    release(next: (n: number) => string) {
      render = next;
    },
  };
}
