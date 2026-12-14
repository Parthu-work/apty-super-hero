import { beforeEach, describe, expect, it } from "vitest";
import {
  collectDiscoverableLinks,
  collectSafeNavigationCandidates,
  isReplayableRecordedControl,
  isSafeNavigationCandidate,
  isSafeToDiscover,
  recordedControlFor,
  recordedTargetOf,
  resolveDomPath,
} from "../health-links";
import { loadErpFixture } from "./fixtures/erp/load-fixture";

function setHtml(html: string) {
  document.body.innerHTML = html;
}

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("collectDiscoverableLinks", () => {
  it("collects same-origin links and marks them safe to discover", () => {
    setHtml(`<a href="/orders">Orders</a>`);

    const links = collectDiscoverableLinks(document);

    expect(links).toHaveLength(1);
    expect(links[0]?.sameOrigin).toBe(true);
    expect(links[0]?.looksDestructive).toBe(false);
    expect(isSafeToDiscover(links[0]!)).toBe(true);
  });

  it("never proposes a javascript:/mailto:/tel: href as a navigation target", () => {
    setHtml(`
      <a href="javascript:doSomething()">Run</a>
      <a href="mailto:test@example.com">Email</a>
      <a href="tel:+15551234567">Call</a>
      <a href="#section">Jump</a>
    `);

    const links = collectDiscoverableLinks(document);

    expect(links).toHaveLength(0);
  });

  it("flags a link as destructive by keyword and excludes it from safe discovery", () => {
    setHtml(`<a href="/orders/123/delete">Delete order</a>`);

    const links = collectDiscoverableLinks(document);

    expect(links[0]?.looksDestructive).toBe(true);
    expect(links[0]).not.toHaveProperty("destructiveReason");
    expect(isSafeToDiscover(links[0]!)).toBe(false);
  });

  it("flags logout/sign-out links as destructive even when the href itself looks harmless", () => {
    setHtml(
      `<a href="/session/end" aria-label="Log out of your account">Bye</a>`,
    );

    const links = collectDiscoverableLinks(document);

    expect(links[0]?.looksDestructive).toBe(true);
  });

  it("marks a cross-origin link as unsafe to discover, without treating it as destructive", () => {
    setHtml(`<a href="https://other-site.example/page">External</a>`);

    const links = collectDiscoverableLinks(document);

    expect(links[0]?.sameOrigin).toBe(false);
    expect(links[0]?.looksDestructive).toBe(false);
    expect(isSafeToDiscover(links[0]!)).toBe(false);
  });

  it("deduplicates links resolving to the same absolute URL", () => {
    setHtml(`
      <a href="/orders">Orders A</a>
      <a href="/orders">Orders B</a>
    `);

    const links = collectDiscoverableLinks(document);

    expect(links).toHaveLength(1);
  });

  it("bounds the number of links returned", () => {
    const links = Array.from(
      { length: 10 },
      (_, i) => `<a href="/page-${i}">Page ${i}</a>`,
    ).join("");
    setHtml(links);

    const result = collectDiscoverableLinks(document, { maxLinks: 3 });

    expect(result).toHaveLength(3);
  });
});

describe("collectSafeNavigationCandidates", () => {
  it("finds menu/tab/tree items that have no real href, inside a safe nav container", () => {
    setHtml(`
      <nav>
        <div role="menuitem">Customers</div>
        <div role="menuitem">Orders</div>
      </nav>
    `);

    const candidates = collectSafeNavigationCandidates(document);

    expect(candidates.map((c) => c.text)).toEqual(["Customers", "Orders"]);
    expect(candidates.every(isSafeNavigationCandidate)).toBe(true);
  });

  it("never proposes anything inside a <form>, even inside a nav-like container", () => {
    setHtml(`
      <nav>
        <form>
          <button role="menuitem">Should never appear</button>
        </form>
        <div role="menuitem">Should appear</div>
      </nav>
    `);

    const candidates = collectSafeNavigationCandidates(document);

    expect(candidates.map((c) => c.text)).toEqual(["Should appear"]);
  });

  it("never proposes a submit-like control", () => {
    setHtml(`
      <div role="tablist">
        <button type="submit" role="tab">Save and continue</button>
        <div role="tab">Details</div>
      </div>
    `);

    const candidates = collectSafeNavigationCandidates(document);

    expect(candidates.map((c) => c.text)).toEqual(["Details"]);
  });

  it("flags a destructive-looking item and excludes it from safe navigation", () => {
    setHtml(`
      <nav>
        <div role="menuitem">Delete customer</div>
      </nav>
    `);

    const candidates = collectSafeNavigationCandidates(document);

    expect(candidates[0]?.looksDestructive).toBe(true);
    expect(isSafeNavigationCandidate(candidates[0]!)).toBe(false);
  });

  it("proposes no control for a nav of list-item links: each link is visited by its URL (B1)", () => {
    const items = Array.from(
      { length: 10 },
      (_, i) => `<li><a href="/page-${i}">Page ${i}</a></li>`,
    ).join("");
    setHtml(`<nav><ul>${items}</ul></nav>`);

    expect(collectSafeNavigationCandidates(document)).toHaveLength(0);
    expect(collectDiscoverableLinks(document)).toHaveLength(10);
  });

  it("drops a menu item wrapped by a link, but keeps one whose anchor has no real href (B1)", () => {
    setHtml(`
      <nav>
        <a href="/orders"><span role="menuitem">Orders</span></a>
        <a href="#" role="menuitem">Customers</a>
        <li>Plain item</li>
        <li onclick="go()">Scripted item</li>
      </nav>
    `);

    expect(
      collectSafeNavigationCandidates(document).map((c) => c.text),
    ).toEqual(["Customers", "Scripted item"]);
  });

  it("ignores clickable-looking elements outside any safe nav container", () => {
    setHtml(`<div role="menuitem">Not inside a nav container</div>`);

    const candidates = collectSafeNavigationCandidates(document);

    expect(candidates).toHaveLength(0);
  });
});

describe("destructive check inside a privacy-masked container (B5)", () => {
  it("judges a masked menu item on its raw text, and reports only the verdict with redacted text", () => {
    setHtml(
      '<div class="fs-mask"><nav><a role="menuitem">Delete record</a></nav></div>',
    );

    const [candidate] = collectSafeNavigationCandidates(document);

    expect(candidate).toMatchObject({
      looksDestructive: true,
      text: "<redacted-text>",
    });
    expect(isSafeNavigationCandidate(candidate!)).toBe(false);
    expect(JSON.stringify(candidate)).not.toMatch(/delete/i);
  });

  it("judges a masked link on its raw text too", () => {
    setHtml(
      '<div class="fs-mask"><a href="/records/7">Delete record</a></div>',
    );

    const [link] = collectDiscoverableLinks(document);

    expect(link).toMatchObject({
      looksDestructive: true,
      text: "<redacted-text>",
    });
    expect(isSafeToDiscover(link!)).toBe(false);
    expect(JSON.stringify(link)).not.toMatch(/delete/i);
  });
});

describe("domPath (B2)", () => {
  it("is anchored at the document and resolves only to exactly one element", () => {
    setHtml(
      '<main><div><span role="menuitem">A</span></div></main><nav><div><span role="menuitem">B</span></div></nav>',
    );
    const [b] = collectSafeNavigationCandidates(document);

    expect(
      b!.domPath.startsWith("html:nth-of-type(1) > body:nth-of-type(1) > nav"),
    ).toBe(true);
    expect(resolveDomPath(document, b!.domPath)).toBe(
      document.querySelector("nav span"),
    );
    expect(resolveDomPath(document, "html > body > * > div > span")).toBeNull();
    expect(
      resolveDomPath(document, "div:nth-of-type(1) > span:nth-of-type(1)"),
    ).toBeNull();
  });

  it("anchors each shadow hop at its own root, with no depth cap", () => {
    setHtml("<x-shell></x-shell>");
    const shadow = document
      .querySelector("x-shell")!
      .attachShadow({ mode: "open" });
    shadow.innerHTML = `<nav>${"<div>".repeat(8)}<a role="menuitem">Deep</a>${"</div>".repeat(8)}</nav><div><a role="menuitem">Other</a></div>`;
    const [deep] = collectSafeNavigationCandidates(document);

    expect(deep!.domPath.split(" >>> ")[1]!.split(" > ")).toHaveLength(10);
    expect(resolveDomPath(document, deep!.domPath)).toBe(
      shadow.querySelector("nav a"),
    );
  });

  it("gives a control a salted targetId that changes with its text", () => {
    setHtml('<nav><div role="menuitem">Orders</div></nav>');
    const first = collectSafeNavigationCandidates(document, { salt: "a" })[0]!;
    const otherSalt = collectSafeNavigationCandidates(document, {
      salt: "b",
    })[0]!;
    document.querySelector("div")!.textContent = "Invoices";
    const renamed = collectSafeNavigationCandidates(document, {
      salt: "a",
    })[0]!;

    expect(first.targetId).toMatch(/^[0-9a-f]+$/);
    expect(otherSalt.targetId).not.toBe(first.targetId);
    expect(renamed.targetId).not.toBe(first.targetId);
  });
});

describe("discovery in the composed tree", () => {
  it("finds a navigation item inside a shadow root and gives it a path that resolves back to it", () => {
    setHtml("<x-shell></x-shell>");
    const shadow = document
      .querySelector("x-shell")!
      .attachShadow({ mode: "open" });
    shadow.innerHTML =
      '<nav><div role="menuitem">Orders</div><div role="menuitem">Customers</div></nav>';

    const candidates = collectSafeNavigationCandidates(document);

    expect(candidates.map((c) => c.text)).toEqual(["Orders", "Customers"]);
    expect(candidates[1]!.domPath).toContain(" >>> ");
    expect(resolveDomPath(document, candidates[1]!.domPath)).toBe(
      shadow.querySelectorAll('[role="menuitem"]')[1],
    );
  });

  it("finds an item slotted into a navigation container that lives in a shadow root", () => {
    setHtml('<x-menu><div role="menuitem">Invoices</div></x-menu>');
    document.querySelector("x-menu")!.attachShadow({ mode: "open" }).innerHTML =
      "<nav><slot></slot></nav>";

    expect(
      collectSafeNavigationCandidates(document).map((c) => c.text),
    ).toEqual(["Invoices"]);
  });

  it("finds anchors inside shadow roots, with a resolvable path", () => {
    setHtml("<x-app></x-app>");
    const shadow = document
      .querySelector("x-app")!
      .attachShadow({ mode: "open" });
    shadow.innerHTML = '<a href="/orders">Orders</a>';

    const [link] = collectDiscoverableLinks(document);

    expect(link?.absoluteUrl).toBe("http://localhost:3000/orders");
    expect(resolveDomPath(document, link!.domPath)).toBe(
      shadow.querySelector("a"),
    );
  });

  it("never proposes a setting toggle, even a rendered one (Infor LN's theme menu)", () => {
    loadErpFixture("infor-ids-shadow", {
      transform: (html) =>
        html.replace(
          'trigger-type="click" align="bottom, right" hidden=""',
          'trigger-type="click" align="bottom, right"',
        ),
    });

    const texts = collectSafeNavigationCandidates(document).map((c) => c.text);

    expect(texts).not.toContain("Light");
    expect(texts).not.toContain("Dark");
  });

  it("proposes LN's application tab from the portal workspace", () => {
    loadErpFixture("infor-portal-workspace");

    expect(
      collectSafeNavigationCandidates(document).some(
        (c) => c.role === "tab" && c.text === "LN",
      ),
    ).toBe(true);
  });

  it("skips items that are not rendered", () => {
    setHtml(
      '<nav><div role="menuitem">Shown</div><div role="menuitem" style="display:none">Closed</div></nav>',
    );

    expect(
      collectSafeNavigationCandidates(document).map((c) => c.text),
    ).toEqual(["Shown"]);
  });
});

describe("recorded path controls", () => {
  const clickPath = (element: Element): EventTarget[] => {
    const path: EventTarget[] = [];
    for (let node: Node | null = element; node; node = node.parentNode) {
      path.push(node);
    }
    return path;
  };

  it("takes a click on a cell's text to mean the grid cell, and keeps no text but the display label", () => {
    setHtml(
      `<div role="grid"><div role="row"><div role="gridcell"><span id="t">ACME Corp</span></div></div></div>`,
    );
    const target = recordedTargetOf(clickPath(document.getElementById("t")!));
    expect(target?.getAttribute("role")).toBe("gridcell");

    const control = recordedControlFor(target!, { salt: "s" });
    expect(resolveDomPath(document, control.domPath)).toBe(target);
    expect(control.domPath).not.toContain("ACME");
    expect(control.targetId).not.toContain("ACME");
    expect(control.label).toBe("ACME Corp");
    expect(isReplayableRecordedControl(control)).toBe(true);
  });

  it("takes the element clicked when no control encloses it, and nothing inside an excluded element", () => {
    setHtml(`<div id="shell"><p id="p">Text</p></div>`);
    const p = document.getElementById("p")!;
    expect(recordedTargetOf(clickPath(p))).toBe(p);
    expect(
      recordedTargetOf(clickPath(p), (element) => element.id === "shell"),
    ).toBeNull();
    expect(recordedTargetOf([document, window])).toBeNull();
  });

  it("never lets a replay click a destructive-looking or submit-like control", () => {
    setHtml(
      `<button id="del">Delete order</button>
       <form><button id="go" type="submit">Go</button></form>
       <div role="button" id="wrap"><input type="button" value="Run"></div>
       <button id="open">Open</button>`,
    );
    const of = (id: string) =>
      recordedControlFor(document.getElementById(id)!, { salt: "s" });
    expect(of("del").looksDestructive).toBe(true);
    expect(of("go").submitLike).toBe(true);
    expect(of("wrap").submitLike).toBe(true);
    for (const id of ["del", "go", "wrap"]) {
      expect(isReplayableRecordedControl(of(id))).toBe(false);
    }
    expect(isReplayableRecordedControl(of("open"))).toBe(true);
  });
});
