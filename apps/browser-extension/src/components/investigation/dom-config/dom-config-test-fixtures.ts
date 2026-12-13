/** Captures and crawl outcomes shared by the DOM Config card tests. */
import {
  buildReportFromCapture,
  type DomConfigApplicationCapture,
  type DomConfigCaptureOutcome,
  type DomProfileV2,
} from "@apty/browser-runtime/apty/dom-config/index";
import type {
  ClickPath,
  SweepDeps,
} from "@apty/browser-runtime/apty/dom-verify/index";
import {
  collectSafeNavigationCandidates,
  isSafeNavigationCandidate,
  locateDomPath,
  safeNavigationCandidateFor,
} from "@apty/dom-snapshot";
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
        clickPath: null,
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

const MENU = `<nav role="menu" aria-label="Sections"><div role="menuitem">Reports</div></nav>`;

/** The screen only the Reports menu item opens: an id that changes per load. */
function reportsView(load: number): string {
  return `<h1>Reports</h1><button id="run-q${"xyzw"[load % 4]}" name="run">Run</button>`;
}

const CRAWL_SALT = "crawl-salt";

/**
 * The crawl's tab as one frame, in a document of its own so it never
 * touches the side panel under test; every visit renders it again as a
 * new document (a new timeOrigin). With `menu`, a Reports menu item opens
 * a screen only a click reaches; a click passes the frame's own checks.
 * The fingerprint is the heading, "home" without one.
 */
export function verifyWorld({ menu = false }: { menu?: boolean } = {}) {
  let load = 0;
  let render = (n: number) => homePage(n);
  const page = document.implementation.createHTMLDocument("home");
  const show = () => {
    page.body.innerHTML = `${menu ? MENU : ""}${render(load)}`;
    const shown = load;
    page.querySelector('[role="menuitem"]')?.addEventListener("click", () => {
      page.querySelector("main")!.innerHTML = reportsView(shown);
    });
  };
  show();
  const facts = () => ({ timeOrigin: 1000 + load, navigationType: "reload" });
  const clicks: string[] = [];
  const deps: SweepDeps = {
    async visit() {
      load++;
      show();
    },
    async frames() {
      return [{ frameId: 0, frameKey: "top" }];
    },
    async click(step, salt) {
      const { element } = locateDomPath(page, step.domPath);
      const candidate =
        element && safeNavigationCandidateFor(element, page, { salt });
      if (
        !element ||
        !candidate ||
        !isSafeNavigationCandidate(candidate) ||
        candidate.targetId !== step.targetId
      ) {
        return { clicked: false, reason: "refused" };
      }
      (element as HTMLElement).click();
      clicks.push(step.domPath);
      return { clicked: true };
    },
    async fingerprint() {
      return page.querySelector("h1")?.textContent ?? "home";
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
    clicks,
    release(next: (n: number) => string) {
      render = next;
    },
    /** The path the crawl recorded to the Reports screen, from the page as first shown. */
    reportsPath(): ClickPath {
      const [item] = collectSafeNavigationCandidates(page, {
        salt: CRAWL_SALT,
      });
      return {
        startUrl: `${ORIGIN}/home`,
        startFingerprint: "home",
        salt: CRAWL_SALT,
        steps: [
          {
            frameKey: "top",
            domPath: item!.domPath,
            targetId: item!.targetId,
            fingerprint: "Reports",
          },
        ],
      };
    },
  };
}

export const REPORTS_PAGE = `${ORIGIN}/home [state-1]`;

/**
 * A crawl that reached Reports by a click, with two pages added by hand:
 * one captured on /home showing the state a fresh load shows, and one
 * whose URL could not be kept.
 */
export function clickAndManualOutcome(
  world: ReturnType<typeof verifyWorld>,
): DomConfigCaptureOutcome {
  const home = CAPTURE.pages[0]!;
  const runs = home.runs.map((run) => ({
    ...run,
    meta: { ...run.meta, stateFingerprint: "home" },
  }));
  const capture: DomConfigApplicationCapture = {
    ...CAPTURE,
    pages: [
      home,
      { pageId: REPORTS_PAGE, label: REPORTS_PAGE, runs: home.runs },
      {
        pageId: "Home by hand",
        label: "Home by hand",
        runs,
        origin: "manual",
        freshUrl: `${ORIGIN}/home`,
      },
      { pageId: "Record", label: "Record", runs, origin: "manual" },
    ],
  };
  const base = outcome() as Extract<
    DomConfigCaptureOutcome,
    { available: true }
  >;
  return outcome({
    capture,
    states: [
      ...base.states,
      {
        ...base.states[0]!,
        pageId: REPORTS_PAGE,
        url: null,
        clickPath: world.reportsPath(),
      },
    ],
    ...buildReportFromCapture(capture),
  });
}
