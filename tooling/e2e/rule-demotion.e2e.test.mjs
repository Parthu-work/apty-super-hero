/**
 * ALL-FEATURES Phase 4 step 8: rule demotion end to end, from the pilot's
 * precision export to the panel. A synthetic precision CSV (TP5-T5-04:
 * 20 marks, 15 right; LN5-L5-05: 25 of 25) goes through the owner's
 * `rule-registry.mjs --out`; a test build of the extension takes that
 * registry (the Vite alias only the E2E seam build reads); on the
 * synthetic 5.x tenant, TP5-T5-04's finding is then a possible cause to
 * check, with no "Was this right?" mark, and out of the check card's
 * causes, while LN5-L5-05 stays an issue with its mark. Nothing here touches agent-core's committed registry.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  launchBrowser,
  ROOT,
  startMockModel,
  startPageServer,
  tempDir,
} from "./harness.mjs";
import { setTestPolicy } from "./policy-build.mjs";
import { assertCleanCase, runCase, startContentHost } from "./se-flow-kit.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-5x",
);
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const DEMOTED = "TP5-T5-04";
const KEPT = "LN5-L5-05";

let browser;
let model;
let site;
let content;

const files = Object.fromEntries(
  readdirSync(FIXTURES).map((name) => [
    name,
    readFileSync(join(FIXTURES, name), "utf8"),
  ]),
);
const tenant = `/tenant-${TENANT}`;
const app = `${tenant}/app-${APP}`;
const env = `${app}/env-${ENV}`;

function routes() {
  const appUrls = JSON.parse(files["app-urls.json"]).map((application) => ({
    ...application,
    environments: application.environments.map((e) =>
      e.id === ENV ? { ...e, urls: [`${site.origin}/`] } : e,
    ),
  }));
  return {
    [`${tenant}/content-config.json`]: "{}",
    [`${tenant}/app-urls.json`]: JSON.stringify(appUrls),
    [`${app}/app-data.json`]: files["app-data.json"],
    "/locales/en.json": "{}",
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
      Object.entries(files).map(([name, text]) => [`${env}/${name}`, text]),
    ),
  };
}

/** The owner's step, then a test build that takes its output. */
function demotionBuild() {
  const dir = tempDir("apty-demotion-");
  const csv = join(dir, "precision.csv");
  writeFileSync(
    csv,
    `rule,marks,correct,precision\n${DEMOTED},20,15,0.75\n${KEPT},25,25,1\n`,
  );
  const registry = join(dir, "registry-data.ts");
  const said = execFileSync(
    "node",
    [
      join(ROOT, "tooling/scripts/rule-registry.mjs"),
      "--csv",
      csv,
      "--out",
      registry,
    ],
    { encoding: "utf8" },
  );
  assert.match(
    said,
    new RegExp(`1 rule\\(s\\) demoted to candidate: ${DEMOTED}`),
  );
  const out = join(dir, "extension");
  execFileSync(
    "pnpm",
    [
      "--filter",
      "@apty/browser-extension",
      "exec",
      "vite",
      "build",
      "--outDir",
      out,
      "--emptyOutDir",
      "--logLevel",
      "warn",
    ],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        VITE_APTY_E2E_POLICY_SEAM: "1",
        APTY_E2E_RULE_REGISTRY: registry,
      },
      stdio: "inherit",
    },
  );
  return out;
}

before(async () => {
  model = await startMockModel();
  content = await startContentHost(routes);
  const config = `<script>
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: content.host.origin, tenantId: TENANT })};
</script>`;
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1>${config}`,
  });
  browser = await launchBrowser({ extensionDir: demotionBuild() });
  await setTestPolicy(browser, { aptyContentOrigins: [content.host.origin] });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  content?.host.close();
});

const caseOn = (message, title) =>
  runCase(
    { browser, model, served: content.served },
    {
      open: async () => {
        const page = await browser.context.newPage();
        await page.goto(`${site.origin}/app.html`);
        return page;
      },
      message,
      title,
    },
  );

describe("Phase 4 step 8: a rule the pilot's marks demote (WP13)", () => {
  it(`${DEMOTED} at 75% over 20 marks: its finding is a possible cause to check, with no mark`, async () => {
    const run = await caseOn(
      "My tooltip 'Lead source help' isn't showing",
      "Why “Lead source help” may not be visible",
    );
    assertCleanCase(run, { contentConfigs: [`${tenant}/content-config.json`] });
    assert.ok(run.candidates.includes(DEMOTED), run.candidates.join());
    const issues = run.issues.filter((id) => !run.candidates.includes(id));
    assert.ok(!issues.includes(DEMOTED), `${DEMOTED} is not an issue`);
    assert.ok(
      !run.marked.includes(DEMOTED),
      "no Was this right? on a possible cause",
    );
    // The check card keeps the synthetic tenant's other cause, the segment
    // the user does not match, and lists the demoted rule nowhere.
    assert.match(run.text, /Rule CNV-09/);
    assert.doesNotMatch(run.text, new RegExp(`Rule ${DEMOTED}`));
  });

  it(`${KEPT} at 100%: still an issue, with its mark`, async () => {
    const run = await caseOn(
      "the 'Start: Create a lead' launcher is not visible",
      "Why “Start: Create a lead” may not be visible",
    );
    assertCleanCase(run, { contentConfigs: [`${tenant}/content-config.json`] });
    assert.ok(run.issues.includes(KEPT), run.issues.join());
    assert.ok(!run.candidates.includes(KEPT));
    assert.ok(run.marked.includes(KEPT), "the issue keeps its mark");
  });
});
