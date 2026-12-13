import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { composedTreeElements } from "../composed-tree";
import { collectDomProfile } from "../dom-profile-collector";
import {
  __resetDomHealthRegistryForTests,
  collectDomHealthSnapshot,
} from "../health-collector";

const PAGE_ELEMENTS = 200_000;
const MAX_TOTAL_ELEMENTS = 50_000;
/** Generous over the 16 ms slice: a GC pause in jsdom is not the collector's. The unfixed walk held the page for seconds. */
const MAX_GAP_MS = 250;

/** One ignored root before the element ceiling and one after it, 200,000 elements between. */
function buildLargePage(): void {
  document.body.innerHTML = '<div id="walkme-player"><p></p></div>';
  const section = document.createElement("section");
  for (let i = 0; i < 999; i++) section.append(document.createElement("div"));
  const sections = document.createDocumentFragment();
  for (let i = 0; i < PAGE_ELEMENTS / 1000; i++) {
    sections.append(section.cloneNode(true));
  }
  document.body.append(sections);
  document.body.append(document.createElement("apty-widget"));
}

/** The longest stretch the page's event loop was held while `run` ran. */
async function longestHold(run: () => Promise<unknown>): Promise<number> {
  let longest = 0;
  let last = performance.now();
  let beating = true;
  const beat = () => {
    const at = performance.now();
    longest = Math.max(longest, at - last);
    last = at;
    if (beating) setTimeout(beat, 0);
  };
  setTimeout(beat, 0);
  await run();
  beating = false;
  return longest;
}

describe("one budgeted walk on a 200,000-element page (B17)", () => {
  beforeAll(() => {
    buildLargePage();
    // jsdom's getComputedStyle costs ~0.1 ms an element; the walk, not styles, is under test.
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      zIndex: "auto",
      position: "static",
      getPropertyValue: () => "",
    } as unknown as CSSStyleDeclaration);
  });
  afterAll(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });
  beforeEach(() => __resetDomHealthRegistryForTests());

  it("the DOM profile collector yields to the page throughout and still finds every ignored root", async () => {
    let profile: Awaited<ReturnType<typeof collectDomProfile>> | undefined;
    const hold = await longestHold(async () => {
      profile = await collectDomProfile(document, {
        maxTotalElements: MAX_TOTAL_ELEMENTS,
        timeBudgetMs: 60_000,
      });
    });

    expect(hold).toBeLessThan(MAX_GAP_MS);
    expect(profile!.meta?.elementCount).toBe(MAX_TOTAL_ELEMENTS);
    expect(profile!.meta?.excludedRoots?.map((e) => e.matcher)).toEqual([
      "id:walkme-",
      "tag:apty-widget",
    ]);
    expect(profile!.meta?.aptyPresent).toBe(true);
  }, 30_000);

  it("the DOM Health collector yields to the page throughout and still finds every ignored root", async () => {
    let snapshot:
      | Awaited<ReturnType<typeof collectDomHealthSnapshot>>
      | undefined;
    const hold = await longestHold(async () => {
      snapshot = await collectDomHealthSnapshot(document, {
        maxTotalElements: MAX_TOTAL_ELEMENTS,
        timeBudgetMs: 60_000,
      });
    });

    expect(hold).toBeLessThan(MAX_GAP_MS);
    expect(snapshot!.performance.longestStepMs).toBeLessThan(MAX_GAP_MS);
    expect(snapshot!.excludedRoots.map((e) => e.matcher)).toEqual([
      "id:walkme-",
      "tag:apty-widget",
    ]);
    expect(snapshot!.performance.partialReasons).toEqual([
      `Element ceiling of ${MAX_TOTAL_ELEMENTS} reached; elements after it were not counted or analyzed.`,
    ]);
  }, 30_000);
});

describe("composedTreeElements", () => {
  it("goes on past an element removed while the walk was paused on it, and counts it", () => {
    document.body.innerHTML =
      '<div id="a"><span id="a1"></span></div><div id="b"></div><div id="c"></div>';
    const stats = { shadowRootsEntered: 0, disconnected: 0 };
    const seen: string[] = [];
    for (const { element } of composedTreeElements(document.body, { stats })) {
      seen.push(element.id || element.localName);
      if (element.id === "a") element.remove();
    }
    expect(seen).toEqual(["body", "a", "b", "c"]);
    expect(stats.disconnected).toBe(1);
  });

  it("does not enter a subtree `skipSubtree` matches", () => {
    document.body.innerHTML =
      '<div id="skip"><span id="inner"></span></div><p id="after"></p>';
    const seen = [
      ...composedTreeElements(document.body, {
        skipSubtree: (element) => element.id === "skip",
      }),
    ].map(
      ({ element, skipped }) =>
        `${element.id || element.localName}${skipped ? "*" : ""}`,
    );
    expect(seen).toEqual(["body", "skip*", "after"]);
  });
});
