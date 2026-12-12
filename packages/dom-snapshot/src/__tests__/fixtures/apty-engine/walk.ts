/**
 * How the engine parity fixtures are enumerated, shared by the vector
 * generator (`tooling/scripts/apty-engine-vectors.mjs`, which bundles this
 * file next to apty-dap's engine), the Chromium parity check and the
 * Vitest parity test: an element's number is its position in this walk, so
 * all three must walk identically.
 *
 * Document order through the composed tree: an element, then its shadow
 * root's children (open, or closed and registered by the fixture in
 * `window.__aptyClosedRoots`), then a frame's document, then its own
 * children.
 */

export const INTERACTIVE_SELECTOR =
  'a[href], button, input, select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [onclick], [tabindex]';

type FixtureWindow = Window & { __aptyClosedRoots?: ShadowRoot[] };

export function fixtureShadowRoot(element: Element): ShadowRoot | null {
  if (element.shadowRoot) return element.shadowRoot;
  const view = element.ownerDocument.defaultView as FixtureWindow | null;
  return view?.__aptyClosedRoots?.find((root) => root.host === element) ?? null;
}

export function isFrameElement(element: Element): boolean {
  return element.tagName === "IFRAME" || element.tagName === "FRAME";
}

export function composedElements(doc: Document): Element[] {
  const out: Element[] = [];
  const visit = (element: Element) => {
    out.push(element);
    const root = fixtureShadowRoot(element);
    if (root) for (const child of Array.from(root.children)) visit(child);
    if (isFrameElement(element)) {
      const inner = (element as HTMLIFrameElement).contentDocument;
      if (inner?.documentElement) visit(inner.documentElement);
    }
    for (const child of Array.from(element.children)) visit(child);
  };
  if (doc.documentElement) visit(doc.documentElement);
  return out;
}

/**
 * apty-dap `libs/client/utilities/src/dom/shadow-dom.ts:77-85`
 * `getShadowHostPath`, with the ShadowRoot class taken from the element's
 * own window, as it is for a content script running in that frame.
 */
export function shadowHostPath(element: Element): Element[] {
  const view = element.ownerDocument.defaultView as
    | (Window & { ShadowRoot: typeof ShadowRoot })
    | null;
  const ShadowRootClass = view?.ShadowRoot ?? ShadowRoot;
  const hosts: Element[] = [];
  let root = element.getRootNode();
  while (root instanceof ShadowRootClass) {
    hosts.push(root.host);
    root = root.host.getRootNode();
  }
  return hosts.reverse();
}

/** Nothing in the fixture depends on layout: no frame, and every element under `<body>` is rendered. */
export function isLayoutFree(doc: Document): boolean {
  const all = composedElements(doc);
  if (all.some(isFrameElement)) return false;
  return all
    .filter((element) => doc.body?.contains(element) || !doc.contains(element))
    .every((element) =>
      (
        element as Element & {
          checkVisibility: (options: object) => boolean;
        }
      ).checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true }),
    );
}
