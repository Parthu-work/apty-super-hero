/**
 * DV5-01 / DV5-02: the segments and rules the 5.x player's own dev-mode
 * panel lists as connected, against the Agent's evaluation of the same
 * published files. The panel lists the segments whose rule is met and the
 * rules whose result is `true` (`DevModeSection.tsx:84-96@3f3adba`,
 * `use-dev-mode-details.ts:49-60@rc-5.2.5`).
 */
import {
  type AptyVersion,
  type CheckGroup,
  groupsForVersion,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { fileOf, text } from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import type { RuleId } from "./types.js";

const V: AptyVersion = "5.x";
const MAX_LISTED = 10;

interface Compared {
  name: string;
  player: boolean;
  agent: boolean;
}

const line = (noun: string, c: Compared) =>
  `${noun} "${c.name}": the player says ${c.player}, the Agent says ${c.agent}`;

function row(
  noun: "segment" | "rule",
  differ: readonly Compared[],
  listed: number,
): Finding {
  const segment = noun === "segment";
  const base = {
    ruleId: (segment ? "DV5-01" : "DV5-02") as RuleId,
    condition: segment ? "DV5-01" : "DV5-02",
    group: (segment ? "Audience" : "Rules") as CheckGroup,
    subject: `connected-${noun}s`,
  };
  if (differ.length === 0) {
    return {
      ...base,
      label: `The player's connected ${noun}s (${listed}) match the Agent's results`,
      status: "pass",
    };
  }
  return {
    ...base,
    label: `The player decides ${differ.length} ${noun}(s) otherwise than the Agent`,
    status: "unknown",
    candidate: true,
    reason: `The widget's dev-mode panel shows what the player itself decided: ${differ
      .slice(0, 3)
      .map((c) => `${noun} "${c.name}" is ${c.player} for it`)
      .join(
        "; ",
      )}. The player's result decides what shows. It can come from an earlier page state or an older copy of the files.`,
    fix: "Reload the page, open the widget's Settings again and re-check. If they still differ, trust the player's result and send both to Apty support.",
    evidence: differ.slice(0, MAX_LISTED).map((c) => line(noun, c)),
  };
}

/** @internal */
export function runPlayerLists5x(input: GroupInputBase) {
  const evaluation = input.evidence.ruleEval;
  const connected = evaluation?.connected;
  if (!evaluation || !connected) return { rows: [], causes: [] };
  const wanted = new Set(groupsForVersion(input.symptoms, V));
  const agentOf = (ruleId: string) =>
    evaluation.player?.[ruleId]?.agent ?? evaluation.results[ruleId];
  const compare = (
    listed: readonly string[],
    items: readonly { name: string; ruleId: string }[],
  ): Compared[] =>
    items.flatMap(({ name, ruleId }) => {
      const agent = agentOf(ruleId);
      const player = listed.includes(name.trim());
      const shared = items.filter((i) => i.name === name).length > 1;
      return typeof agent !== "boolean" || shared || agent === player
        ? []
        : [{ name, player, agent }];
    });
  const out: Finding[] = [];
  const segmentFile = fileOf(input.evidence, "segment.json");
  if (connected.segments && segmentFile.status === "ok") {
    const segments = keptRows(segmentFile).flatMap((s) => {
      const name = text(s.name);
      const ruleId = text(s.ruleId);
      return name && ruleId && s.isActive !== false ? [{ name, ruleId }] : [];
    });
    out.push(
      row(
        "segment",
        compare(connected.segments, segments),
        connected.segments.length,
      ),
    );
  }
  if (connected.rules) {
    const rules = Object.entries(evaluation.names).map(([ruleId, name]) => ({
      ruleId,
      name,
    }));
    out.push(
      row("rule", compare(connected.rules, rules), connected.rules.length),
    );
  }
  return collect(
    V,
    out.filter((f) => wanted.has(f.group)),
  );
}

export const playerLists5x: CheckGroupPack<GroupInputBase> = {
  id: "player-lists-5x",
  version: V,
  groups: ["Audience", "Rules"],
  files: () => [],
  run: runPlayerLists5x,
};
