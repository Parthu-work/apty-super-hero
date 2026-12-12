import { describe, expect, it } from "vitest";
import type { GroupInputBase } from "./check-group";
import { logs5x, runLogs5x } from "./logs-5x";

const input = (symptoms: string[]) =>
  ({ symptoms }) as unknown as GroupInputBase;

describe("logs-5x (owner P4-Q1)", () => {
  it("shows W5-06 as open on a logs case: a failed start is logged only at debug level", () => {
    const { rows, causes } = runLogs5x(input(["S-LOGS"]));
    expect(rows).toEqual([
      expect.objectContaining({
        id: "5.x:LD5-W5-06:init",
        ruleId: "LD5-W5-06",
        status: "unknown",
        label:
          "Start-up errors are logged only at debug level, so a clean console doesn't prove the widget started",
      }),
    ]);
    expect(causes).toEqual([]);
  });

  it("adds nothing to other symptoms, and reads no file", () => {
    expect(runLogs5x(input(["S-LIST"])).rows).toEqual([]);
    expect(logs5x.files("5.x", "S-LOGS")).toEqual([]);
  });
});
