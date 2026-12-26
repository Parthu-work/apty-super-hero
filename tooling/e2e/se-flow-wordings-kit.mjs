/**
 * One small published application per version for the wording tests: a page
 * with the items' elements, a page without them, and a workflow whose step
 * 1 is on page A and whose step 3 is on page B.
 */
import { cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  launchBrowser,
  ROOT,
  startMockModel,
  startPageServer,
  tempDir,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";
import { startContentHost } from "./se-flow-kit.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures",
);
const readAll = (dir) =>
  Object.fromEntries(
    readdirSync(join(FIXTURES, dir)).map((name) => [
      name,
      readFileSync(join(FIXTURES, dir, name), "utf8"),
    ]),
  );

const PAGE_A = '<title>CRM</title><h1>Home</h1><a id="tour-start">Tour</a>';
const PAGE_B =
  '<title>CRM</title><h1>Reports</h1><div id="panel-4711"><button>Panel</button></div><button id="step-three">Panel</button>';

async function start({ model, site, content, origin, extraExtensions, ready }) {
  const browser = await launchBrowser({
    extensionDir: ensurePolicyBuild(),
    ...(extraExtensions ? { extraExtensions } : {}),
  });
  await setTestPolicy(browser, { aptyContentOrigins: [content.host.origin] });
  return {
    browser,
    model,
    served: content.served,
    overrides: content.overrides,
    open: async (path) => {
      const page = await browser.context.newPage();
      await page.goto(`${origin()}${path}`);
      await ready?.(page);
      return page;
    },
    close: async () => {
      await browser.close();
      model.close();
      site.close();
      content.host.close();
    },
  };
}

const TENANT_5 = "0f000000-0000-7000-8000-000000000000";
const APP_5 = "0a000000-0000-7000-8000-000000000001";
const ENV_5 = "0e000000-0000-7000-8000-000000000002";
const TOUR = "workflow-0c000000-0000-7000-8000-000000000002.json";
export const TOUR_PATH_5X = `/tenant-${TENANT_5}/app-${APP_5}/env-${ENV_5}/${TOUR}`;
export const RULES_PATH_5X = `/tenant-${TENANT_5}/app-${APP_5}/env-${ENV_5}/rule.json`;
const ENTRY_RULE = "01000000-0000-7000-8000-0000000000e1";

const files5 = readAll("content-5x");
/** The tour's steps numbered from 1, as the player counts them. */
const tourSteps = () =>
  JSON.parse(files5[TOUR]).map((step, i) => ({ ...step, order: i + 1 }));
/** The tour with step 3 an entry point behind a rule. */
export function tourWithEntry() {
  const steps = tourSteps();
  Object.assign(steps[2], {
    enableEntryPoint: true,
    entryPointRuleId: ENTRY_RULE,
  });
  return JSON.stringify(steps);
}
export function rulesWithEntry() {
  const rules = JSON.parse(files5["rule.json"]);
  return JSON.stringify([
    ...rules,
    {
      ...rules[0],
      id: ENTRY_RULE,
      name: "Panel users",
      definition: {
        type: "group",
        operator: "AND",
        children: [
          {
            type: "condition",
            operator: "eq",
            left: { kind: "var", source: "localStorage", key: "panel" },
            right: { kind: "literal", value: "on" },
          },
        ],
      },
    },
  ]);
}

export async function startSite5x() {
  const model = await startMockModel();
  let site;
  const tenant = `/tenant-${TENANT_5}`;
  const app = `${tenant}/app-${APP_5}`;
  const env = `${app}/env-${ENV_5}`;
  const content = await startContentHost(() => ({
    [`${tenant}/content-config.json`]: "{}",
    [`${tenant}/app-urls.json`]: JSON.stringify(
      JSON.parse(files5["app-urls.json"]).map((application) => ({
        ...application,
        environments: application.environments.map((e) =>
          e.id === ENV_5 ? { ...e, urls: [`${site.origin}/`] } : e,
        ),
      })),
    ),
    [`${app}/app-data.json`]: files5["app-data.json"],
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
    "/locales/en.json": "{}",
    ...Object.fromEntries(
      Object.entries(files5).map(([name, text]) => [`${env}/${name}`, text]),
    ),
    [`${env}/${TOUR}`]: JSON.stringify(tourSteps()),
  }));
  const config = `<script>window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: content.host.origin, tenantId: TENANT_5 })};</script>`;
  site = await startPageServer({
    "/a.html": PAGE_A + config,
    "/b.html": PAGE_B + config,
  });
  return start({ model, site, content, origin: () => site.origin });
}

const TENANT_4 = "yA87eWGa";
const files4 = readAll("content-4x");

function client4x(contentURL) {
  const dir = join(tempDir("apty-e2e-wordings-4x-"), "client");
  cpSync(join(ROOT, "tooling/e2e/fixtures/fake-4x-extension-client"), dir, {
    recursive: true,
  });
  writeFileSync(
    join(dir, "config.json"),
    JSON.stringify({
      contentURL,
      tenantKey: TENANT_4,
      regExpUrlFlag: false,
      isSelfHosted: false,
      apiKey: "never-read-by-the-agent",
    }),
  );
  return dir;
}

export async function startSite4x() {
  const model = await startMockModel();
  const site = await startPageServer({ "/a.html": PAGE_A, "/b.html": PAGE_B });
  // The fake Client injects only on localhost pages.
  const origin = site.origin.replace("127.0.0.1", "localhost");
  const tenant = `/tenant-${TENANT_4}`;
  const app = `${tenant}/app-301`;
  const env = `${app}/env-1`;
  const step = (id, xpath, more = {}) => ({
    id,
    title: `Step ${id}`,
    stepType: "Attached",
    elementIdentificationType: 4,
    XPath: xpath,
    ...more,
  });
  const content = await startContentHost(() => {
    const appUrls = JSON.parse(files4["app-urls.json"]).slice(0, 1);
    appUrls[0].environments["1"].url = `${origin}/*`;
    return {
      [`${tenant}/content-config.json`]: JSON.stringify({ latest: 100 }),
      [`${tenant}/app-urls.json`]: JSON.stringify(appUrls),
      [`${tenant}/feature-flag.json`]: files4["feature-flag.json"],
      [`${app}/content-config.json`]: JSON.stringify({ latest: 300 }),
      [`${app}/app-data.json`]: files4["app-data.json"],
      [`${app}/segments.json`]: files4["segments.json"],
      [`${app}/rules.json`]: files4["rules.json"],
      [`${app}/langs.json`]: JSON.stringify([
        { id: 1, code: "en", default: true },
      ]),
      ...Object.fromEntries(
        ["flow", "tooltip", "launcher", "validation"].map((name) => [
          `${env}/${name}.json`,
          files4[`${name}.json`],
        ]),
      ),
      [`${env}/form.json`]: JSON.stringify([
        {
          id: 5,
          name: "Reports",
          frameIdentificationType: 3,
          URI: "/b\\.html",
        },
      ]),
      [`${env}/flow-18515.json`]: JSON.stringify([
        step(1, "//a[@id='tour-start']"),
        step(2, "//a[@id='nowhere']"),
        step(3, "//button[@id='step-three']", { isMilestone: true, formId: 5 }),
      ]),
    };
  });
  return start({
    model,
    site,
    content,
    origin: () => origin,
    extraExtensions: [client4x(content.host.origin)],
    ready: (page) =>
      page.waitForFunction(() =>
        Array.from(document.scripts).some((s) =>
          s.src.endsWith("/window.var.js"),
        ),
      ),
  });
}

export const WIDGET_CARD = "Why the widget may not be visible";
