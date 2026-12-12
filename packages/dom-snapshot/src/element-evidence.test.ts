import { afterEach, describe, expect, it } from "vitest";
import {
  collectElementRecords,
  type ElementRecord,
  hashWithSalt,
  isInteractiveElement,
  isPresent,
  minimiseValue,
  presenceIndex,
} from "./element-evidence.js";

const OPTIONS = { salt: "capture-1", frameKey: "top" };

function render(html: string): void {
  document.body.innerHTML = html;
}

function collect(options: Partial<typeof OPTIONS> = {}) {
  return collectElementRecords(document, { ...OPTIONS, ...options });
}

function keysOf(records: readonly ElementRecord[]): string[] {
  return records.map((record) => record.key);
}

function attribute(record: ElementRecord, name: string): string | undefined {
  return record.attributes.find((a) => a.name === name)?.value;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("collectElementRecords: correlation keys", () => {
  const form = (n: number) => `
    <main>
      <h2>Patient details</h2>
      <label for="mat-input-${n}">First name</label>
      <input id="mat-input-${n}" type="text">
      <button id=":r${n}:" data-testid="save">Save</button>
    </main>`;

  it("keeps the same keys across a reload that renumbers every id", () => {
    render(form(0));
    const first = collect().records;
    render(form(17));
    const second = collect().records;

    expect(first).toHaveLength(2);
    expect(keysOf(second)).toEqual(keysOf(first));
    expect(attribute(first[1]!, "id")).toBe(":r0:");
  });

  it("tells apart two Edit buttons in different landmarks", () => {
    render(`
      <nav aria-label="Primary"><button>Edit</button></nav>
      <main><button>Edit</button></main>`);

    const [inNav, inMain] = collect().records;

    expect(inNav!.key).not.toBe(inMain!.key);
    expect(inNav!.keyParts.name).toBe(inMain!.keyParts.name);
    expect(inNav!.importance).toBe("chrome");
    expect(inMain!.importance).toBe("control");
  });

  it("separates the same name under different preceding headings", () => {
    render(`
      <main>
        <h2>Billing</h2><button>Edit</button>
        <h2>Shipping</h2><button>Edit</button>
      </main>`);

    const [billing, shipping] = collect().records;

    expect(billing!.key).not.toBe(shipping!.key);
  });

  it("masks digit runs, so Order 123 and Order 456 share a key", () => {
    render("<main><button>Order 123</button></main>");
    const [first] = collect().records;
    render("<main><button>order   456</button></main>");
    const [second] = collect().records;

    expect(second!.key).toBe(first!.key);
  });

  it("changes every hashed part with the salt", () => {
    render("<main><h1>Orders</h1><button>Save</button></main>");

    const [a] = collect({ salt: "one" }).records;
    const [b] = collect({ salt: "two" }).records;

    expect(a!.key).not.toBe(b!.key);
    expect(a!.keyParts.name).toBe(hashWithSalt("one", "save"));
    expect(b!.keyParts.heading).toBe(hashWithSalt("two", "orders"));
  });

  it("never carries position, and a test attribute tells same-named controls apart", () => {
    render(`
      <main>
        <button data-testid="approve-top">Go</button>
        <button data-testid="approve-bottom">Go</button>
      </main>`);

    const [top, bottom] = collect().records;

    expect(top!.key).not.toBe(bottom!.key);
    expect(top!.key).not.toMatch(/nth|:\d+\)/);
  });

  it("starts with the frame key and keys inputs by type", () => {
    render('<input type="checkbox" aria-label="Remember">');

    const [record] = collect({ frameKey: "frame:app" }).records;

    expect(record!.key.startsWith("frame:app|")).toBe(true);
    expect(record!.keyParts.tag).toBe("input:checkbox");
    expect(record!.type).toBe("checkbox");
  });
});

describe("collectElementRecords: groups", () => {
  it("makes identical table-row controls one repeated group with ordinals in document order", () => {
    render(`
      <main><table><tbody>
        <tr><td>Order 101</td><td><button>Edit</button></td></tr>
        <tr><td>Order 102</td><td><button>Edit</button></td></tr>
        <tr><td>Order 103</td><td><button>Edit</button></td></tr>
      </tbody></table><button>Add order</button></main>`);

    const { records } = collect();
    const rows = records.slice(0, 3);

    expect(new Set(keysOf(rows)).size).toBe(1);
    expect(rows.map((r) => r.group)).toEqual([
      { id: rows[0]!.key, size: 3, ordinal: 0 },
      { id: rows[0]!.key, size: 3, ordinal: 1 },
      { id: rows[0]!.key, size: 3, ordinal: 2 },
    ]);
    expect(rows.every((r) => r.importance === "repeated")).toBe(true);
    expect(records[3]!.group).toEqual({
      id: records[3]!.key,
      size: 1,
      ordinal: 0,
    });
    expect(records[3]!.importance).toBe("control");
  });

  it("treats a page header as chrome but not an article's header", () => {
    render(`
      <header><a href="/home">Home</a></header>
      <main><article><header><a href="/post">Read</a></header></article></main>`);

    const [home, read] = collect().records;

    expect(home!.importance).toBe("chrome");
    expect(read!.importance).toBe("control");
    expect(read!.keyParts.landmark).toBe("main:");
  });
});

describe("collectElementRecords: accessible name", () => {
  it("prefers aria-labelledby, then aria-label, then text", () => {
    render(`
      <span id="lbl">Delete row</span>
      <button aria-labelledby="lbl" aria-label="Remove">X</button>
      <button aria-label="Remove">X</button>`);

    const [labelled, labelledByAria] = collect().records;

    expect(labelled!.accessibleName.hash).toBe(
      hashWithSalt(OPTIONS.salt, "delete row"),
    );
    expect(labelledByAria!.accessibleName.hash).toBe(
      hashWithSalt(OPTIONS.salt, "remove"),
    );
  });

  it("names a submit input by its value and a field by its label, never by its typed value", () => {
    render(`
      <label>Email <input type="email" value="jane@example.com"></label>
      <input type="submit" value="Send">`);

    const [field, submit] = collect().records;

    expect(field!.accessibleName.hash).toBe(
      hashWithSalt(OPTIONS.salt, "email"),
    );
    expect(submit!.accessibleName.hash).toBe(
      hashWithSalt(OPTIONS.salt, "send"),
    );
    expect(attribute(field!, "value")).toBeUndefined();
  });

  it("grades names: empty, generic, digits and good", () => {
    render(`
      <button></button><button>Click here</button>
      <button>42</button><button>Save</button>`);

    expect(collect().records.map((r) => r.accessibleName.quality)).toEqual([
      "empty",
      "generic",
      "digits",
      "good",
    ]);
  });
});

describe("collectElementRecords: privacy", () => {
  it("keeps identifier-shaped values verbatim and shapes the rest", () => {
    render(
      '<button id="save-btn" class="btn btn-primary" title="john@x.com" data-row="Jane Smith">Save</button>',
    );

    const [record] = collect().records;

    expect(attribute(record!, "id")).toBe("save-btn");
    expect(attribute(record!, "class")).toBe("btn btn-primary");
    expect(attribute(record!, "title")).toMatch(/^#h:[0-9a-z]+:pii$/);
    expect(attribute(record!, "data-row")).toMatch(/^#h:[0-9a-z]+:text$/);
  });

  it("hashes single-word text attributes, which can still be a name", () => {
    render(
      '<button title="Jane" alt="Smith" aria-label="Jane" data-x="ok">Save</button>',
    );

    const [record] = collect().records;

    expect(attribute(record!, "title")).toMatch(/^#h:/);
    expect(attribute(record!, "aria-label")).toBe(attribute(record!, "title"));
    expect(attribute(record!, "data-x")).toBe("ok");
    expect(JSON.stringify(record)).not.toMatch(/Jane|Smith/);
  });

  it("lets no page text leave in a record", () => {
    render(
      '<main><h1>Chart for Jane Smith</h1><button aria-label="Call Jane Smith">Call</button></main>',
    );

    expect(JSON.stringify(collect())).not.toMatch(/Jane|Smith|Chart/);
  });

  it("shapes every value inside a container the page marks private", () => {
    render('<div data-pii><button id="save-btn">Save</button></div>');

    const [record] = collect().records;

    expect(attribute(record!, "id")).toMatch(/^#h:/);
  });

  it("shapes secret-named attributes even when identifier-shaped", () => {
    render('<button data-session-id="abc">Go</button>');

    expect(attribute(collect().records[0]!, "data-session-id")).toMatch(/^#h:/);
  });

  it("bounds attributes to 24 and drops inline handlers and styles", () => {
    const many = Array.from({ length: 30 }, (_, i) => `data-a${i}="v"`).join(
      " ",
    );
    render(`<button onclick="steal()" style="color:red" ${many}>Go</button>`);

    const { attributes } = collect().records[0]!;

    expect(attributes).toHaveLength(24);
    expect(
      attributes.some((a) => a.name === "onclick" || a.name === "style"),
    ).toBe(false);
  });
});

describe("minimiseValue", () => {
  it("keeps identifiers and shapes PII, record numbers, GUIDs and free text", () => {
    expect(minimiseValue("save-btn", "s")).toBe("save-btn");
    expect(minimiseValue("toolbar.actions[0]", "s")).toBe("toolbar.actions[0]");
    expect(minimiseValue("/patients/1234", "s")).toMatch(/:url$/);
    expect(minimiseValue("patients/1234/chart", "s")).toMatch(/^#h:/);
    expect(minimiseValue("john@x.com", "s")).toMatch(/:pii$/);
    expect(minimiseValue("order-123456", "s")).toMatch(/:pii$/);
    expect(minimiseValue("123456", "s")).toMatch(/:digits$/);
    expect(minimiseValue("3f2504e0-4f89-11d3-9a0c-0305e82c3301", "s")).toMatch(
      /:guid$/,
    );
    expect(minimiseValue("https://x.test/a?q=1", "s")).toMatch(/:url$/);
    expect(minimiseValue("two words", "s")).toMatch(/:text$/);
    expect(minimiseValue("", "s")).toBe("");
  });

  it("gives equal values equal tokens under one salt only", () => {
    expect(minimiseValue("a b", "s")).toBe(minimiseValue("a b", "s"));
    expect(minimiseValue("a b", "s")).not.toBe(minimiseValue("a b", "t"));
  });
});

describe("collectElementRecords: budgets and reach", () => {
  const buttons = (n: number) =>
    Array.from({ length: n }, (_, i) => `<button>B${i}</button>`).join("");

  it("marks the result partial when the element budget stops the walk", () => {
    render(buttons(5));

    const capped = collectElementRecords(document, {
      ...OPTIONS,
      maxElements: 3,
    });
    const exact = collectElementRecords(document, {
      ...OPTIONS,
      maxElements: 5,
    });

    expect(capped.records).toHaveLength(3);
    expect(capped.partial).toBe(true);
    expect(exact.records).toHaveLength(5);
    expect(exact.partial).toBe(false);
  });

  it("marks the result partial when the walk budget runs out", () => {
    render(buttons(5));

    const result = collectElementRecords(document, { ...OPTIONS, maxWalk: 4 });

    expect(result.partial).toBe(true);
    expect(result.walked).toBe(4);
  });

  it("adds each open shadow host's key to the chain of the elements inside", () => {
    render("<nav><x-menu></x-menu></nav><main><x-menu></x-menu></main>");
    for (const host of Array.from(document.querySelectorAll("x-menu"))) {
      host.attachShadow({ mode: "open" }).innerHTML = "<button>Open</button>";
    }

    const { records, closedShadowSuspects } = collect();
    const [inNav, inMain] = records;

    expect(inNav!.hostChainKeys).toHaveLength(1);
    expect(inNav!.keyParts.hostChain).toEqual([
      hashWithSalt(OPTIONS.salt, inNav!.hostChainKeys[0]!),
    ]);
    expect(inNav!.reach.shadow).toBe("open");
    expect(inNav!.key).not.toBe(inMain!.key);
    expect(closedShadowSuspects).toBe(0);
  });

  it("counts custom elements with no open root as closed-shadow suspects and records nothing inside them", () => {
    render("<x-secret></x-secret><x-plain>text</x-plain>");
    const closed = document.querySelector("x-secret")!.attachShadow({
      mode: "closed",
    });
    closed.innerHTML = "<button>Hidden</button>";

    const result = collect();

    expect(result.records).toEqual([]);
    expect(result.closedShadowSuspects).toBe(2);
  });

  it("records inert and aria-hidden reachability", () => {
    render(
      '<div inert><button>A</button></div><div aria-hidden="true"><button>B</button></div>',
    );

    const [inert, hidden] = collect().records;

    expect(inert!.reach).toMatchObject({
      inert: true,
      ariaHiddenClickable: false,
    });
    expect(hidden!.reach).toMatchObject({
      inert: false,
      ariaHiddenClickable: true,
    });
  });

  it("leaves out the Agent's own UI and Settings-listed roots", () => {
    render(
      '<div id="apty-agent-content-root"><button>Ask</button></div><div class="vendor-chat"><button>Chat</button></div><button>Save</button>',
    );

    const result = collectElementRecords(document, {
      ...OPTIONS,
      ignoredRoots: ["class:vendor-chat"],
    });

    expect(result.records).toHaveLength(1);
    expect(result.records[0]!.accessibleName.hash).toBe(
      hashWithSalt(OPTIONS.salt, "save"),
    );
  });

  it("records ancestors with minimised ids and stable classes only", () => {
    render(
      '<div id="panel-7" class="card css-1x2y3z"><span><button>Go</button></span></div>',
    );

    const { ancestors } = collect().records[0]!;

    expect(ancestors.map((a) => a.tag)).toEqual(["span", "div", "body"]);
    expect(ancestors[1]).toEqual({
      tag: "div",
      id: "panel-7",
      stableClasses: ["card"],
      role: null,
    });
  });
});

describe("isInteractiveElement", () => {
  const element = (html: string) => {
    render(html);
    return document.body.firstElementChild!;
  };

  it.each([
    ['<a href="/x">x</a>', true],
    ["<a>x</a>", false],
    ['<input type="hidden">', false],
    ["<input>", true],
    ["<summary>s</summary>", true],
    ['<div contenteditable="">x</div>', true],
    ['<div contenteditable="false">x</div>', false],
    ['<div role="tab">x</div>', true],
    ['<div role="presentation">x</div>', false],
    ['<div tabindex="0">x</div>', true],
    ['<div tabindex="-1">x</div>', false],
    ["<div>x</div>", false],
  ])("%s → %s", (html, expected) => {
    expect(isInteractiveElement(element(html))).toBe(expected);
  });

  it("asks the click-listener probe only about otherwise inert elements", () => {
    const asked: Element[] = [];
    const probe = (el: Element) => {
      asked.push(el);
      return true;
    };

    expect(isInteractiveElement(element("<div>x</div>"), probe)).toBe(true);
    expect(isInteractiveElement(element("<button>x</button>"), probe)).toBe(
      true,
    );
    expect(asked).toHaveLength(1);
  });
});

describe("presenceIndex", () => {
  it("answers presence by key, counting a group's members", () => {
    render(
      "<main><button>Edit</button><button>Edit</button><button>Save</button></main>",
    );
    const { records } = collect();
    const index = presenceIndex(records);

    expect(index.get(records[0]!.key)).toBe(2);
    expect(isPresent(records[2]!.key, index)).toBe(true);
    expect(isPresent("top||button||n:x|l:|h:|t:", index)).toBe(false);
  });
});
