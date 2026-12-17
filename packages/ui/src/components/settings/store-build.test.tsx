import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/context";
import { ThemeProvider } from "../../theme/context";
import { SettingsPage } from "./index";

vi.mock("@apty/agent-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apty/agent-core")>()),
  STORE_BUILD: true,
}));

beforeEach(() => {
  window.matchMedia =
    window.matchMedia ??
    ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
});

function memoryStorage() {
  return {
    save: vi.fn(async () => {}),
    load: vi.fn(async () => null),
    delete: vi.fn(async () => {}),
    listAll: vi.fn(async () => []),
    query: vi.fn(async () => []),
    watch: vi.fn(() => () => {}),
  };
}

describe("Settings in the Chrome Web Store build", () => {
  it("offers no skill execution switch", async () => {
    render(
      <I18nProvider storageAdapter={memoryStorage() as never}>
        <ThemeProvider storageAdapter={memoryStorage() as never}>
          <SettingsPage
            storageAdapter={memoryStorage() as never}
            initialTab="general"
          />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(
      await screen.findByText(/No analytics or telemetry are collected/),
    ).toBeTruthy();
    expect(screen.queryByText("Skill execution (experimental)")).toBeNull();
    expect(
      screen.queryByRole("switch", { name: "Enable skill execution" }),
    ).toBeNull();
  });
});
