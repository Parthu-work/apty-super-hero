/**
 * SE flow WP15 (D-3): what the 5.x and 4.x case matrices share. A fake
 * content host that sends ETags and records each request, a case run on a
 * page that settles the card, and the checks every case must pass.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { basename } from "node:path";
import { loadAgentCore } from "../scripts/load-packages.mjs";
import {
  openSidePanel,
  openVerdictDetails,
  sendChat,
  startServer,
} from "./harness.mjs";

const NOT_FOUND = JSON.stringify({ message: "No data found", status: 404 });

/**
 * A content host for `routes()` (path to body), with per-path `overrides`
 * a test swaps in. Answers If-None-Match with 304. `served` keeps every
 * request: path, method, cookie, token=, whether it was conditional, the
 * body bytes sent, and when it opened and finished (host clock).
 * A path in `stalls` gets its headers and one byte, then nothing: `held`
 * lists those requests, when each came and when the client dropped it.
 */
export async function startContentHost(routes) {
  const served = [];
  const overrides = new Map();
  /** path → HTTP status to answer with instead of 200 (D-26). */
  const statuses = new Map();
  const stalls = new Set();
  const held = [];
  const host = await startServer((req, res) => {
    const url = new URL(req.url, "http://x");
    const record = {
      path: url.pathname,
      method: req.method,
      cookie: req.headers.cookie,
      token: url.searchParams.has("token")
        ? url.searchParams.get("token")
        : undefined,
      conditional: Boolean(
        req.headers["if-none-match"] || req.headers["if-modified-since"],
      ),
      bytes: 0,
      openedAt: Date.now(),
      endedAt: undefined,
    };
    served.push(record);
    res.on("close", () => {
      record.endedAt = Date.now();
    });
    if (stalls.has(url.pathname)) {
      const entry = { path: url.pathname, at: Date.now(), closed: false };
      held.push(entry);
      res.on("close", () => {
        entry.closed = true;
        entry.closedAt = Date.now();
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.write("[");
      return;
    }
    const body =
      overrides.get(url.pathname) ?? routes()[url.pathname] ?? NOT_FOUND;
    const etag = `"${createHash("sha256").update(body).digest("hex").slice(0, 16)}"`;
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { etag });
      res.end();
      return;
    }
    res.writeHead(statuses.get(url.pathname) ?? 200, {
      "content-type": "application/json",
      etag,
    });
    record.bytes = Buffer.byteLength(body);
    res.end(body);
  });
  return { host, served, overrides, statuses, stalls, held };
}

/** Records, from the panel's clock, when the first row and the result card appear. */
async function watchPanel(panel, resultName) {
  await panel.evaluate((name) => {
    const times = {};
    const rows = {};
    window.__wp15 = times;
    window.__wp15Rows = rows;
    const check = () => {
      const now = performance.now();
      const shown = document.querySelectorAll(
        '[data-testid="checklist-progress"] li[data-row-id]',
      );
      if (shown.length) times.firstRow ??= now;
      if (document.querySelector('[data-testid="intake-card"]')) {
        times.intake ??= now;
      }
      // B7: when the card's Run checks can be pressed. The form's aria-busy
      // leaves out a value the SE still has to type.
      const form = document.querySelector('[data-testid="intake-card"] form');
      if (form && form.getAttribute("aria-busy") === "false") {
        times.runEnabled ??= now;
      }
      for (const li of shown) {
        rows[li.getAttribute("data-row-id")] = li.textContent ?? "";
      }
      if (document.querySelector(`[aria-label="${name}"]`)) {
        times.result ??= now;
      }
    };
    new MutationObserver(check).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  }, resultName);
}

/**
 * One case on a page `open()` returns: the settled card and what it cost.
 * S-AUTO needs the affected user's ID (WP8), which the SE gives in the
 * intake. With `keep` the page and panel stay open for a follow-up.
 */
export async function runCase(
  { browser, model, served },
  {
    open,
    message,
    title,
    userId,
    keep = false,
    settings = {},
    beforeSend,
    kind,
  },
) {
  const page = await open();
  const panel = await openSidePanel(browser, model, page, settings);
  await watchPanel(panel, title);
  await beforeSend?.(panel);
  const modelBefore = model.requests.length;
  const servedBefore = served.length;
  const sentAt = await panel.evaluate(() => performance.now());
  await sendChat(panel, message);
  const card = panel.getByRole("region", { name: title });
  const cards = panel.getByTestId("intake-card");
  // The kind question (owner 3b) is an intake card too; the IDs card is the one without it.
  const intake = cards
    .filter({ hasNot: panel.getByRole("radiogroup") })
    .first();
  const appears = (other) =>
    Promise.race([
      card.waitFor({ timeout: 45_000 }),
      other.waitFor({ timeout: 45_000 }),
    ]).catch(() => undefined);
  // Owner B7 (2026-12-05): Run checks is usable within 500 ms of the first
  // card. Playwright's click itself can wait ~2 s here: the panel is a
  // background tab, which headless Chrome gives no animation frames.
  const assertRunSoon = async () => {
    const { intake: shownAt, runEnabled } = await panel.evaluate(
      () => window.__wp15,
    );
    assert.ok(
      runEnabled !== undefined && runEnabled - shownAt <= 500,
      `Run checks enabled ${Math.round(runEnabled - shownAt)} ms after the intake card`,
    );
  };
  await appears(cards.first());
  let kindAsked;
  if (kind) {
    const ask = cards.first();
    await ask
      .getByRole("radiogroup", { name: "Which kind of item is it?" })
      .waitFor({ timeout: 45_000 });
    kindAsked = {
      choices: await ask
        .getByRole("radio")
        .evaluateAll((radios) =>
          radios.map((r) => r.closest("label")?.textContent ?? ""),
        ),
      readBefore: served.slice(servedBefore).map((r) => r.path),
      modelBefore: model.requests.length - modelBefore,
    };
    await ask.getByRole("radio", { name: kind }).check();
    await ask.getByRole("button", { name: "Run checks" }).click();
    await assertRunSoon();
    await appears(intake);
  }
  if (await intake.count()) {
    const user = intake.getByLabel(/User ID/);
    if (userId && (await user.count())) await user.fill(userId);
    await intake.getByRole("button", { name: "Run checks" }).click();
    await assertRunSoon();
  }
  await card.waitFor({ timeout: 45_000 }).catch(async (error) => {
    const shown = await panel
      .getByRole("region")
      .evaluateAll((regions) =>
        regions.map((r) => r.getAttribute("aria-label")),
      );
    throw new Error(`${error.message}\ncards shown: ${JSON.stringify(shown)}`);
  });
  await card.getByTestId("case-result").waitFor({ timeout: 45_000 });
  // Owner U-1: every row the live checklist showed stays above the result.
  const liveIds = await panel.evaluate(() => Object.keys(window.__wp15Rows));
  const keptRowIds = await until(
    async () => {
      const kept = await keptChecklistIds(panel);
      return liveIds.every((id) => kept.includes(id)) ? kept : undefined;
    },
    5_000,
    "every live checklist row kept above the result",
  );
  await openVerdictDetails(card);
  const requests = served.slice(servedBefore);
  const times = await panel.evaluate(() => window.__wp15);
  const out = {
    page,
    panel,
    card,
    kindAsked,
    requests,
    modelRequests: model.requests.length - modelBefore,
    times,
    budget: caseBudget(requests, times, sentAt),
    // Passed and info rows show only in the live checklist, which the
    // result replaces: each row's last text as it was shown.
    rowsSeen: await panel.evaluate(() => Object.values(window.__wp15Rows)),
    // Each row's id, `version:ruleId:subject`, as the live checklist showed it.
    rowIds: liveIds,
    keptRowIds,
    issues: await card
      .locator('[data-testid="case-result"] li[data-rule-id]')
      .evaluateAll((items) =>
        items.map((li) => li.getAttribute("data-rule-id")),
      ),
    // WP13: the rule IDs whose row offers "Was this right?", and where a
    // mark is missing on an issue or present on a possible cause.
    marked: await card
      .locator(
        '[data-testid="case-result"] li[data-rule-id]:has([data-testid="issue-mark"])',
      )
      .evaluateAll((items) =>
        items.map((li) => li.getAttribute("data-rule-id")),
      ),
    markErrors: await card
      .locator('[data-testid="case-result"] li[data-rule-id]')
      .evaluateAll((items) =>
        items.flatMap((li) => {
          // The card is a <section> too: only the result's own section holds candidates.
          const section = li.closest("section");
          const candidate =
            section !== null &&
            li.closest('[data-testid="case-result"]')?.contains(section) ===
              true;
          const marked =
            li.querySelector('[data-testid="issue-mark"]') !== null;
          const id = li.getAttribute("data-rule-id");
          if (candidate && marked) return [`${id}: a possible cause is marked`];
          if (!candidate && !marked) return [`${id}: an issue has no mark`];
          return [];
        }),
      ),
    // The candidates' section is the result's only <section>.
    candidates: await card
      .locator('[data-testid="case-result"] section li[data-rule-id]')
      .evaluateAll((items) =>
        items.map((li) => li.getAttribute("data-rule-id")),
      ),
    text: await card.innerText(),
    // The not-checked rows sit in a closed <details>, which innerText skips.
    notChecked: await card
      .locator('[data-testid="case-result"] details li')
      .evaluateAll((items) =>
        items.map((li) => (li.querySelector("span") ?? li).textContent ?? ""),
      ),
    ran: await page.evaluate(() => window.__ran),
  };
  recordBudget(message, title, out);
  if (!keep) {
    await panel.close();
    await page.close();
  }
  return out;
}

/** The row ids of the panel's last kept checklist (owner U-1). */
export function keptChecklistIds(panel) {
  return panel
    .getByTestId("case-checklist")
    .last()
    .locator("li[data-row-id]")
    .evaluateAll((items) => items.map((li) => li.getAttribute("data-row-id")));
}

/** Each kept row's area and status, in order. */
function keptRowStates(panel) {
  return panel
    .getByTestId("case-checklist")
    .last()
    .locator("li[data-row-id]")
    .evaluateAll((items) =>
      items.map(
        (li) =>
          `${li.closest("[data-area]")?.getAttribute("data-area")} ${li.getAttribute("data-status")}`,
      ),
    );
}

/** Each kept row's rule ID, from its live row ID (`<version>:<ruleId>:…`). */
export function keptRowRules(panel) {
  return panel
    .getByTestId("case-checklist")
    .last()
    .locator("li[data-row-id]")
    .evaluateAll((items) =>
      items.map((li) => {
        const [version, ruleId] = (li.getAttribute("data-row-id") ?? "").split(
          ":",
        );
        return /^[45]\.x$/.test(version ?? "") && ruleId && ruleId !== "group"
          ? ruleId
          : null;
      }),
    );
}

function keptRowLabels(panel) {
  return panel
    .getByTestId("case-checklist")
    .last()
    .locator("li[data-row-id] span.break-words")
    .allInnerTexts();
}

/**
 * How many finished checklists the fullest stored chat holds. While its rows
 * still arrive an answer shows them without a `checklist` of its own, and the
 * chat is saved just after the answer finishes.
 */
async function keptChecklistsStored(panel) {
  const stored = JSON.parse(await extensionStorageText(panel));
  const chats = stored["idb.apty-conversations-db.conversations"] ?? [];
  const held = chats.map(
    (chat) =>
      JSON.stringify(chat).match(/\\*"checklist\\*":\s*\[/g)?.length ?? 0,
  );
  return Math.max(0, ...held);
}

/**
 * Owner U-1: after the panel reloads and the conversation is reopened, the
 * kept checklist shows the same summary and every row's area and status.
 * Owner C9-1: each rule's row reads its rule's generic label, and the stored
 * chat holds none of `fromContent` (names only the content files hold, D-2).
 * `ruleRows: false` for a check that is not a case (the widget check), whose
 * checklist holds only its context row.
 */
export async function assertChecklistAfterReload(
  run,
  conversationName,
  fromContent = [],
  { ruleRows = true, ids = [] } = {},
) {
  const { panel } = run;
  const lists = panel.getByTestId("case-checklist");
  const shown = await lists.count();
  await until(
    async () => (await keptChecklistsStored(panel)) >= shown,
    30_000,
    `all ${shown} checklists to be stored`,
  );
  const summary = await lists.last().locator("p").first().innerText();
  const states = await keptRowStates(panel);
  const rules = await keptRowRules(panel);
  if (ruleRows) assert.ok(rules.some(Boolean), "the case kept rule rows");
  // The chat is saved once its turn ends: reload only once the menu lists it.
  await panel.getByRole("button", { name: "Menu", exact: true }).click();
  const before = panel.getByRole("dialog", { name: "Menu" });
  await before
    .getByRole("button", { name: conversationName })
    .first()
    .waitFor({ timeout: 30_000 });
  await panel.keyboard.press("Escape");
  await before.waitFor({ state: "hidden" });
  await panel.reload();
  await panel.locator("textarea").first().waitFor();
  await panel.getByRole("button", { name: "Menu", exact: true }).click();
  const menu = panel.getByRole("dialog", { name: "Menu" });
  await menu.getByRole("button", { name: conversationName }).first().click();
  await menu.waitFor({ state: "hidden" });
  const reopened = panel.getByTestId("case-checklist").last();
  await reopened.waitFor({ timeout: 15_000 });
  assert.equal(await lists.count(), shown, "an answer was lost on reload");
  assert.equal(await reopened.locator("p").first().innerText(), summary);
  assert.deepEqual(await keptRowStates(panel), states);
  await panel
    .getByText(/^Not kept: what this case read/)
    .first()
    .waitFor();
  const { RULE_LABELS } = await loadAgentCore();
  const labels = await keptRowLabels(panel);
  rules.forEach((ruleId, index) => {
    if (ruleId) assert.equal(labels[index], RULE_LABELS[ruleId], ruleId);
  });
  for (const label of labels) assert.doesNotMatch(label, /^Rule [A-Z0-9]/);
  const stored = JSON.parse(await extensionStorageText(panel));
  const conversations = stored["idb.apty-conversations-db.conversations"];
  assert.ok(conversations?.length > 0, "the chat is stored");
  for (const text of fromContent) {
    assert.ok(
      !JSON.stringify(conversations).includes(text),
      `${text} is not stored`,
    );
  }
  const holders = Object.entries(stored).flatMap(([name, rows]) => {
    const held = heldIds(JSON.stringify(rows), ids);
    return held.length > 0 ? [`${name}: ${held.join(", ")}`] : [];
  });
  assert.deepEqual(
    holders,
    [],
    `the extension's storage holds the case's IDs: ${holders.join("; ")}`,
  );
}

/** The most requests the host held open at one time. */
function peakConcurrency(requests) {
  // Each request lasts at least 1 ms, so one opened and closed within the
  // same millisecond still counts.
  const edges = requests.flatMap((r) => [
    [r.openedAt, 1],
    [Math.max(r.endedAt ?? Number.POSITIVE_INFINITY, r.openedAt + 1), -1],
  ]);
  // A close and an open at the same millisecond do not overlap.
  edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let open = 0;
  let peak = 0;
  for (const [, step] of edges) {
    open += step;
    peak = Math.max(peak, open);
  }
  return peak;
}

/**
 * Phase 4 step 3: what a case cost against IMPLEMENTATION-PROMPT §3.2.
 * Times are from the message being sent, on the panel's clock. `intakeMs`
 * is when an intake card showed; the first row and the result then also
 * hold the intake and the SE's answer to it.
 */
function caseBudget(requests, times, sentAt) {
  const since = (at) =>
    at === undefined ? undefined : Math.round(at - sentAt);
  return {
    requests: requests.length,
    bytes: requests.reduce((sum, r) => sum + r.bytes, 0),
    largestFile: Math.max(0, ...requests.map((r) => r.bytes)),
    peakConcurrent: peakConcurrency(requests),
    intakeMs: since(times?.intake),
    runEnabledMs: since(times?.runEnabled),
    firstRowMs: since(times?.firstRow),
    resultMs: since(times?.result),
  };
}

/** With SE_FLOW_BUDGETS=<file>, each case appends one JSON line (`se-flow-budgets.mjs` prints the table). */
function recordBudget(message, title, run) {
  const file = process.env.SE_FLOW_BUDGETS;
  if (!file) return;
  const suite = basename(process.argv[1] ?? "");
  const line = {
    suite,
    version: /([45])x\.e2e\./.exec(suite)?.[1]?.concat(".x"),
    message,
    title,
    ...run.budget,
    issues: run.issues.filter((id) => !run.candidates.includes(id)),
    marked: run.marked,
  };
  appendFileSync(file, `${JSON.stringify(line)}\n`);
}

/** §3.2's case limits, with room for timing on a loaded CI machine. */
export const CASE_BUDGET = {
  requests: 40,
  bytes: 25_000_000,
  fileBytes: 5_000_000,
  concurrent: 6,
  firstRowMs: 20_000,
  resultMs: 45_000,
};

/** Phase 4 step 3: the case stayed inside §3.2 (`limits` lets a test tighten one). */
export function assertBudget(run, limits = CASE_BUDGET) {
  const b = run.budget;
  const show = JSON.stringify(b);
  assert.ok(b.requests <= limits.requests, `requests over budget: ${show}`);
  assert.ok(b.bytes <= limits.bytes, `bytes over budget: ${show}`);
  assert.ok(b.largestFile <= limits.fileBytes, `a file over 5 MB: ${show}`);
  assert.ok(b.peakConcurrent <= limits.concurrent, `concurrency: ${show}`);
  assert.ok(
    b.firstRowMs !== undefined && b.firstRowMs <= limits.firstRowMs,
    `time to first row: ${show}`,
  );
  assert.ok(
    b.resultMs !== undefined && b.resultMs <= limits.resultMs,
    `time to result: ${show}`,
  );
}

/**
 * WP15 items 3, 4, 5, 6, 8 and "no customer code ran", for any case:
 * GET with no cookie (and the empty token= on 4.x), each path once,
 * each publish-time file (`contentConfigs`) once, no model request, no URL in the card, no
 * console error, and the first row before the result.
 */
export function assertCleanCase(run, { contentConfigs, token = false }) {
  assert.ok(run.requests.length > 0, "the Agent read the published files");
  for (const r of run.requests) {
    assert.equal(r.method, "GET", r.path);
    assert.equal(r.cookie, undefined, r.path);
    if (token) assert.equal(r.token, "", `${r.path} carries an empty token=`);
  }
  const paths = run.requests.map((r) => r.path);
  const repeated = paths.filter((p, i) => paths.indexOf(p) !== i);
  assert.deepEqual(repeated, [], "each file once per case");
  for (const config of contentConfigs) {
    assert.equal(paths.filter((p) => p === config).length, 1, `${config} once`);
  }
  assert.equal(run.modelRequests, 0, "no model request on the check path");
  assert.doesNotMatch(run.text, /https?:\/\//, "no URL in the card");
  assert.deepEqual(run.panel.consoleErrors, []);
  assert.equal(run.ran, undefined, "no customer code ran");
  assert.deepEqual(run.markErrors, [], "Was this right? on each issue only");
  assert.ok(
    run.times?.firstRow !== undefined &&
      run.times.firstRow <= (run.times.result ?? Number.POSITIVE_INFINITY),
    "the rows show before the result",
  );
  assertBudget(run);
}

/**
 * ALL-FEATURES Phase 3 (owner addition): the user's file is read with GET
 * at most once and never written, and no `sessionStorage` value the page
 * holds (`markers`) reaches the card, the extension's storage or a model.
 * Closes the case's panel and page, which the case must have kept, unless
 * `keepOpen` (a Re-check follows).
 */
export async function assertUserFileAndSession(
  { model, served },
  run,
  { userPath, markers, keepOpen = false },
) {
  try {
    const reads = run.requests.filter((r) => r.path === userPath);
    assert.ok(reads.length <= 1, `${userPath} read ${reads.length} times`);
    const writes = served.filter(
      (r) => r.path.includes("/users/") && r.method !== "GET",
    );
    assert.deepEqual(writes, [], "the user's file is never written");
    const stored = await extensionStorageText(run.panel);
    const sent = JSON.stringify(model.requests);
    for (const marker of markers) {
      assert.ok(!run.text.includes(marker), `${marker} on the card`);
      assert.ok(
        !run.rowsSeen.some((row) => row.includes(marker)),
        `${marker} in a row`,
      );
      assert.ok(
        !stored.includes(marker),
        `${marker} in the extension's storage`,
      );
      assert.ok(!sent.includes(marker), `${marker} sent to a model`);
    }
    return reads.length;
  } finally {
    if (!keepOpen) {
      await run.panel.close();
      await run.page.close();
    }
  }
}

/** A bare how-to on `open()`'s page: answered by the model, no content request. */
export async function assertBareHowTo(
  { browser, model, served },
  open,
  message = "How do I publish a workflow?",
) {
  model.script(() => ({ text: "RESULT: how-to answered" }));
  const page = await open();
  const panel = await openSidePanel(browser, model, page);
  const before = served.length;
  await sendChat(panel, message);
  await panel.getByText("RESULT: how-to answered").waitFor({ timeout: 30_000 });
  assert.equal(served.length, before);
  assert.deepEqual(panel.consoleErrors, []);
  await panel.close();
  await page.close();
}

/**
 * A follow-up on a settled case makes no request; after `publish()`, Re-check
 * asks each published file once, conditionally, and `flipped(text)` holds
 * on the new card.
 */
export async function assertFollowUpAndRecheck(
  { model, served, overrides, routes },
  run,
  { title, listPath, publish, flipped },
) {
  model.script(() => ({ text: "RESULT: follow-up answered" }));
  const before = served.length;
  await sendChat(run.panel, "How do I fix that?");
  await run.panel
    .getByText("RESULT: follow-up answered")
    .waitFor({ timeout: 30_000 });
  assert.equal(served.length, before, "no new request for a follow-up");

  publish(overrides);
  try {
    const recheckFrom = served.length;
    const cards = run.panel.getByRole("region", { name: title });
    await run.card.getByRole("button", { name: "Re-check" }).click();
    await cards.nth(1).waitFor({ timeout: 45_000 });
    const second = cards.nth(1);
    await second.getByTestId("case-result").waitFor({ timeout: 45_000 });
    await openVerdictDetails(second);
    const recheck = served.slice(recheckFrom);
    const paths = recheck.map((r) => r.path);
    assert.ok(paths.includes(listPath), JSON.stringify(paths));
    assert.deepEqual(
      paths.filter((p, i) => paths.indexOf(p) !== i),
      [],
      "each file once on Re-check",
    );
    // A file the host had nothing for has no validator to send.
    const published = routes();
    const unconditional = recheck
      .filter((r) => !r.path.endsWith("/content-config.json"))
      .filter((r) => published[r.path] !== undefined && !r.conditional)
      .map((r) => r.path);
    assert.deepEqual(unconditional, [], "Re-check asks conditionally");
    assert.ok(flipped(await second.innerText()), "the row flipped");
    assert.deepEqual(run.panel.consoleErrors, []);
  } finally {
    overrides.clear();
    await run.panel.close();
    await run.page.close();
  }
}

/** Resolves with `test()`'s first truthy value (it may be async), polling every 50 ms; throws after `ms`. */
export async function until(test, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await test();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/**
 * Deletes the stored chats holding `text` once the panel has saved them. A
 * test whose SE types IDs into the message uses it, as their own words are
 * kept by design, so that a later "content is not stored" check in the same
 * browser reads only its own case.
 */
export async function forgetChatsWith(panel, text) {
  const removed = await panel.evaluate(async (text) => {
    const read = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const db = await read(indexedDB.open("apty-conversations-db"));
    try {
      for (let tries = 0; tries < 300; tries += 1) {
        const rows = await read(
          db.transaction("conversations").objectStore("conversations").getAll(),
        );
        const ids = rows
          .filter((row) => JSON.stringify(row).includes(text))
          .map((row) => row.id);
        if (ids.length > 0) {
          const tx = db.transaction("conversations", "readwrite");
          for (const id of ids) tx.objectStore("conversations").delete(id);
          await new Promise((resolve, reject) => {
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
          });
          // As the panel's own delete does: the agent's session keeps the
          // SE's words too, and is saved before the chat.
          const sessions = await read(indexedDB.open("apty-sessions"));
          try {
            const all = await read(
              sessions.transaction("sessions").objectStore("sessions").getAll(),
            );
            const stx = sessions.transaction("sessions", "readwrite");
            for (const row of all) {
              if (JSON.stringify(row).includes(text)) {
                stx.objectStore("sessions").delete(row.id);
              }
            }
            await new Promise((resolve, reject) => {
              stx.oncomplete = resolve;
              stx.onerror = () => reject(stx.error);
            });
          } finally {
            sessions.close();
          }
          return ids.length;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return 0;
    } finally {
      db.close();
    }
  }, text);
  assert.ok(removed > 0, "the chat was never stored");
}

/**
 * Everything the extension keeps, as one string: chrome.storage (local,
 * session, sync) and every IndexedDB store, read from an extension page.
 */
export async function extensionStorageText(extensionPage) {
  return extensionPage.evaluate(async () => {
    const out = {};
    for (const area of ["local", "session", "sync"]) {
      out[`storage.${area}`] = await chrome.storage[area].get(null);
    }
    const read = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue;
      const db = await read(indexedDB.open(name));
      for (const store of db.objectStoreNames) {
        const rows = await read(
          db.transaction(store, "readonly").objectStore(store).getAll(),
        );
        out[`idb.${name}.${store}`] = rows.map((row) =>
          row instanceof Blob ? `[blob ${row.size}]` : row,
        );
      }
      db.close();
    }
    // Bytes would serialize as `{"0":…,"1":…}`, whose indexes read as IDs.
    return JSON.stringify(out, (_key, value) =>
      ArrayBuffer.isView(value) || value instanceof ArrayBuffer
        ? `[bytes ${value.byteLength}]`
        : value,
    );
  });
}

/** Empties every IndexedDB store the extension keeps, so a test reads only what it wrote. */
export async function clearExtensionDatabases(extensionPage) {
  await extensionPage.evaluate(async () => {
    const read = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue;
      const db = await read(indexedDB.open(name));
      for (const store of db.objectStoreNames) {
        await read(
          db.transaction(store, "readwrite").objectStore(store).clear(),
        );
      }
      db.close();
    }
  });
}

const WALK_STEPS = [
  "message",
  "intake",
  "checklist",
  "result",
  "askDapty",
  "copyForSupport",
  "askAiAnyway",
  "recheck",
  "reopen",
];

const WIDGET_TITLE = "Why the widget may not be visible";

/** Each step's outcome, "✓ note" or "✗ what went wrong", for the walk table. */
function walkSteps() {
  const steps = Object.fromEntries(WALK_STEPS.map((s) => [s, "not reached"]));
  const step = async (name, fn) => {
    try {
      const note = await fn();
      steps[name] = note ? `✓ ${note}` : "✓";
      return true;
    } catch (error) {
      steps[name] = `✗ ${String(error.message).split("\n")[0].slice(0, 160)}`;
      return false;
    }
  };
  return { steps, step };
}

/** The text Copy for support writes, with the clipboard captured. */
export async function copiedAnswer(panel) {
  await panel.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copied = text;
        },
      },
    });
  });
  await panel
    .getByRole("button", { name: "More actions for this answer" })
    .last()
    .click();
  await panel.getByRole("menuitem", { name: "Copy answer" }).click();
  return until(() => panel.evaluate(() => window.__copied), 5_000, "the copy");
}

/**
 * The case's own IDs, each as a whole token. A shorter ID (a 4.x
 * environment "1") is not looked for by value: it would match any count;
 * the Agent removes it only in its scoped form (`env-1`).
 */
function heldIds(text, ids = []) {
  return ids.filter(
    (id) =>
      id.length >= 3 &&
      new RegExp(
        `(?<![A-Za-z0-9])${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`,
      ).test(text),
  );
}

/** WP10 item 5: no URL, page value or ID; content names and kb:// citations may stay. */
function assertNoLeak(copied, userId, ids = []) {
  const leak =
    /.{0,40}(?:(?<!\bkb):\/\/|\b[0-9a-f]{8}-[0-9a-f]{4}-).{0,30}/i.exec(copied);
  assert.equal(leak, null, `the copy holds ${leak?.[0]}`);
  if (userId) assert.ok(!copied.includes(userId), "user ID");
  const held = heldIds(copied, ids);
  assert.deepEqual(held, [], `the copy holds ${held.join(", ")}`);
}

/**
 * Owner C14 for S-WIDGET: the widget check answers it on its own, with no
 * case (`CASE_SYMPTOMS`, agent-core symptoms.ts), so the walk checks that
 * Ask Dapty and Ask AI anyway are not offered, and that Re-check, or asking
 * again when no case is shown with it, gives a fresh card. Its checklist is
 * the context row alone: the checks it ran are in the card's details.
 */
export async function walkWidget(
  { browser, model },
  {
    open,
    version,
    message = "the Apty widget is not appearing",
    fromContent = [],
  },
) {
  const { steps, step } = walkSteps();
  const page = await open();
  const panel = await openSidePanel(browser, model, page);
  const cards = panel.getByRole("region", { name: WIDGET_TITLE });
  const modelBefore = model.requests.length;
  try {
    const ran = await step("message", async () => {
      await sendChat(panel, message);
      await cards.first().waitFor({ timeout: 45_000 });
    });
    if (!ran) return { steps };
    const card = cards.first();
    await step("intake", async () => {
      assert.equal(await panel.getByTestId("intake-card").count(), 0);
      return "none needed";
    });
    await step("result", async () => {
      await openVerdictDetails(card);
      assert.ok((await card.getByTestId("verdict-details").count()) > 0);
      assert.equal(model.requests.length, modelBefore, "the model was asked");
    });
    await step("checklist", async () => {
      const kept = await keptChecklistIds(panel);
      assert.ok(kept.length > 0, "no kept rows");
      return `${kept.length} rows kept`;
    });
    await step("parity", () => widgetParity(panel, card, version));
    await step("askDapty", async () => {
      assert.equal(await card.getByText(/Ask Dapty/).count(), 0);
      return "n/a: no case (CASE_SYMPTOMS)";
    });
    await step("copyForSupport", async () => {
      const copied = await copiedAnswer(panel);
      assert.ok(copied.startsWith(WIDGET_TITLE), copied.slice(0, 80));
      assertNoLeak(copied);
    });
    await step("askAiAnyway", async () => {
      assert.equal(
        await panel.getByRole("button", { name: "Ask AI anyway" }).count(),
        0,
      );
      return "not offered (no case)";
    });
    await step("recheck", async () => {
      const recheck = card.getByRole("button", { name: "Re-check" });
      const offered = (await recheck.count()) > 0;
      if (offered) await recheck.click();
      else await sendChat(panel, message);
      await cards.nth(1).waitFor({ timeout: 45_000 });
      return offered ? "a fresh card" : "asked again: a fresh card";
    });
    await step("reopen", () =>
      assertChecklistAfterReload({ panel }, /^the Apty widget/, fromContent, {
        ruleRows: false,
      }),
    );
  } finally {
    await panel.close().catch(() => {});
    await page.close().catch(() => {});
  }
  return { steps };
}

/**
 * Owner C14 (U-6): one case through every step the SE takes, each step
 * recorded as "✓" or what went wrong, so a walk table shows every bug at
 * once. `fromContent` are names only the content files hold, which the
 * stored chat may not carry (C9-1); the copy for support may (WP10 item 5).
 * With `width`, the panel is that many pixels wide and must not scroll
 * sideways.
 */
export async function walkCase(h, spec) {
  const { steps, step } = walkSteps();
  let run;
  const ran = await step("message", async () => {
    run = await runCase(h, {
      ...spec,
      keep: true,
      ...(spec.width && {
        beforeSend: (panel) =>
          panel.setViewportSize({ width: spec.width, height: 640 }),
      }),
    });
  });
  if (!ran) return { steps, run };
  const { panel, card } = run;
  try {
    await step("intake", async () =>
      run.times.intake === undefined
        ? "none needed"
        : `Run checks after ${Math.round(run.times.runEnabled - run.times.intake)} ms`,
    );
    await step("checklist", async () => {
      assert.ok(run.keptRowIds.length > 0, "no kept rows");
      return `${run.keptRowIds.length} rows kept`;
    });
    await step("parity", () => versionParity(run, spec.version));
    await step("result", async () => {
      assert.equal(await card.getByTestId("case-result").count(), 1);
      if (!spec.width) return undefined;
      const wide = await panel.evaluate(
        () => document.documentElement.scrollWidth,
      );
      assert.ok(
        wide <= spec.width,
        `${wide} px wide in a ${spec.width} px panel`,
      );
      return `fits ${spec.width} px`;
    });
    await step("askDapty", async () => {
      assert.ok(run.rowIds.includes("ask-dapty"), "no Ask Dapty row");
      const row = run.rowsSeen.find((text) => /Ask Dapty/.test(text)) ?? "";
      return row.replace(/\s+/g, " ").slice(0, 60);
    });
    let status;
    await step("copyForSupport", async () => {
      const copied = await copiedAnswer(panel);
      const head = /^Case: (\w+) · Apty ([45]\.x)/m.exec(copied);
      assert.ok(head, `no case line in: ${copied.slice(0, 80)}`);
      status = head[1];
      assert.equal(head[2], spec.version, "the copy's version");
      assertNoLeak(copied, spec.userId, spec.ids);
      return status;
    });
    await step("askAiAnyway", async () => {
      const button = panel.getByRole("button", { name: "Ask AI anyway" });
      const offered = (await button.count()) > 0;
      const expected = status === "clear" || status === "no_data";
      assert.equal(offered, expected, `offered on a ${status} case`);
      if (!offered) return "not offered (found something)";
      await button.last().click();
      const answer = panel.getByTestId("ask-ai-card").last();
      await answer.waitFor({ timeout: 30_000 });
      return `card ${await answer.getAttribute("data-status")}`;
    });
    await step("recheck", async () => {
      const intakes = await panel.getByTestId("intake-card").count();
      const cards = panel.getByRole("region", { name: spec.title });
      const before = await cards.count();
      await card.getByRole("button", { name: "Re-check" }).click();
      await cards.nth(before).getByTestId("case-result").waitFor({
        timeout: 45_000,
      });
      assert.equal(
        await panel.getByTestId("intake-card").count(),
        intakes,
        "Re-check asked for the IDs again",
      );
    });
    await step("reopen", async () => {
      await assertChecklistAfterReload(
        run,
        new RegExp(
          `^${spec.message.slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
        ),
        spec.fromContent ?? [],
        { ids: spec.ids },
      );
    });
  } finally {
    await panel.close().catch(() => {});
    await run.page.close().catch(() => {});
  }
  return { steps, run };
}

function otherVersion(version) {
  const other = version === "4.x" ? "5.x" : "4.x";
  const family = new RegExp(
    other === "4.x" ? "^(?:[A-Z]+4|C4X|W4X)$" : "^[A-Z]+5$",
  );
  return { other, isOther: (name) => family.test(name) };
}

/** The kept checklist's context row and the card's source line name the version. */
async function versionShown(panel, card, version) {
  const kept =
    (await panel.getByTestId("case-checklist").last().textContent()) ?? "";
  assert.ok(
    kept.includes(`Apty ${version}`),
    "no version on the kept checklist",
  );
  assert.equal(
    await card.getByTestId("kb-source-line").textContent(),
    `From a check · ${version}`,
  );
  return (await card.textContent()) ?? "";
}

/**
 * Push 4 parity: a case's check rows carry the version of the pack that
 * made them (`<version>:<ruleId>:<subject>`). On a page of one version no
 * row may come from the other version's packs or rule families, at least
 * one row must come from this version's, and the version is shown.
 */
export async function versionParity(run, version) {
  const { other, isOther } = otherVersion(version);
  const family = (id) => id.split(":")[1]?.split("-")[0] ?? "";
  const wrong = run.rowIds.filter(
    (id) => id.startsWith(`${other}:`) || isOther(family(id)),
  );
  assert.deepEqual(wrong, [], `${other} rows on a ${version} page`);
  const own = run.rowIds.filter((id) => id.startsWith(`${version}:`));
  assert.ok(own.length > 0, `no ${version} rows: ${run.rowIds.join(" ")}`);
  await versionShown(run.panel, run.card, version);
  return `${own.length} ${version} rows, none from ${other}; ${version} shown`;
}

/** The widget card has no case rows: no rule in its details may be the other version's. */
async function widgetParity(panel, card, version) {
  const { other, isOther } = otherVersion(version);
  const text = await versionShown(panel, card, version);
  const rules = [...text.matchAll(/Rule ([A-Z0-9]+)-[\w-]+/g)].map((m) => m[1]);
  assert.deepEqual(
    rules.filter(isOther),
    [],
    `${other} rules on a ${version} page`,
  );
  return `${version} shown, ${rules.length} rules, none from ${other}`;
}

/** With SE_FLOW_WALK=<file>, each walk appends one JSON line for the review table. */
export function recordWalk(symptom, version, steps) {
  const file = process.env.SE_FLOW_WALK;
  if (file) {
    appendFileSync(file, `${JSON.stringify({ symptom, version, steps })}\n`);
  }
}

/**
 * One message with no AI key on `page`: what answered it. `check` gives the
 * result card's title and the rule ids of its checklist; `picker` and
 * `handoff` give the card, for the test to press or read. No model request
 * may be made whatever the outcome.
 */
export async function answerWithNoKey(
  { browser, model, served },
  page,
  message,
  { settings = { aiToken: "" }, press, pickItem, userId } = {},
) {
  const panel = await openSidePanel(browser, model, page, settings);
  const modelBefore = model.requests.length;
  const servedBefore = served.length;
  await sendChat(panel, message);
  const picker = panel.getByTestId("guided-picker");
  const handoff = panel.getByTestId("handoff-card");
  const result = panel
    .getByTestId("case-result")
    .or(panel.getByRole("region", { name: WIDGET_TITLE }));
  const lookup = panel.getByTestId("lookup-card");
  const intake = panel.getByTestId("intake-card");
  const settled = async (shown) => {
    await shown
      .or(intake)
      .first()
      .waitFor({ timeout: 20_000 })
      .catch(async (error) => {
        const text = await panel.locator("main, body").first().innerText();
        throw new Error(`${error.message}\npanel: ${text.slice(-600)}`);
      });
    if (await intake.count()) {
      if (userId) await intake.getByLabel(/User ID/).fill(userId);
      await intake.getByRole("button", { name: "Run checks" }).click();
    }
    await shown.first().waitFor({ timeout: 45_000 });
  };
  const whichItem = panel.getByTestId("which-item");
  await settled(result.or(handoff).or(picker).or(lookup).or(whichItem));
  if (press) {
    await picker.waitFor();
    await press(picker);
    await settled(result.or(handoff).or(whichItem));
  }
  if (pickItem) {
    await whichItem.waitFor();
    await pickItem(whichItem);
    await settled(result);
  }
  const end = (await result.count())
    ? "check"
    : (await handoff.count())
      ? "handoff"
      : (await lookup.count())
        ? "lookup"
        : "picker";
  const widget = panel.getByRole("region", { name: WIDGET_TITLE });
  const card = (await widget.count())
    ? widget.first()
    : panel
        .getByRole("region")
        .filter({ has: panel.getByTestId("case-result") })
        .first();
  const out = {
    end,
    panel,
    picker,
    handoff,
    requests: served.slice(servedBefore),
    title: end === "check" ? await card.getAttribute("aria-label") : undefined,
    text: await (end === "check"
      ? card
      : end === "handoff"
        ? handoff
        : end === "lookup"
          ? lookup
          : picker
    ).innerText(),
    ruleIds:
      end === "check"
        ? (await keptChecklistIds(panel)).map((id) => id.split(":")[1])
        : [],
  };
  assert.equal(model.requests.length, modelBefore, "no model request");
  assert.deepEqual(panel.consoleErrors, []);
  return out;
}
