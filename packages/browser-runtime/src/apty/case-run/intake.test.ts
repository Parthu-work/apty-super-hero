import type { AptyContentContext } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { AptyPageConfig, AptyPageProbe } from "../probes/tab-page.js";
import {
  givenIdsOf,
  type IntakeInput,
  idsFromMessage,
  intakeFor,
} from "./intake.js";

const T = "0f8fad5b-d9cb-469f-a165-70867728950e";
const A = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const E = "0e1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const OTHER_T = "11111111-2222-4333-8444-555555555555";

const pageConfig = (over: Partial<AptyPageConfig> = {}): AptyPageConfig => ({
  mode: "extension",
  contentURL: "https://content.apty.ai",
  tenantId: T,
  pageUrl: "https://app.example.com/home",
  ...over,
});
const onPage = (over?: Partial<AptyPageConfig>): AptyPageProbe => ({
  ok: true,
  config: pageConfig(over),
});
const NO_APTY: AptyPageProbe = { ok: false, reason: "no-apty" };
const UNREADABLE: AptyPageProbe = { ok: false, reason: "not-readable" };

const input = (over: Partial<IntakeInput> = {}): IntakeInput => ({
  symptoms: ["S-LIST"],
  message: "workflow Onboarding is missing from the widget",
  page: onPage(),
  askFirst: false,
  ...over,
});

const field = (intake: ReturnType<typeof intakeFor>, name: string) =>
  intake.fields.find((f) => f.field === name);

describe("idsFromMessage", () => {
  it("reads labelled 5.x UUIDs in the forms SEs write", () => {
    expect(idsFromMessage(`tenant ${T}, app: ${A}, env=${E}`)).toEqual({
      tenantId: T,
      applicationId: A,
      environmentId: E,
    });
    expect(
      idsFromMessage(`tenant-${T}/app-${A}/env-${E} shows nothing`),
    ).toEqual({ tenantId: T, applicationId: A, environmentId: E });
    expect(idsFromMessage(`environment id is ${E}`)).toEqual({
      environmentId: E,
    });
  });

  it("reads a 4.x tenant key and numbers, and the version", () => {
    expect(
      idsFromMessage("Apty 4.x, tenant key yA87eWGa, app 12, environment 345"),
    ).toEqual({
      version: "4.x",
      tenantId: "yA87eWGa",
      applicationId: "12",
      environmentId: "345",
    });
  });

  it("reads the host, IDs and version of a content file's URL pasted from DevTools", () => {
    expect(
      idsFromMessage(
        "widget not showing, the player asks for https://client.app.apty.io/tenant-wMpRW6Wd/app-904/env-2/flow.json?timestamp=1791448739425&token=",
      ),
    ).toEqual({
      version: "4.x",
      tenantId: "wMpRW6Wd",
      applicationId: "904",
      environmentId: "2",
      contentURL: "https://client.app.apty.io",
    });
  });

  it("reads a named content host, and a tenant key however its label is written", () => {
    expect(
      idsFromMessage("content host: https://client.eu1.apty.io/ please"),
    ).toEqual({ contentURL: "https://client.eu1.apty.io" });
    for (const label of [
      "tenant key",
      "tenant-id",
      "tenant_key:",
      "tenantId",
    ]) {
      expect(idsFromMessage(`${label} wMpRWxWd`)).toEqual({
        tenantId: "wMpRWxWd",
      });
    }
    expect(idsFromMessage("the tenant id is missing")).toEqual({});
  });

  it("does not read words as IDs", () => {
    expect(
      idsFromMessage(
        "the app-urls file and the tenant settings, env is prod, step 4.2",
      ),
    ).toEqual({});
  });

  it("reads a labelled user ID", () => {
    expect(idsFromMessage("user id: jane.doe@example.com.")).toEqual({
      userId: "jane.doe@example.com",
    });
  });
});

describe("intakeFor", () => {
  it("runs with no question when the page shows Apty and the message names nothing", () => {
    const intake = intakeFor(input());
    expect(intake.ready).toBe(true);
    expect(intake.missing).toEqual([]);
    expect(field(intake, "tenantId")).toEqual({
      field: "tenantId",
      value: T,
      from: "page",
    });
    expect(field(intake, "version")).toMatchObject({
      value: "5.x",
      from: "page",
    });
    expect(field(intake, "environmentId")).toEqual({
      field: "environmentId",
      from: "page",
    });
    expect(intake.openPage).toBe(false);
    expect(givenIdsOf(intake)).toBeUndefined();
  });

  it("in ask-first mode shows the page's IDs and waits for Run checks", () => {
    const waiting = intakeFor(input({ askFirst: true }));
    expect(waiting.ready).toBe(false);
    expect(waiting.missing).toEqual([]);
    expect(field(waiting, "tenantId")?.from).toBe("page");

    const pressed = intakeFor(input({ askFirst: true, given: {} }));
    expect(pressed.ready).toBe(true);
  });

  it("asks for the tenant and environment, and the version, when the page cannot be read", () => {
    for (const page of [
      UNREADABLE,
      { ok: false, reason: "restricted-page" } as const,
      undefined,
    ]) {
      const intake = intakeFor(input({ page }));
      expect(intake.pageReason).toBe(page?.reason ?? "no-tab");
      expect(intake.ready).toBe(false);
      expect(intake.openPage).toBe(true);
      expect(intake.missing).toEqual([
        "version",
        "tenantId",
        "environmentId",
        "contentURL",
      ]);
    }
  });

  it("runs on a readable page with no Apty, which the Load group answers, and with the Client's record", () => {
    const noApty = intakeFor(input({ page: NO_APTY }));
    expect(noApty.ready).toBe(true);
    expect(noApty.openPage).toBe(true);
    expect(
      intakeFor(input({ page: undefined, clientRecord: true })).ready,
    ).toBe(true);
  });

  it("takes the version from the IDs' shape when the page has none", () => {
    const intake = intakeFor(
      input({
        page: undefined,
        message: `tenant ${T} env ${E} content host https://client.app.apty.ai widget gone`,
      }),
    );
    expect(intake.ready).toBe(true);
    expect(field(intake, "version")).toMatchObject({ value: "5.x" });
    expect(givenIdsOf(intake)).toEqual({
      version: "5.x",
      tenantId: T,
      environmentId: E,
      contentURL: "https://client.app.apty.ai",
    });
  });

  it("asks only for the environment and the content host when the tenant is given and there is no page", () => {
    const intake = intakeFor(
      input({ page: undefined, message: `tenant ${T} widget gone` }),
    );
    expect(intake.missing).toEqual(["environmentId", "contentURL"]);
  });

  it("runs the case from a content file's URL pasted on a page whose Apty config cannot be read", () => {
    const intake = intakeFor(
      input({
        page: { ok: false, reason: "no-config" },
        message:
          "why isn't my widget showing? https://client.app.apty.io/tenant-wMpRW6Wd/app-904/env-2/flow.json?timestamp=1&token=",
      }),
    );
    expect(intake.ready).toBe(true);
    expect(intake.pageReason).toBe("no-config");
    expect(givenIdsOf(intake)).toEqual({
      version: "4.x",
      tenantId: "wMpRW6Wd",
      applicationId: "904",
      environmentId: "2",
      contentURL: "https://client.app.apty.io",
    });
  });

  it("takes the version from a Client whose config can't be read, and asks for the rest", () => {
    const intake = intakeFor(
      input({
        page: {
          ok: false,
          reason: "client-config-unreadable",
          version: "4.x",
          mode: "extension",
          clientExtensionId: "abcdefghijklmnopabcdefghijklmnop",
          unreadable: "timeout",
        },
        message: "widget gone",
      }),
    );
    expect(intake.pageReason).toBe("client-config-unreadable");
    expect(intake.fields.find((f) => f.field === "version")).toMatchObject({
      value: "4.x",
      from: "page",
    });
    expect(intake.missing).toEqual([
      "tenantId",
      "applicationId",
      "environmentId",
      "contentURL",
    ]);
  });

  it("waits for the SE when the IDs come from a Client that doesn't run on this page", () => {
    const shown = intakeFor(input({ message: "widget gone" }));
    expect(shown.ready).toBe(true);
    const intake = intakeFor(
      input({ page: onPage({ notOnPage: true }), message: "widget gone" }),
    );
    expect(intake.clientNotOnPage).toBe(true);
    expect(intake.ready).toBe(false);
    expect(
      intakeFor(
        input({
          page: onPage({ notOnPage: true }),
          message: "widget gone",
          given: {},
        }),
      ).ready,
    ).toBe(true);
  });

  it("says the page is still loading rather than that it has no Apty", () => {
    const intake = intakeFor(
      input({ page: { ok: false, reason: "loading" }, message: "widget gone" }),
    );
    expect(intake.pageReason).toBe("loading");
    expect(intake.ready).toBe(false);
  });

  it("asks for the content host when the page shows none, and takes the policy's only one", () => {
    const given = {
      version: "4.x" as const,
      tenantId: "wMpRW6Wd",
      applicationId: "904",
      environmentId: "2",
    };
    const none = intakeFor(input({ page: NO_APTY, given }));
    expect(none.missing).toEqual(["contentURL"]);
    expect(none.ready).toBe(false);

    const one = intakeFor(
      input({
        page: NO_APTY,
        given,
        policyHosts: ["https://cdn.apty.ai", "https://apty-cdn.corp.example"],
      }),
    );
    expect(field(one, "contentURL")).toEqual({
      field: "contentURL",
      value: "https://apty-cdn.corp.example",
      from: "policy",
    });
    expect(one.ready).toBe(true);

    const several = intakeFor(
      input({
        page: NO_APTY,
        given,
        policyHosts: ["https://a.corp.example", "https://b.corp.example"],
      }),
    );
    expect(several.missing).toEqual(["contentURL"]);
    expect(several.hostChoices).toEqual([
      "https://a.corp.example",
      "https://b.corp.example",
    ]);
  });

  it("takes a pasted file URL as its host, and flags a host the gate refuses", () => {
    const base = {
      version: "4.x" as const,
      tenantId: "wMpRW6Wd",
      applicationId: "904",
      environmentId: "2",
    };
    const pasted = intakeFor(
      input({
        page: NO_APTY,
        given: {
          ...base,
          contentURL:
            "https://client.app.apty.io/tenant-wMpRW6Wd/app-904/env-2/flow.json?timestamp=1",
        },
      }),
    );
    expect(field(pasted, "contentURL")).toMatchObject({
      value: "https://client.app.apty.io",
      from: "given",
    });
    expect(pasted.ready).toBe(true);

    const refused = intakeFor(
      input({
        page: NO_APTY,
        given: { ...base, contentURL: "https://client.app.apty.ai" },
      }),
    );
    expect(field(refused, "contentURL")?.issue).toEqual({
      kind: "host",
      version: "4.x",
    });
    expect(refused.ready).toBe(false);
  });

  it("asks for the application on 4.x with no page, as 4.x environments are numbered per application", () => {
    const intake = intakeFor(
      input({ page: UNREADABLE, given: { version: "4.x" } }),
    );
    expect(intake.missing).toEqual([
      "tenantId",
      "applicationId",
      "environmentId",
      "contentURL",
    ]);
  });

  it("takes the version of IDs the SE names over the page's, and asks for their host", () => {
    const intake = intakeFor(
      input({
        given: {
          tenantId: "wMpRW6Wd",
          applicationId: "904",
          environmentId: "2",
        },
        tenantConfirmed: true,
      }),
    );
    expect(field(intake, "version")).toMatchObject({ value: "4.x" });
    expect(intake.missing).toEqual(["contentURL"]);
  });

  it("asks for the version when the page runs both players", () => {
    const both = onPage({
      players: [pageConfig(), pageConfig({ version: "4.x" })],
    });
    const intake = intakeFor(input({ page: both }));
    expect(intake.missing).toEqual(["version"]);
    expect(intakeFor(input({ page: both, message: "on 4.x" })).ready).toBe(
      true,
    );
  });

  it("with several Clients of one version, takes the version from the page and leaves the tenant to the page's address", () => {
    const two = onPage({
      players: [pageConfig(), pageConfig({ tenantId: OTHER_T })],
    });
    const intake = intakeFor(input({ page: two }));
    expect(field(intake, "version")).toMatchObject({
      value: "5.x",
      from: "page",
    });
    expect(field(intake, "tenantId")).toEqual({
      field: "tenantId",
      from: "page",
    });
    expect(intake.missing).toEqual([]);
    expect(intake.ready).toBe(true);
  });

  it("does not ask to confirm a tenant that another Client on the page runs", () => {
    const two = onPage({
      players: [pageConfig(), pageConfig({ tenantId: OTHER_T })],
    });
    const message = `workflow Onboarding is missing, tenant ${OTHER_T}`;
    const intake = intakeFor(input({ page: two, message }));
    expect(intake.confirmTenant).toBeUndefined();
    expect(field(intake, "tenantId")).toMatchObject({
      value: OTHER_T,
      from: "message",
    });
    expect(intake.ready).toBe(true);
    // A tenant no Client on the page runs is still confirmed first.
    const elsewhere = intakeFor(input({ page: onPage(), message }));
    expect(elsewhere.confirmTenant).toEqual({
      tenantId: OTHER_T,
      pageTenantId: T,
    });
  });

  it("says why an ID is wrong for its version", () => {
    const intake = intakeFor(
      input({ given: { version: "5.x", applicationId: "12" } }),
    );
    expect(intake.ready).toBe(false);
    expect(field(intake, "applicationId")).toMatchObject({
      value: "12",
      from: "given",
      issue: { kind: "shape", version: "5.x", expected: "uuid" },
    });
    const four = intakeFor(
      input({
        page: undefined,
        given: { version: "4.x", tenantId: "yA87eWGa", environmentId: E },
      }),
    );
    expect(field(four, "environmentId")?.issue).toEqual({
      kind: "shape",
      version: "4.x",
      expected: "number",
    });
  });

  it("confirms once before using a tenant that is not the page's", () => {
    const named = intakeFor(input({ message: `tenant ${OTHER_T} no widget` }));
    expect(named.ready).toBe(false);
    expect(named.confirmTenant).toEqual({
      tenantId: OTHER_T,
      pageTenantId: T,
    });

    const pinned: AptyContentContext = {
      version: "5.x",
      contentURL: "https://content.apty.ai",
      tenantId: OTHER_T,
      idsFrom: { tenant: "given" },
    };
    expect(intakeFor(input({ pinned })).confirmTenant).toBeDefined();
    expect(
      intakeFor(input({ pinned, tenantConfirmed: true })).confirmTenant,
    ).toBeUndefined();
    expect(
      intakeFor(input({ pinned, given: { tenantId: OTHER_T } })).ready,
    ).toBe(true);
    expect(
      intakeFor(input({ message: `tenant ${T} widget` })).confirmTenant,
    ).toBeUndefined();
  });

  it("prefers the card over the message over the pinned case over the page", () => {
    const pinned: AptyContentContext = {
      version: "5.x",
      contentURL: "https://content.apty.ai",
      tenantId: T,
      environmentId: E,
      idsFrom: { tenant: "page", environment: "url-match" },
    };
    const intake = intakeFor(
      input({
        pinned,
        message: `env ${A}`,
        given: { environmentId: OTHER_T },
      }),
    );
    expect(field(intake, "environmentId")).toMatchObject({
      value: OTHER_T,
      from: "given",
    });
    expect(
      field(intakeFor(input({ pinned, message: `env ${A}` })), "environmentId"),
    ).toMatchObject({ value: A, from: "message" });
  });

  describe("the user ID", () => {
    const auto = (over: Partial<IntakeInput> = {}) =>
      intakeFor(input({ symptoms: ["S-AUTO"], ...over }));

    it("is not a field when no user-dependent group runs", () => {
      const intake = intakeFor(input({ pageUser: "absent" }));
      expect(field(intake, "userId")).toBeUndefined();
      expect(intake.ready).toBe(true);
    });

    it("is asked, with the copy step, only when the page gives no value", () => {
      const absent = auto({ pageUser: "absent" });
      expect(absent.missing).toEqual(["userId"]);
      expect(absent.userCopyStep).toBe(true);

      const unknown = auto();
      expect(unknown.ready).toBe(true);
      expect(unknown.userCopyStep).toBe(false);

      const found = auto({ pageUser: { value: "u-1" } });
      expect(field(found, "userId")).toMatchObject({
        value: "u-1",
        from: "page",
      });
      expect(found.ready).toBe(true);
    });

    it("uses one the SE gave or pinned, and refuses one no path can hold", () => {
      expect(auto({ pageUser: "absent", pinnedUserId: "u-2" }).ready).toBe(
        true,
      );
      const bad = auto({ given: { userId: "../x/y" } });
      expect(field(bad, "userId")?.issue).toEqual({ kind: "user" });
      expect(bad.ready).toBe(false);
    });
  });
});
