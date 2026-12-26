#!/usr/bin/env node
/**
 * Keeps the Agent's mirrored player rules honest (SE flow WP1): every
 * condition in docs/development/coverage-manifest.json cites the Apty code
 * it mirrors as line ranges, each with a hash of those lines at the commit
 * it was verified on. Run against read-only checkouts of apty-dap (5.x)
 * and apty-assist (4.x) at a newer commit, a changed or missing range
 * fails and names the conditions and rule IDs to re-verify. Files under
 * the player's visibility directories that no range cites are listed as
 * unmapped.
 *
 * The manifest's shape (and, with --phase, that every condition the phase
 * lists has an entry) is always checked. Cited lines are compared only when
 * both reference checkouts are found (git work trees); otherwise the
 * command prints "skipped: reference checkouts not found" and passes, so
 * preflight and CI never depend on them.
 *
 * Ranges are read with `git show <ref>:<path>`, so the checkouts are never
 * changed. The ref is each checkout's HEAD, or the manifest's pinned commit
 * with --pinned. A range verified on a commit the ref does not contain yet
 * is skipped at that ref; a range marked `"track": false` (code an older
 * player runs, cited for the record) is never compared.
 *
 * Each repo's `release` names the latest release branch customers run
 * (`branch`, `commit`). A cited range whose lines are not in the same file at
 * that commit needs the range's own `release`: `path`, `from`, `to` and
 * `sha256` of the lines that took its place there (or `gone: true`), a
 * `note`, and `gate`, the constant or function in agent-core `releases.ts` or
 * `releases-4x.ts` the row splits on; with no `gate` the note says why the
 * row reads the same on both. A missing or stale one fails the run.
 *
 * Usage:
 *   node tooling/scripts/check-apty-coverage.mjs [--dap <dir>] [--assist <dir>]
 *       [--manifest <file>] [--phase <n>[,<n>…]] [--pinned] [--rehash]
 *       [--symptoms <symptoms.ts>]
 * Checkouts default to $APTY_DAP_DIR / $APTY_ASSIST_DIR, else ../apty-dap
 * and ../apty-assist next to this repository.
 * --rehash writes each range's hash from its own commit (seeding or
 * re-verifying).
 * From phase 3 on, --phase also fails a listed condition whose rule no
 * symptom of that phase runs: each needs a rule ID a source file names,
 * the phase's `symptoms` that run it, and a `group` one of those symptoms'
 * check groups is (agent-core `symptoms.ts`).
 * The manifest's `watch` list names Apty commits found on `development`
 * only (Phase 1-close step 5): a release branch (`branches`, a prefix such as
 * `rc-*`) that contains one fails the run when its row must change
 * (`onRelease: "change"`, W5-51) and is named to re-read otherwise. Fetch the
 * release branches first; with none fetched, each watch says so.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scratchGitEnv } from "./scratch-git-env.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const DEFAULT_MANIFEST = join(
  ROOT,
  "docs/development/coverage-manifest.json",
);
export const DEFAULT_SYMPTOMS = join(
  ROOT,
  "packages/agent-core/src/apty/coverage/symptoms.ts",
);
export const RELEASE_GATE_FILES = [
  "packages/agent-core/src/apty/releases.ts",
  "packages/agent-core/src/apty/releases-4x.ts",
].map((path) => join(ROOT, path));
export const REPOS = ["apty-dap", "apty-assist"];
const VERSIONS = new Set(["4.x", "5.x"]);
const STATUSES = new Set(["verified", "corrected", "inferred", "not_found"]);
const SHA256 = /^[0-9a-f]{64}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const WATCH_ACTIONS = new Set(["change", "re-read"]);

/** The SHA-256 of lines `from`..`to` (1-based, inclusive) of `text`, line endings normalised. */
export function hashLines(text, from, to) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (from < 1 || to < from || to > lines.length) return undefined;
  return createHash("sha256")
    .update(lines.slice(from - 1, to).join("\n"))
    .digest("hex");
}

/** A whole file's hash: every line, so lines added at the end count too. */
export function hashFile(text) {
  return hashLines(text, 1, text.replace(/\r\n?/g, "\n").split("\n").length);
}

/**
 * Files under `unmappedRoots` that were read and decide nothing the Agent
 * mirrors, each as one whole-file range, so drift in them is named like a
 * condition's.
 */
function examinedEntries(manifest) {
  return (manifest.examined ?? []).map((e) => ({
    id: `examined ${e.repo}:${e.path}`,
    ruleIds: [],
    ranges: [{ ...e, whole: true }],
    source: e,
  }));
}

function releaseShape(release) {
  if (typeof release?.note !== "string" || !release.note) {
    return ["release: note"];
  }
  if (release.gate !== undefined && typeof release.gate !== "string") {
    return ["release: gate"];
  }
  if (release.gone === true) return [];
  return Number.isInteger(release.from) &&
    Number.isInteger(release.to) &&
    release.from >= 1 &&
    release.to >= release.from &&
    SHA256.test(release.sha256 ?? "")
    ? []
    : ["release: lines or sha256"];
}

/** Problems with the manifest's shape, one string each; empty when it is well formed. */
export function shapeProblems(manifest) {
  const problems = [];
  if (!manifest || !Array.isArray(manifest.conditions)) {
    return ["the manifest has no conditions list"];
  }
  const seen = new Set();
  manifest.conditions.forEach((c, i) => {
    const at = `conditions[${i}]${c?.id ? ` (${c.id})` : ""}`;
    if (typeof c?.id !== "string" || !c.id) problems.push(`${at}: no id`);
    for (const name of [c?.id, ...(c?.aliases ?? [])]) {
      if (typeof name !== "string") continue;
      if (seen.has(name)) problems.push(`${at}: ${name} is listed twice`);
      seen.add(name);
    }
    if (!VERSIONS.has(c?.version)) problems.push(`${at}: version`);
    if (!STATUSES.has(c?.status)) problems.push(`${at}: status`);
    if (typeof c?.condition !== "string" || !c.condition) {
      problems.push(`${at}: no condition text`);
    }
    if (!Array.isArray(c?.ruleIds)) problems.push(`${at}: ruleIds`);
    // A condition nothing visible decides (analytics) is recorded with why it has no row.
    if (c?.noRow !== undefined) {
      if (typeof c.noRow !== "string" || !c.noRow) {
        problems.push(`${at}: noRow`);
      } else if (c.ruleIds?.length) {
        problems.push(`${at}: noRow with ruleIds`);
      }
    }
    if (
      c?.symptoms !== undefined &&
      !(
        Array.isArray(c.symptoms) &&
        c.symptoms.every((s) => typeof s === "string")
      )
    ) {
      problems.push(`${at}: symptoms`);
    }
    if (!Array.isArray(c?.ranges)) {
      problems.push(`${at}: ranges`);
      return;
    }
    if (c.status !== "not_found" && c.ranges.length === 0) {
      problems.push(`${at}: no range cited`);
    }
    c.ranges.forEach((r, j) => {
      const where = `${at} range ${j}`;
      if (!REPOS.includes(r?.repo)) problems.push(`${where}: repo`);
      if (typeof r?.commit !== "string" || !r.commit) {
        problems.push(`${where}: commit`);
      }
      if (typeof r?.path !== "string" || !r.path || r.path.startsWith("/")) {
        problems.push(`${where}: path`);
      }
      if (!Number.isInteger(r?.from) || !Number.isInteger(r?.to)) {
        problems.push(`${where}: lines`);
      } else if (r.from < 1 || r.to < r.from) {
        problems.push(`${where}: lines ${r.from}-${r.to}`);
      }
      if (r?.sha256 !== undefined && !SHA256.test(r.sha256)) {
        problems.push(`${where}: sha256`);
      }
      if (r?.track !== undefined && typeof r.track !== "boolean") {
        problems.push(`${where}: track`);
      }
      if (r?.release !== undefined) {
        problems.push(...releaseShape(r.release).map((p) => `${where}: ${p}`));
      }
    });
  });
  if (manifest.examined !== undefined && !Array.isArray(manifest.examined)) {
    problems.push("examined: not a list");
  }
  (Array.isArray(manifest.examined) ? manifest.examined : []).forEach(
    (e, i) => {
      const at = `examined[${i}] (${e?.path})`;
      if (typeof e?.verdict !== "string" || !e.verdict) {
        problems.push(`${at}: verdict`);
      }
      if (!REPOS.includes(e?.repo)) problems.push(`${at}: repo`);
      if (typeof e?.commit !== "string" || !e.commit) {
        problems.push(`${at}: commit`);
      }
      if (typeof e?.path !== "string" || !e.path || e.path.startsWith("/")) {
        problems.push(`${at}: path`);
      }
      if (e?.sha256 !== undefined && !SHA256.test(e.sha256)) {
        problems.push(`${at}: sha256`);
      }
    },
  );
  for (const [repo, { release } = {}] of Object.entries(manifest.repos ?? {})) {
    if (release && !(release.branch && COMMIT.test(release.commit ?? ""))) {
      problems.push(
        `repos ${repo}: release needs a branch and a full 40-character commit`,
      );
    }
  }
  const ids = new Set(manifest.conditions.map((c) => c?.id));
  (manifest.watch ?? []).forEach((w, i) => {
    const at = `watch[${i}]`;
    if (!ids.has(w?.condition)) {
      problems.push(`${at}: condition ${w?.condition} is not in the manifest`);
    }
    if (!REPOS.includes(w?.repo))
      problems.push(`${at}: unknown repo ${w?.repo}`);
    if (!COMMIT.test(w?.commit ?? "")) {
      problems.push(`${at}: commit must be a full 40-character hash`);
    }
    if (!/^[^*]+\*$/.test(w?.branches ?? "")) {
      problems.push(`${at}: branches must be a prefix ending in * (rc-*)`);
    }
    if (!WATCH_ACTIONS.has(w?.onRelease)) {
      problems.push(`${at}: onRelease must be "change" or "re-read"`);
    }
  });
  return problems;
}

/** Conditions a phase lists that have no manifest entry (by id or alias). */
export function missingForPhase(manifest, phase) {
  const listed = manifest.phases?.[String(phase)];
  if (!Array.isArray(listed)) return [`phase ${phase} lists no conditions`];
  const known = new Set(
    manifest.conditions.flatMap((c) => [c.id, ...(c.aliases ?? [])]),
  );
  return listed.filter((id) => !known.has(id));
}

/**
 * Each tracked range checked at `refs[repo]` in its checkout: `changed`
 * when the lines hash differently, `missing` when the file or the lines are
 * gone, `newer` when the range was verified on a commit the ref does not
 * contain, `unhashed` when the manifest holds no hash for it yet.
 */
export function checkRanges(manifest, dirs, refs, io) {
  const findings = [];
  const files = new Map();
  for (const c of [...manifest.conditions, ...examinedEntries(manifest)]) {
    c.ranges.forEach((r, index) => {
      const dir = dirs[r.repo];
      if (!dir || r.track === false) return;
      const where = { id: c.id, ruleIds: c.ruleIds, range: r, index };
      if (!r.sha256) {
        findings.push({ ...where, kind: "unhashed" });
        return;
      }
      const ref = refs[r.repo] ?? "HEAD";
      if (!io.contains(dir, ref, r.commit)) {
        findings.push({ ...where, kind: "newer", detail: `not in ${ref}` });
        return;
      }
      const key = `${r.repo}\0${r.path}`;
      if (!files.has(key)) files.set(key, io.show(dir, ref, r.path));
      const text = files.get(key);
      const now =
        text === undefined
          ? undefined
          : r.whole
            ? hashFile(text)
            : hashLines(text, r.from, r.to);
      if (now === undefined) {
        findings.push({
          ...where,
          kind: "missing",
          detail:
            text === undefined ? `file not in ${ref}` : "lines past the end",
        });
      } else if (now !== r.sha256) {
        findings.push({ ...where, kind: "changed", detail: `at ${ref}` });
      }
    });
  }
  return findings;
}

const linesOf = (text) => text.replace(/\r\n?/g, "\n").split("\n");

/** Whether `block` stands in `lines` as consecutive lines, anywhere. */
function holds(lines, block) {
  for (let at = 0; at + block.length <= lines.length; at++) {
    if (block.every((line, i) => lines[at + i] === line)) return true;
  }
  return false;
}

/**
 * Each tracked range compared with the repo's release pin: `unsplit` when its
 * lines are not in the file there and it carries no `release`, `drifted` when
 * the release lines are no longer the ones noted, `needless` when the lines
 * are the same after all, `ungated` when `gate` names no exported release
 * gate, `no-pin` once per repo whose release commit is not in the checkout.
 */
export function releaseFindings(manifest, dirs, gates, io = GIT_IO) {
  const findings = [];
  const files = new Map();
  const read = (repo, commit, path) => {
    const key = `${repo}\0${commit}\0${path}`;
    if (!files.has(key)) files.set(key, io.show(dirs[repo], commit, path));
    return files.get(key);
  };
  const usable = new Map();
  for (const [repo, { release } = {}] of Object.entries(manifest.repos ?? {})) {
    if (!release || !dirs[repo]) continue;
    const held = io.contains(dirs[repo], release.commit, release.commit);
    if (held) usable.set(repo, release);
    else findings.push({ kind: "no-pin", repo, detail: release.branch });
  }
  for (const c of manifest.conditions) {
    c.ranges.forEach((r, index) => {
      const pin = usable.get(r.repo);
      if (!pin || r.track === false) return;
      const where = { id: c.id, ruleIds: c.ruleIds, range: r, index };
      const cited = read(r.repo, r.commit, r.path);
      const there = read(r.repo, pin.commit, r.path);
      if (cited === undefined) return;
      const same =
        there !== undefined &&
        holds(linesOf(there), linesOf(cited).slice(r.from - 1, r.to));
      const noted = r.release;
      if (!noted) {
        if (!same) {
          findings.push({ ...where, kind: "unsplit", detail: pin.branch });
        }
        return;
      }
      if (noted.gate && !gates.has(noted.gate)) {
        findings.push({ ...where, kind: "ungated", detail: noted.gate });
      }
      if (same) {
        findings.push({ ...where, kind: "needless", detail: pin.branch });
        return;
      }
      if (noted.gone) {
        if (there !== undefined) {
          findings.push({
            ...where,
            kind: "drifted",
            detail: `the file is back in ${pin.branch}`,
          });
        }
        return;
      }
      const text = noted.path ? read(r.repo, pin.commit, noted.path) : there;
      if (
        text === undefined ||
        hashLines(text, noted.from, noted.to) !== noted.sha256
      ) {
        findings.push({ ...where, kind: "drifted", detail: pin.branch });
      }
    });
  }
  return findings;
}

/** The names of the release gates agent-core exports. */
export const releaseGates = (texts) =>
  new Set(
    texts.flatMap((text) =>
      [...text.matchAll(/export (?:const|function) (\w+)/g)].map((m) => m[1]),
    ),
  );

/** Files under the manifest's `unmappedRoots` in a checkout that no range cites. */
export function unmappedFiles(manifest, repo, files) {
  const roots = manifest.unmappedRoots?.[repo] ?? [];
  const cited = new Set(
    [...manifest.conditions, ...examinedEntries(manifest)].flatMap((c) =>
      c.ranges.filter((r) => r.repo === repo).map((r) => r.path),
    ),
  );
  return files.filter(
    (file) =>
      roots.some((root) => file.startsWith(`${root.replace(/\/+$/, "")}/`)) &&
      /\.(ts|tsx)$/.test(file) &&
      !/\.(test|spec)\.tsx?$/.test(file) &&
      !cited.has(file),
  );
}

const git = (dir, args) =>
  execFileSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    env: scratchGitEnv(),
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });

/** Reads a checkout through git only, so it is never changed. */
export const GIT_IO = {
  show(dir, ref, path) {
    try {
      return git(dir, ["show", `${ref}:${path}`]);
    } catch {
      return undefined;
    }
  },
  contains(dir, ref, commit) {
    const base = commit.replace(/\^+$/, "");
    try {
      git(dir, ["merge-base", "--is-ancestor", base, ref]);
      return true;
    } catch {
      return false;
    }
  },
  files(dir, ref) {
    return git(dir, ["ls-tree", "-r", "--name-only", ref])
      .split("\n")
      .filter(Boolean);
  },
  /** Local and remote-tracking branches, or only those containing `commit` (undefined: the commit is not here). */
  branches(dir, commit) {
    const args = ["for-each-ref", "--format=%(refname:short)"];
    if (commit) {
      try {
        git(dir, ["cat-file", "-e", `${commit}^{commit}`]);
      } catch {
        return undefined;
      }
      args.push("--contains", commit);
    }
    return git(dir, [...args, "refs/heads", "refs/remotes"])
      .split("\n")
      .filter(Boolean);
  },
};

/** Each watched commit: `released` (with the release branches holding it), `pending`, or `unknown` (why). */
export function watchFindings(manifest, dirs, io = GIT_IO) {
  return (manifest.watch ?? []).map((watch) => {
    const dir = dirs[watch.repo];
    if (!dir) return { watch, kind: "unknown", detail: "checkout not found" };
    const prefix = watch.branches.slice(0, -1);
    const isRelease = (ref) => (ref.split("/").pop() ?? "").startsWith(prefix);
    const releases = io.branches(dir).filter(isRelease);
    if (releases.length === 0) {
      return {
        watch,
        kind: "unknown",
        detail: `no ${watch.branches} branch fetched`,
      };
    }
    const holding = io.branches(dir, watch.commit);
    if (holding === undefined) {
      return { watch, kind: "unknown", detail: "commit not in the checkout" };
    }
    const released = holding.filter(isRelease);
    return released.length > 0
      ? { watch, kind: "released", branches: released }
      : { watch, kind: "pending", checked: releases.length };
  });
}

/** Writes each range's hash from the file at the range's own commit. */
export function rehash(manifest, dirs, io = GIT_IO) {
  const problems = [];
  const files = new Map();
  for (const c of manifest.conditions) {
    for (const r of c.ranges) {
      const dir = dirs[r.repo];
      if (!dir) {
        problems.push(`${c.id}: no checkout of ${r.repo}`);
        continue;
      }
      const key = `${r.repo}\0${r.commit}\0${r.path}`;
      if (!files.has(key)) {
        files.set(key, io.show(dir, r.commit, r.path));
      }
      const text = files.get(key);
      const sha =
        text === undefined ? undefined : hashLines(text, r.from, r.to);
      if (sha === undefined) {
        problems.push(
          `${c.id}: ${r.repo}:${r.path}:${r.from}-${r.to}@${r.commit} cannot be read`,
        );
        delete r.sha256;
      } else {
        r.sha256 = sha;
      }
    }
  }
  for (const e of manifest.examined ?? []) {
    const dir = dirs[e.repo];
    const text = dir ? io.show(dir, e.commit, e.path) : undefined;
    if (text === undefined) {
      problems.push(`examined ${e.repo}:${e.path}@${e.commit} cannot be read`);
      delete e.sha256;
    } else {
      e.sha256 = hashFile(text);
    }
  }
  return problems;
}

/** From this phase on, every condition a phase lists must be run by one of that phase's symptoms (owner, 2026-12-05). */
export const REACH_FROM_PHASE = 3;

/**
 * The symptom table in agent-core `symptoms.ts`, read as text so the audit
 * needs no build: each symptom's own check groups (`OWN`) and the symptoms
 * each phase turns on (`PHASE_SYMPTOMS`, phase 1 first).
 */
export function parseSymptomTable(source) {
  const block = (start, end) => {
    const from = source.indexOf(start);
    if (from < 0) return "";
    const to = source.indexOf(end, from);
    return source.slice(from, to < 0 ? undefined : to);
  };
  const strings = (text) => [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const own = {};
  for (const m of block("const OWN", "\n};").matchAll(
    /"(S-[A-Z]+)":\s*\[([^\]]*)\]/g,
  )) {
    own[m[1]] = strings(m[2]);
  }
  const phaseBlock = block("const PHASE_SYMPTOMS", "\n];");
  const body = phaseBlock.slice(phaseBlock.indexOf("= [") + 3);
  const phases = [...body.matchAll(/\[([^[\]]*)\]/g)].map((m) => strings(m[1]));
  return { own, phases };
}

/** Context and Platform run for every symptom (`groupsFor`). */
const ALWAYS_RUN = ["Context", "Platform"];

/**
 * The conditions `phase` lists whose rule no symptom of that phase runs:
 * no rule ID, a rule ID no source file names, no `symptoms` of the phase,
 * or a `group` none of those symptoms' check groups is.
 */
export function unreachedForPhase(manifest, phase, table, namesRule) {
  const listed = manifest.phases?.[String(phase)] ?? [];
  const phaseSymptoms = new Set(table.phases[Number(phase) - 1] ?? []);
  const byName = new Map();
  for (const c of manifest.conditions) {
    for (const name of [c.id, ...(c.aliases ?? [])]) byName.set(name, c);
  }
  const problems = [];
  for (const id of listed) {
    const c = byName.get(id);
    if (!c) continue;
    const at = c.id === id ? id : `${id} (${c.id})`;
    if (c.noRow) continue;
    if (c.ruleIds.length === 0) {
      problems.push(`${at}: no rule`);
      continue;
    }
    const unnamed = c.ruleIds.filter((rule) => !namesRule(rule));
    if (unnamed.length === c.ruleIds.length) {
      problems.push(`${at}: no source file names ${unnamed.join(", ")}`);
      continue;
    }
    const symptoms = (c.symptoms ?? []).filter((s) => phaseSymptoms.has(s));
    if (symptoms.length === 0) {
      problems.push(
        `${at}: no phase ${phase} symptom runs ${c.ruleIds.join(", ")}`,
      );
      continue;
    }
    const runs = symptoms.some((s) =>
      [...ALWAYS_RUN, ...(table.own[s] ?? [])].includes(c.group),
    );
    if (!runs) {
      problems.push(
        `${at}: ${symptoms.join(", ")} do not run the ${c.group} group`,
      );
    }
  }
  return problems;
}

const RULE_SOURCES = [
  "packages/agent-core/src",
  "packages/browser-runtime/src",
];

/** Whether a non-test source file under RULE_SOURCES names `rule` as a string literal. */
export function sourceRuleNamer(root = ROOT) {
  const texts = [];
  for (const dir of RULE_SOURCES) {
    const out = execFileSync("git", ["-C", root, "ls-files", dir], {
      encoding: "utf8",
      env: scratchGitEnv(),
    });
    for (const file of out.split("\n")) {
      if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
      texts.push(readFileSync(join(root, file), "utf8"));
    }
  }
  return ruleNamerFor(texts);
}

/**
 * A rule is named when a file writes it out, or when one file declares its
 * family (`family: "AN4"`) and names its condition: the 4.x shared helpers
 * (`ruleRow(g, "A4-09")`) build the ID from both.
 */
export function ruleNamerFor(texts) {
  return (rule) =>
    texts.some((text) => {
      if (text.includes(`"${rule}"`)) return true;
      const dash = rule.indexOf("-");
      if (dash < 0) return false;
      return (
        text.includes(`family: "${rule.slice(0, dash)}"`) &&
        text.includes(`"${rule.slice(dash + 1)}"`)
      );
    });
}

function parseArgs(argv) {
  const options = { rehash: false, pinned: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--rehash") options.rehash = true;
    else if (arg === "--pinned") options.pinned = true;
    else if (
      ["--dap", "--assist", "--manifest", "--phase", "--symptoms"].includes(arg)
    ) {
      options[arg.slice(2)] = argv[++i];
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function checkoutDirs(options) {
  const pick = (given, env, sibling) => {
    const dir = given || process.env[env] || join(ROOT, "..", sibling);
    if (!existsSync(dir)) return undefined;
    try {
      git(dir, ["rev-parse", "--git-dir"]);
      return dir;
    } catch {
      return undefined;
    }
  };
  return {
    "apty-dap": pick(options.dap, "APTY_DAP_DIR", "apty-dap"),
    "apty-assist": pick(options.assist, "APTY_ASSIST_DIR", "apty-assist"),
  };
}

const rangeText = (r) => `${r.repo}:${r.path}:${r.from}-${r.to}@${r.commit}`;

function main() {
  const options = parseArgs(process.argv.slice(2));
  const file = options.manifest ?? DEFAULT_MANIFEST;
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  const shape = shapeProblems(manifest);
  if (shape.length > 0) {
    console.error("✗ The coverage manifest is malformed:");
    for (const problem of shape) console.error(`  ${problem}`);
    process.exit(1);
  }
  for (const phase of options.phase?.split(",") ?? []) {
    const missing = missingForPhase(manifest, phase);
    if (missing.length > 0) {
      console.error(
        `✗ Phase ${phase} conditions with no manifest entry: ${missing.join(", ")}`,
      );
      process.exit(1);
    }
    if (Number(phase) >= REACH_FROM_PHASE) {
      const table = parseSymptomTable(
        readFileSync(options.symptoms ?? DEFAULT_SYMPTOMS, "utf8"),
      );
      const unreached = unreachedForPhase(
        manifest,
        phase,
        table,
        sourceRuleNamer(),
      );
      if (unreached.length > 0) {
        console.error(
          `✗ Phase ${phase} conditions no phase ${phase} symptom runs:`,
        );
        for (const problem of unreached) console.error(`  ${problem}`);
        process.exit(1);
      }
    }
  }
  const dirs = checkoutDirs(options);
  if (options.rehash) {
    const problems = rehash(manifest, dirs);
    writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
    for (const problem of problems) console.error(`  ${problem}`);
    console.log(
      `${problems.length === 0 ? "✓" : "✗"} Rehashed ${manifest.conditions.length} conditions`,
    );
    process.exit(problems.length === 0 ? 0 : 1);
  }
  if (!dirs["apty-dap"] || !dirs["apty-assist"]) {
    const absent = REPOS.filter((repo) => !dirs[repo]).join(", ");
    console.log(
      `✓ ${manifest.conditions.length} conditions well formed; line check skipped: reference checkouts not found (${absent})`,
    );
    return;
  }
  const refs = Object.fromEntries(
    REPOS.map((repo) => [
      repo,
      options.pinned ? (manifest.repos?.[repo]?.pinned ?? "HEAD") : "HEAD",
    ]),
  );
  const findings = checkRanges(manifest, dirs, refs, GIT_IO);
  for (const repo of REPOS) {
    let files = [];
    try {
      files = GIT_IO.files(dirs[repo], refs[repo]);
    } catch {
      continue;
    }
    for (const unmapped of unmappedFiles(manifest, repo, files)) {
      console.log(`  unmapped: ${repo}:${unmapped}`);
    }
  }
  let mustChange = 0;
  for (const f of watchFindings(manifest, dirs)) {
    const w = f.watch;
    const what = `${w.condition} ${w.repo}@${w.commit.slice(0, 8)}`;
    if (f.kind === "released" && w.onRelease === "change") {
      mustChange++;
      console.error(
        `  ${w.condition}: ${f.branches.join(", ")} contains ${w.commit.slice(0, 8)}: ${w.note}`,
      );
    } else if (f.kind === "released") {
      console.log(`  released: ${what} in ${f.branches.join(", ")}: re-read`);
    } else if (f.kind === "pending") {
      console.log(
        `  watch: ${what} in no ${w.branches} branch yet (${f.checked} checked)`,
      );
    } else console.log(`  watch: ${what}: ${f.detail}`);
  }
  if (mustChange > 0) {
    console.error(
      `✗ ${mustChange} watched commit(s) reached a release; change the rows named above`,
    );
    process.exit(1);
  }
  const release = releaseFindings(
    manifest,
    dirs,
    releaseGates(RELEASE_GATE_FILES.map((path) => readFileSync(path, "utf8"))),
  );
  const apart = release.filter((f) => f.kind !== "no-pin");
  for (const f of release) {
    if (f.kind === "no-pin") {
      console.log(
        `  release: ${f.repo} ${f.detail} is not in the checkout; fetch it to compare the rows with what customers run`,
      );
    } else {
      console.error(
        `  ${f.kind}: ${f.id} (rules ${f.ruleIds.join(", ")}) ${rangeText(f.range)}: ${f.detail}`,
      );
    }
  }
  if (apart.length > 0) {
    console.error(
      `✗ ${apart.length} cited range(s) read otherwise in the release customers run; split the rows by release or note why they stay the same: ${[...new Set(apart.map((f) => f.id))].join(", ")}`,
    );
    process.exit(1);
  }
  const noted = manifest.conditions.flatMap((c) =>
    c.ranges.filter((r) => r.release),
  );
  if (release.length === 0 && noted.length > 0) {
    console.log(
      `  release: ${noted.length} cited range(s) read otherwise in ${REPOS.map((repo) => manifest.repos?.[repo]?.release?.branch).join(" / ")}: ${noted.filter((r) => r.release.gate).length} split by release, the rest noted as the same for the row`,
    );
  }
  const INFO = new Set(["unhashed", "newer"]);
  const failing = findings.filter((f) => !INFO.has(f.kind));
  for (const f of findings) {
    const rules =
      f.ruleIds.length > 0 ? ` (rules ${f.ruleIds.join(", ")})` : "";
    const line = `  ${f.kind}: ${f.id}${rules} ${rangeText(f.range)}${f.detail ? `: ${f.detail}` : ""}`;
    (INFO.has(f.kind) ? console.log : console.error)(line);
  }
  if (failing.length > 0) {
    const ids = [...new Set(failing.map((f) => f.id))];
    console.error(
      `✗ ${failing.length} cited range(s) changed or missing at ${refs["apty-dap"]} / ${refs["apty-assist"]}; re-verify ${ids.join(", ")}`,
    );
    process.exit(1);
  }
  const mapped = manifest.conditions.filter((c) => c.ruleIds.length > 0).length;
  console.log(
    `✓ ${manifest.conditions.length} conditions; every hashed range matches the checkouts; ${mapped}/${manifest.conditions.length} have ruleIds; ${manifest.examined?.length ?? 0} files read that decide nothing`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
