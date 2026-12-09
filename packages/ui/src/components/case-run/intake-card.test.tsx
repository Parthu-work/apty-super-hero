import type { Intake } from "@apty/agent-core";
import { fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { IntakeCard } from "./intake-card";

const TENANT = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER = "11111111-2222-4333-8444-555555555555";
const ENV = "0e1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

const intakeOf = (over: Partial<Intake> = {}): Intake => ({
  symptoms: ["S-AUTO"],
  groups: ["Context", "Platform", "Load", "Item", "User history"],
  fields: [
    { field: "version", value: "5.x", from: "page" },
    { field: "tenantId", value: TENANT, from: "page" },
    { field: "applicationId", from: "page" },
    { field: "environmentId", from: "page" },
    { field: "userId" },
  ],
  missing: [],
  openPage: false,
  userCopyStep: false,
  askFirst: true,
  ready: false,
  ...over,
});

/** The card is checked as rendered in the chat, which provides the page's landmarks. */
const violations = async () =>
  (
    await axe.run(screen.getByTestId("intake-card"), {
      resultTypes: ["violations"],
    })
  ).violations.map((v) => v.id);

describe("IntakeCard", () => {
  it("shows the page's values marked as such, and sends none of them unchanged", async () => {
    const onRun = vi.fn();
    render(<IntakeCard intake={intakeOf()} onRun={onRun} />);

    expect(screen.getByLabelText("Tenant ID")).toHaveValue(TENANT);
    expect(screen.getAllByText("from page")).toHaveLength(2);
    expect(screen.getAllByText("from the page URL")).toHaveLength(2);
    expect(screen.getByText(/no Apty file is read/)).toBeInTheDocument();
    expect(await violations()).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Run checks" }));
    expect(onRun).toHaveBeenCalledWith({});
  });

  it("asks which kind of item it is, with only the kinds found, and sends the choice (owner 3b)", async () => {
    const onRun = vi.fn();
    render(
      <IntakeCard
        intake={intakeOf({
          symptoms: [],
          groups: [],
          fields: [],
          askFirst: false,
          kindChoices: ["workflow", "checklist"],
        })}
        onRun={onRun}
      />,
    );
    const group = screen.getByRole("radiogroup", {
      name: "Which kind of item is it?",
    });
    expect(
      Array.from(group.querySelectorAll("label")).map((l) => l.textContent),
    ).toEqual(["Workflow", "Checklist"]);
    const run = screen.getByRole("button", { name: "Run checks" });
    expect(run).toBeDisabled();
    expect(await violations()).toEqual([]);

    fireEvent.click(screen.getByRole("radio", { name: "Checklist" }));
    fireEvent.click(run);
    expect(onRun).toHaveBeenCalledWith({}, "checklist");
  });

  it.each([
    ["undecided", "Apty item (kind decided after Run checks)"],
    ["launcher", "Item: Launcher"],
  ] as const)("ask-first, before any content read: shows the item's kind as %s (PR 139 item 3a)", (itemKind, text) => {
    render(
      <IntakeCard
        intake={intakeOf({ askFirst: true, itemKind })}
        onRun={vi.fn()}
      />,
    );
    expect(screen.getByTestId("intake-item-kind")).toHaveTextContent(text);
  });

  it("marks its form busy only while the chat is busy, not while a value is missing (owner B7)", () => {
    const { rerender } = render(
      <IntakeCard intake={intakeOf({ missing: ["userId"] })} onRun={vi.fn()} />,
    );
    const form = screen
      .getByRole("button", { name: "Run checks" })
      .closest("form");
    expect(form).toHaveAttribute("aria-busy", "false");
    rerender(
      <IntakeCard
        intake={intakeOf({ missing: ["userId"] })}
        onRun={vi.fn()}
        busy
      />,
    );
    expect(form).toHaveAttribute("aria-busy", "true");
  });

  it("sends what the SE changed, and a value that did not come from the page", () => {
    const onRun = vi.fn();
    render(
      <IntakeCard
        intake={intakeOf({
          fields: [
            { field: "version", value: "5.x", from: "page" },
            { field: "tenantId", value: TENANT, from: "page" },
            { field: "environmentId", value: ENV, from: "message" },
          ],
        })}
        onRun={onRun}
      />,
    );

    fireEvent.change(screen.getByLabelText("Tenant ID"), {
      target: { value: ` ${OTHER} ` },
    });
    fireEvent.click(screen.getByRole("button", { name: "Run checks" }));
    expect(onRun).toHaveBeenCalledWith({
      tenantId: OTHER,
      environmentId: ENV,
    });
  });

  it("asks for what is missing, with the copy step for the user ID, and waits until it is given", async () => {
    const onRun = vi.fn();
    render(
      <IntakeCard
        intake={intakeOf({
          askFirst: false,
          missing: ["userId"],
          userCopyStep: true,
        })}
        onRun={onRun}
      />,
    );

    const run = screen.getByRole("button", { name: "Run checks" });
    expect(run).toBeDisabled();
    expect(
      screen.getByText(/apty_player_local_storage_user_id/),
    ).toHaveTextContent("{appId}-{envId}");
    fireEvent.change(screen.getByLabelText(/User ID/), {
      target: { value: "u-42" },
    });
    expect(run).toBeEnabled();
    fireEvent.click(run);
    expect(onRun).toHaveBeenCalledWith({ userId: "u-42" });
    expect(await violations()).toEqual([]);
  });

  it("C-16: with the copy step, it also says how dev mode shows the User Id", () => {
    render(
      <IntakeCard
        intake={intakeOf({
          askFirst: false,
          missing: ["userId"],
          userCopyStep: true,
        })}
        onRun={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/apty_player_dev_mode', 'true'\)/),
    ).toHaveTextContent("open the widget's Settings");
  });

  it("says specifically why an ID cannot be used, tied to its field", async () => {
    render(
      <IntakeCard
        intake={intakeOf({
          fields: [
            { field: "version", value: "5.x", from: "given" },
            {
              field: "applicationId",
              value: "12",
              from: "given",
              issue: { kind: "shape", version: "5.x", expected: "uuid" },
            },
          ],
        })}
        onRun={vi.fn()}
      />,
    );

    const input = screen.getByLabelText("Application ID");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(
      "An application ID is a UUID in 5.x.",
    );
    expect(await violations()).toEqual([]);
  });

  it("waits for an ID it said cannot be used to be changed, so Run checks does not post the same card again (hand test 2026-12-08)", () => {
    const onRun = vi.fn();
    render(
      <IntakeCard
        intake={intakeOf({
          fields: [
            { field: "version", value: "5.x", from: "given" },
            {
              field: "applicationId",
              value: "12",
              from: "given",
              issue: { kind: "shape", version: "5.x", expected: "uuid" },
            },
          ],
        })}
        onRun={onRun}
      />,
    );

    const run = screen.getByRole("button", { name: "Run checks" });
    expect(run).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Application ID"), {
      target: { value: OTHER },
    });
    expect(run).toBeEnabled();
  });

  it("asks before using a tenant other than the page's, and says to open the page", () => {
    render(
      <IntakeCard
        intake={intakeOf({
          askFirst: false,
          openPage: true,
          confirmTenant: { tenantId: OTHER, pageTenantId: TENANT },
          problem: "No application in app-urls.json has that environment.",
        })}
        onRun={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        `Use tenant ${OTHER} instead of this page's tenant (${TENANT})?`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Open the page where it fails/),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("app-urls.json");
    expect(
      screen.getByRole("button", { name: "Use this tenant and run checks" }),
    ).toBeEnabled();
  });

  it("warns that IDs from a Client not running on this page may be another tenant's", () => {
    render(
      <IntakeCard
        intake={intakeOf({ clientNotOnPage: true })}
        onRun={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/installed Apty Client that doesn't run on this page/),
    ).toBeInTheDocument();
  });

  describe("the content host, when the page shows no Apty config", () => {
    const noConfig = (over: Partial<Intake> = {}) =>
      intakeOf({
        askFirst: false,
        openPage: true,
        pageReason: "no-config",
        fields: [
          { field: "version" },
          { field: "tenantId" },
          { field: "applicationId" },
          { field: "environmentId" },
          { field: "contentURL" },
        ],
        missing: [
          "version",
          "tenantId",
          "applicationId",
          "environmentId",
          "contentURL",
        ],
        ...over,
      });

    it("says why the page gave nothing, and fills every field from a pasted content-file URL", async () => {
      const onRun = vi.fn();
      render(<IntakeCard intake={noConfig()} onRun={onRun} />);

      expect(
        screen.getByText(/Apty is on this page, but its config can't be read/),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Open the page where it fails/)).toBeNull();
      const host = screen.getByLabelText("Content host (needed)");
      expect(host).toHaveAttribute(
        "placeholder",
        expect.stringContaining("https://client.app.apty.io"),
      );
      expect(await violations()).toEqual([]);

      fireEvent.change(host, {
        target: {
          value:
            "https://client.app.apty.io/tenant-wMpRW6Wd/app-904/env-2/flow.json?timestamp=1&token=",
        },
      });
      expect(host).toHaveValue("https://client.app.apty.io");
      expect(screen.getByLabelText("Tenant ID (needed)")).toHaveValue(
        "wMpRW6Wd",
      );
      fireEvent.click(screen.getByRole("button", { name: "Run checks" }));
      expect(onRun).toHaveBeenCalledWith({
        version: "4.x",
        tenantId: "wMpRW6Wd",
        applicationId: "904",
        environmentId: "2",
        contentURL: "https://client.app.apty.io",
      });
    });

    it("offers the policy's hosts to pick from", () => {
      render(
        <IntakeCard
          intake={noConfig({
            hostChoices: ["https://a.corp.example", "https://b.corp.example"],
          })}
          onRun={vi.fn()}
        />,
      );
      const host = screen.getByLabelText("Content host (needed)");
      const list = document.getElementById(host.getAttribute("list") as string);
      expect(
        Array.from(list?.querySelectorAll("option") ?? [], (o) => o.value),
      ).toEqual(["https://a.corp.example", "https://b.corp.example"]);
    });

    it("words a failed run, marks the field, and waits for a change before running again", () => {
      render(
        <IntakeCard
          intake={noConfig({
            fields: [
              { field: "version", value: "4.x", from: "given" },
              { field: "tenantId", value: "wMpRW6Wd", from: "given" },
              { field: "applicationId", value: "904", from: "given" },
              { field: "environmentId", value: "2", from: "given" },
              {
                field: "contentURL",
                value: "https://client.app.apty.io",
                from: "given",
              },
            ],
            missing: [],
            problem: "No content host.",
            problemCode: "host_not_allowed",
            problemField: "contentURL",
          })}
          onRun={vi.fn()}
        />,
      );
      expect(screen.getByRole("alert")).toHaveTextContent(
        "isn't an Apty content host",
      );
      const host = screen.getByLabelText("Content host");
      expect(host).toHaveAttribute("aria-invalid", "true");
      const run = screen.getByRole("button", { name: "Run checks" });
      expect(run).toBeDisabled();
      fireEvent.change(host, {
        target: { value: "https://client.eu1.apty.io" },
      });
      expect(run).toBeEnabled();
    });

    it("says a host is not one the version's player reads", () => {
      render(
        <IntakeCard
          intake={noConfig({
            missing: [],
            fields: [
              { field: "version", value: "4.x", from: "given" },
              {
                field: "contentURL",
                value: "https://client.app.apty.ai",
                from: "given",
                issue: { kind: "host", version: "4.x" },
              },
            ],
          })}
          onRun={vi.fn()}
        />,
      );
      expect(screen.getByLabelText("Content host")).toHaveAccessibleDescription(
        "This isn't an Apty 4.x content host (https://*.apty.io) or one your organization's policy names.",
      );
    });
  });
});
