import { describe, expect, it, vi } from "vitest";

vi.mock("@apty/agent-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apty/agent-core")>()),
  STORE_BUILD: true,
}));

vi.hoisted(() => {
  (globalThis as { chrome?: unknown }).chrome = {
    tabs: {},
    storage: {
      local: { get: vi.fn(async () => ({})) },
      onChanged: { addListener: vi.fn() },
    },
    runtime: { id: "x" },
  };
});

import { allBrowserTools, browserToolGroups } from "./index";

describe("the Chrome Web Store build", () => {
  it("offers no tool that runs code from outside the package, and keeps the rest of their groups", () => {
    const names = allBrowserTools.map((tool) => tool.name);

    expect(names).not.toContain("run_console_command");
    expect(names).not.toContain("execute_skill_script");
    expect(browserToolGroups.devtools.map((tool) => tool.name)).toEqual([
      "get_network_diagnostics",
      "get_runtime_diagnostics",
    ]);
    expect(names).toContain("load_skill");
  });
});
