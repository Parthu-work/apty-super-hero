/**
 * SE flow WP5: segment rows decided on the page. The page sets
 * localStorage.role, an email and a window variable; a synthetic rule.json
 * and segment.json give one workflow a segment whose rule the page meets
 * and another one a segment whose rule it does not. The Agent reads only
 * the keys the rules name, in the page's main world, and the card shows ✓
 * and ✗ with the deciding values, masked as the redaction mode requires.
 * No model request, no Client.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  callToolThenReport,
  launchBrowser,
  openSidePanel,
  openVerdictDetails,
  ROOT,
  sendChat,
  startMockModel,
  startPageServer,
  startServer,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-5x",
);
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const SALES_RULE = "01000000-0000-7000-8000-0000000000a1";
const SILVER_RULE = "01000000-0000-7000-8000-0000000000a2";
const AUDIT = {
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  createdBy: "author",
  updatedBy: "author",
};
const condition = (source, key, operator, value) => ({
  type: "condition",
  operator,
  left: { kind: "var", source, key },
  right: value === undefined ? null : { kind: "literal", value },
});
const RULES = [
  {
    id: SALES_RULE,
    name: "Sales users",
    definition: {
      type: "group",
      operator: "AND",
      children: [
        condition("localStorage", "role", "eq", "sales"),
        condition("localStorage", "email", "isValidEmail"),
      ],
    },
    summary: null,
    ruleContextPool: { elementPool: {} },
    ...AUDIT,
  },
  {
    id: SILVER_RULE,
    name: "Silver tier",
    definition: condition("window", "crm.tier", "eq", "silver"),
    summary: null,
    ruleContextPool: { elementPool: {} },
    ...AUDIT,
  },
];
const segment = (n, name, ruleId, workflowIds) => ({
  id: `05000000-0000-7000-8000-0000000000b${n}`,
  name,
  description: null,
  isActive: true,
  ruleId,
  groupIds: [],
  tooltipIds: [],
  validationIds: [],
  checklistIds: [],
  workflowIds,
  announcementIds: [],
  launcherIds: [],
  knowledgeContentIds: [],
  ...AUDIT,
});
const SEGMENTS = [
  segment(1, "Sales team", SALES_RULE, [
    "0c000000-0000-7000-8000-000000000001",
  ]),
  segment(2, "Silver customers", SILVER_RULE, [
    "0c000000-0000-7000-8000-000000000003",
  ]),
];

let browser;
let model;
let site;
let cdn;

before(async () => {
  model = await startMockModel();
  const files = Object.fromEntries(
    readdirSync(FIXTURES).map((name) => [
      name,
      readFileSync(join(FIXTURES, name), "utf8"),
    ]),
  );
  const workflows = JSON.parse(files["workflow.json"]).map((w) => ({
    ...w,
    segmentIds: [],
  }));
  files["workflow.json"] = JSON.stringify(workflows);
  files["rule.json"] = JSON.stringify(RULES);
  files["segment.json"] = JSON.stringify(SEGMENTS);
  const tenant = `/tenant-${TENANT}`;
  const app = `${tenant}/app-${APP}`;
  const routes = {
    [`${tenant}/app-urls.json`]: files["app-urls.json"],
    [`${tenant}/content-config.json`]: "{}",
    [`${app}/app-data.json`]: files["app-data.json"],
    // The default language's player strings, a root file (AUDIT-CORRECTIONS B2).
    "/locales/en.json": "{}",
    // A published application has its languages (SE flow WP8 reads them).
    [`${app}/application-locales.json`]: JSON.stringify([
      {
        id: "1a000000-0000-7000-8000-000000000001",
        localeCode: "en",
        name: "English",
        enabled: true,
        isDefault: true,
        rtl: false,
      },
    ]),
    ...Object.fromEntries(
      Object.entries(files).map(([name, text]) => [
        `${app}/env-${ENV}/${name}`,
        text,
      ]),
    ),
  };
  cdn = await startServer((req, res) => {
    const url = new URL(req.url, "http://x");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      routes[url.pathname] ??
        JSON.stringify({ message: "No data found", status: 404 }),
    );
  });
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1><script>
localStorage.setItem("role", "sales");
localStorage.setItem("email", "jane.doe@example.com");
window.crm = { tier: "gold", secret: "never-asked" };
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: cdn.origin, tenantId: TENANT })};
</script>`,
  });
  // The fake content host is on loopback, so the policy must list it (A1).
  browser = await launchBrowser({ extensionDir: ensurePolicyBuild() });
  await setTestPolicy(browser, { aptyContentOrigins: [cdn.origin] });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  cdn?.close();
});

async function pinnedPanel() {
  const app = await browser.context.newPage();
  await app.goto(`${site.origin}/app.html`);
  const panel = await openSidePanel(browser, model, app);
  model.script(
    callToolThenReport("resolve_apty_context", {
      tenantId: TENANT,
      applicationId: APP,
      environmentId: ENV,
    }),
  );
  await sendChat(
    panel,
    `Use tenant id ${TENANT}, application id ${APP} and environment id ${ENV}`,
  );
  await panel.getByText(/RESULT: .*"pinned":true/).waitFor({ timeout: 30_000 });
  return { app, panel };
}

async function check(name) {
  const { app, panel } = await pinnedPanel();
  const before = model.requests.length;
  await sendChat(panel, `My workflow '${name}' is not visible in the widget`);
  const card = panel.getByRole("region", {
    name: `Why “${name}” may not be visible`,
  });
  await card.waitFor({ timeout: 30_000 });
  await openVerdictDetails(card);
  return { app, panel, card, before };
}

describe("segments decided on the page (SE flow WP5)", () => {
  it("✓ a segment whose rule the page meets, with the email masked", async () => {
    const { app, panel, card, before } = await check("Create a lead");
    await card
      .getByText(/✓ Segment .Sales team. active/)
      .first()
      .waitFor();
    await card
      .getByText(/localStorage\.role "sales" is "sales"/)
      .first()
      .waitFor();
    const text = await card.textContent();
    assert.ok(!text.includes("jane.doe@example.com"), "the email is masked");
    assert.ok(
      !text.includes("never-asked"),
      "only the keys the rules name are read",
    );
    assert.equal(
      model.requests.length,
      before,
      "the check made no model request",
    );
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await app.close();
  });

  it("✗ a segment whose rule the page does not meet, as the cause", async () => {
    const { app, panel, card, before } = await check("Request activities");
    await card
      .getByText(
        /✗ Segment "Silver customers" does not match: window\.crm\.tier "gold" is not "silver"/,
      )
      .first()
      .waitFor();
    await card.getByText("Cause found").waitFor();
    assert.equal(
      model.requests.length,
      before,
      "the check made no model request",
    );
    await panel.close();
    await app.close();
  });
});
