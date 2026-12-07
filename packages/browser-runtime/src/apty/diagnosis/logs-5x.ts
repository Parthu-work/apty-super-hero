/**
 * Owner P4-Q1: the 5.x logs case says what 4.x S-LOGS says with LD4-D-15
 * (decision D-15: a clean console proves nothing). The 5.x player logs a
 * failed start only at debug level (`define-widget-content-script.tsx:74-84`
 * at apty-dap `3f3adba8`), and the logs check reads errors only.
 */
import {
  type CheckGroupPack,
  collect,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { startUpLoggedAtDebug5x } from "./workflow-5x.js";

/** @internal */
export function runLogs5x(input: GroupInputBase): GroupOutput {
  if (!input.symptoms.includes("S-LOGS")) return { rows: [], causes: [] };
  return collect("5.x", [
    startUpLoggedAtDebug5x(
      "Start-up errors are logged only at debug level, so a clean console doesn't prove the widget started",
    ),
  ]);
}

export const logs5x: CheckGroupPack<GroupInputBase> = {
  id: "logs-5x",
  version: "5.x",
  groups: ["Load"],
  files: () => [],
  run: runLogs5x,
};
