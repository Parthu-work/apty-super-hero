import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkRanges,
  GIT_IO,
  hashLines,
  missingForPhase,
  parseSymptomTable,
  rehash,
  releaseFindings,
  releaseGates,
  ruleNamerFor,
  shapeProblems,
  unmappedFiles,
  unreachedForPhase,
  watchFindings,
} from "./check-apty-coverage.mjs";
import { scratchGitEnv } from "./scratch-git-env.mjs";

const SCRIPT = fileURLToPath(
  new URL("./check-apty-coverage.mjs", import.meta.url),
);

const git = (dir, ...args) =>
  execFileSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    env: {
      ...scratchGitEnv(),
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.com",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.com",
    },
  }).trim();

/** A throwaway "apty-dap" with two commits: the second changes line 2 of the cited file. */
function fakeDap() {
  const dir = mkdtempSync(join(tmpdir(), "apty-coverage-"));
  git(dir, "init", "-q");
  const file = join(dir, "packages/player/segments.service.ts");
  mkdirSync(join(dir, "packages/player"), { recursive: true });
  writeFileSync(file, "a\nb\nc\nd\n");
  writeFileSync(join(dir, "packages/player/other.ts"), "x\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "one");
  const first = git(dir, "rev-parse", "HEAD");
  writeFileSync(file, "a\nB\nc\nd\n");
  git(dir, "commit", "-q", "-am", "two");
  const second = git(dir, "rev-parse", "HEAD");
  return { dir, first, second };
}

const entry = (ranges, extra = {}) => ({
  id: "W5-08",
  aliases: [],
  version: "5.x",
  condition: "The display mode is per environment.",
  decidedBy: "F",
  group: "Widget",
  status: "verified",
  ruleIds: ["WNV-07"],
  ranges,
  ...extra,
});

const range = (commit, from, to, extra = {}) => ({
  repo: "apty-dap",
  commit,
  path: "packages/player/segments.service.ts",
  from,
  to,
  ...extra,
});

test("hashes the cited lines, with line endings normalised, and nothing past the end", () => {
  assert.equal(hashLines("a\nb\nc", 2, 3), hashLines("a\r\nb\r\nc", 2, 3));
  assert.notEqual(hashLines("a\nb\nc", 1, 2), hashLines("a\nb\nc", 2, 3));
  assert.equal(hashLines("a\nb", 2, 3), undefined);
  assert.equal(hashLines("a\nb", 0, 1), undefined);
});

test("finds a malformed manifest: duplicate ids or aliases, bad ranges, no citation", () => {
  assert.deepEqual(
    shapeProblems({ conditions: [entry([range("c1", 1, 2)])] }),
    [],
  );
  const problems = shapeProblems({
    conditions: [
      entry([range("c1", 3, 2)]),
      entry([], { id: "W5-09", aliases: ["W5-08"] }),
      entry([{ ...range("c1", 1, 1), path: "/abs" }], { id: "W5-10" }),
      entry([], { id: "W5-11", status: "not_found" }),
    ],
  });
  assert.deepEqual(problems, [
    "conditions[0] (W5-08) range 0: lines 3-2",
    "conditions[1] (W5-09): W5-08 is listed twice",
    "conditions[1] (W5-09): no range cited",
    "conditions[2] (W5-10) range 0: path",
  ]);
  assert.deepEqual(shapeProblems({}), ["the manifest has no conditions list"]);
});

test("names a phase's conditions that have no entry, by id or alias", () => {
  const manifest = {
    phases: { 1: ["W5-08", "G5-12", "F4-07"] },
    conditions: [entry([], { aliases: ["G5-12"] })],
  };
  assert.deepEqual(missingForPhase(manifest, 1), ["F4-07"]);
  assert.deepEqual(missingForPhase(manifest, 2), [
    "phase 2 lists no conditions",
  ]);
});

test("the command checks each phase in a comma list", () => {
  const { first } = fakeDap();
  const dir = mkdtempSync(join(tmpdir(), "apty-manifest-"));
  const runWith = (phases) => {
    const file = join(dir, "m.json");
    writeFileSync(
      file,
      JSON.stringify({ phases, conditions: [entry([range(first, 1, 2)])] }),
    );
    try {
      execFileSync("node", [SCRIPT, "--manifest", file, "--phase", "1,2"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, APTY_DAP_DIR: "", APTY_ASSIST_DIR: "" },
      });
      return { code: 0, out: "" };
    } catch (error) {
      return { code: error.status, out: `${error.stdout}${error.stderr}` };
    }
  };

  const gap = runWith({ 1: ["W5-08"], 2: ["T5-01"] });
  assert.equal(gap.code, 1);
  assert.match(gap.out, /Phase 2 conditions with no manifest entry: T5-01/);
  assert.equal(runWith({ 1: ["W5-08"], 2: ["W5-08"] }).code, 0);
});

test("passes unchanged lines, fails changed ones naming the rules, and skips old or newer code", () => {
  const { dir, first, second } = fakeDap();
  const manifest = {
    conditions: [
      entry([range(first, 3, 4), range(first, 1, 2)]),
      entry([range(first, 1, 2, { track: false })], { id: "W5-09" }),
      entry([range(second, 2, 2)], { id: "W5-10" }),
    ],
  };
  assert.deepEqual(rehash(manifest, { "apty-dap": dir }), []);

  const atFirst = checkRanges(
    manifest,
    { "apty-dap": dir },
    { "apty-dap": first },
    GIT_IO,
  );
  assert.deepEqual(
    atFirst.map((f) => [f.id, f.kind]),
    [["W5-10", "newer"]],
  );

  const atHead = checkRanges(manifest, { "apty-dap": dir }, {}, GIT_IO);
  assert.deepEqual(
    atHead.map((f) => [f.id, f.index, f.kind, f.ruleIds]),
    [["W5-08", 1, "changed", ["WNV-07"]]],
  );
});

test("names a cited file or lines that are gone, and a range with no hash yet", () => {
  const { dir, first } = fakeDap();
  const manifest = {
    conditions: [
      entry([
        range(first, 1, 1, {
          path: "packages/player/gone.ts",
          sha256: "0".repeat(64),
        }),
        range(first, 9, 9, { sha256: "0".repeat(64) }),
        range(first, 1, 1),
      ]),
    ],
  };
  assert.deepEqual(
    checkRanges(manifest, { "apty-dap": dir }, {}, GIT_IO).map((f) => [
      f.kind,
      f.detail,
    ]),
    [
      ["missing", "file not in HEAD"],
      ["missing", "lines past the end"],
      ["unhashed", undefined],
    ],
  );
});

test("lists files under the player's visibility directories that no range cites", () => {
  const manifest = {
    unmappedRoots: { "apty-dap": ["packages/player"] },
    conditions: [entry([range("c1", 1, 1)])],
  };
  assert.deepEqual(
    unmappedFiles(manifest, "apty-dap", [
      "packages/player/segments.service.ts",
      "packages/player/other.ts",
      "packages/player/other.test.ts",
      "packages/player/readme.md",
      "packages/admin/x.ts",
    ]),
    ["packages/player/other.ts"],
  );
});

test("a file read and recorded as deciding nothing is not unmapped, and a later change to it is named", () => {
  const { dir, first } = fakeDap();
  const other = "packages/player/other.ts";
  const manifest = {
    unmappedRoots: { "apty-dap": ["packages/player"] },
    conditions: [entry([range(first, 1, 1)])],
    examined: [
      {
        repo: "apty-dap",
        path: other,
        commit: first,
        verdict: "Decides nothing: re-exports (other.ts:1).",
      },
    ],
  };
  assert.deepEqual(shapeProblems(manifest), []);
  assert.deepEqual(
    unmappedFiles(manifest, "apty-dap", [
      "packages/player/segments.service.ts",
      other,
    ]),
    [],
  );
  assert.deepEqual(rehash(manifest, { "apty-dap": dir }), []);
  assert.match(manifest.examined[0].sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(checkRanges(manifest, { "apty-dap": dir }, {}, GIT_IO), []);

  writeFileSync(join(dir, other), "x\ny\n");
  git(dir, "commit", "-q", "-am", "three");
  assert.deepEqual(
    checkRanges(manifest, { "apty-dap": dir }, {}, GIT_IO).map((f) => [
      f.id,
      f.kind,
    ]),
    [[`examined apty-dap:${other}`, "changed"]],
  );
});

test("an examined file needs a repo, a path, a commit and its verdict", () => {
  const manifest = {
    conditions: [],
    examined: [
      { repo: "apty-dap", path: "a.ts", commit: "c1" },
      { repo: "elsewhere", path: "b.ts", commit: "c1", verdict: "x" },
      { repo: "apty-dap", path: "/c.ts", verdict: "x" },
    ],
  };
  assert.deepEqual(shapeProblems(manifest), [
    "examined[0] (a.ts): verdict",
    "examined[1] (b.ts): repo",
    "examined[2] (/c.ts): commit",
    "examined[2] (/c.ts): path",
  ]);
});

test("the command fails on drift, passes at the pin, and skips the line check unless both checkouts are found", () => {
  const { dir, first } = fakeDap();
  const manifestFile = join(
    mkdtempSync(join(tmpdir(), "apty-manifest-")),
    "m.json",
  );
  const manifest = {
    repos: { "apty-dap": { pinned: first } },
    phases: { 1: ["W5-08"] },
    conditions: [entry([range(first, 1, 2)])],
  };
  rehash(manifest, { "apty-dap": dir });
  writeFileSync(manifestFile, JSON.stringify(manifest));
  const run = (...args) => {
    try {
      return {
        code: 0,
        out: execFileSync(
          "node",
          [SCRIPT, "--manifest", manifestFile, ...args],
          {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
            env: { ...process.env, APTY_DAP_DIR: "", APTY_ASSIST_DIR: "" },
          },
        ),
      };
    } catch (error) {
      return { code: error.status, out: `${error.stdout}${error.stderr}` };
    }
  };
  const missingDir = join(tmpdir(), "no-such-checkout");
  const notGit = mkdtempSync(join(tmpdir(), "apty-not-git-"));
  for (const [dap, assist] of [
    [missingDir, missingDir],
    [dir, missingDir],
    [dir, notGit],
  ]) {
    const skipped = run("--dap", dap, "--assist", assist, "--phase", "1");
    assert.equal(skipped.code, 0, skipped.out);
    assert.match(skipped.out, /skipped: reference checkouts not found/);
    assert.doesNotMatch(skipped.out, /changed:/);
  }

  const assistCheckout = fakeDap().dir;
  const drift = run("--dap", dir, "--assist", assistCheckout);
  assert.equal(drift.code, 1);
  assert.match(drift.out, /changed: W5-08 \(rules WNV-07\)/);

  const pinned = run("--dap", dir, "--assist", assistCheckout, "--pinned");
  assert.equal(pinned.code, 0, pinned.out);
});

const SYMPTOMS_TS = `
const OWN: Record<SymptomId, readonly CheckGroup[]> = {
  "S-LIST": ["Load", "Widget", "Item"],
  "S-SAVE": ["Load", "User history"],
  "S-CHECKLIST": ["Load", "Item", "User history"],
};

const PHASE_SYMPTOMS: ReadonlyArray<readonly SymptomId[]> = [
  ["S-LIST"],
  [],
  ["S-SAVE", "S-CHECKLIST"],
];
`;

test("reads each symptom's groups and each phase's symptoms from symptoms.ts", () => {
  assert.deepEqual(parseSymptomTable(SYMPTOMS_TS), {
    own: {
      "S-LIST": ["Load", "Widget", "Item"],
      "S-SAVE": ["Load", "User history"],
      "S-CHECKLIST": ["Load", "Item", "User history"],
    },
    phases: [["S-LIST"], [], ["S-SAVE", "S-CHECKLIST"]],
  });
});

test("names a phase 3 condition whose rule no phase 3 symptom runs, and passes one that is run", () => {
  const table = parseSymptomTable(SYMPTOMS_TS);
  const named = (rule) => rule !== "GHOST-01";
  const condition = (id, extra) =>
    entry([range("c1", 1, 2)], { id, group: "User history", ...extra });
  const manifest = {
    phases: { 3: ["C-3", "C-12", "C-4", "C-5", "C-6", "C-7", "C-9"] },
    conditions: [
      condition("C-3", {
        aliases: ["C-12"],
        ruleIds: ["UH5-C-3"],
        symptoms: ["S-SAVE"],
      }),
      condition("C-4", { ruleIds: [] }),
      condition("C-5", { ruleIds: ["GHOST-01"], symptoms: ["S-SAVE"] }),
      condition("C-6", { ruleIds: ["LD5-C-6"] }),
      condition("C-7", { ruleIds: ["LD5-C-7"], symptoms: ["S-LIST"] }),
      condition("C-9", {
        ruleIds: ["LI5-C-9"],
        group: "Widget",
        symptoms: ["S-SAVE"],
      }),
    ],
  };
  assert.deepEqual(unreachedForPhase(manifest, 3, table, named), [
    "C-4: no rule",
    "C-5: no source file names GHOST-01",
    "C-6: no phase 3 symptom runs LD5-C-6",
    "C-7: no phase 3 symptom runs LD5-C-7",
    "C-9: S-SAVE do not run the Widget group",
  ]);
  const reached = condition("C-9", {
    ruleIds: ["LI5-C-9"],
    group: "Platform",
    symptoms: ["S-SAVE"],
  });
  assert.deepEqual(
    unreachedForPhase(
      { phases: { 3: ["C-9"] }, conditions: [reached] },
      3,
      table,
      named,
    ),
    [],
  );
});

test("the command fails --phase 3 on an unreached condition and passes once a phase 3 symptom runs it", () => {
  const dir = mkdtempSync(join(tmpdir(), "apty-reach-"));
  const symptoms = join(dir, "symptoms.ts");
  writeFileSync(symptoms, SYMPTOMS_TS);
  const runWith = (extra) => {
    const file = join(dir, "m.json");
    writeFileSync(
      file,
      JSON.stringify({
        phases: { 3: ["C-3"] },
        conditions: [
          entry([range("c1", 1, 2)], {
            id: "C-3",
            group: "User history",
            ruleIds: ["UH5-C-3"],
            ...extra,
          }),
        ],
      }),
    );
    try {
      execFileSync(
        "node",
        [SCRIPT, "--manifest", file, "--phase", "3", "--symptoms", symptoms],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
          env: { ...process.env, APTY_DAP_DIR: "", APTY_ASSIST_DIR: "" },
        },
      );
      return { code: 0, out: "" };
    } catch (error) {
      return { code: error.status, out: `${error.stdout}${error.stderr}` };
    }
  };
  const unreached = runWith({ symptoms: ["S-LIST"] });
  assert.equal(unreached.code, 1);
  assert.match(unreached.out, /C-3: no phase 3 symptom runs UH5-C-3/);
  assert.equal(runWith({ symptoms: ["S-SAVE"] }).code, 0);
});

test("names a rule written out, or built by a shared helper from its family and condition", () => {
  const names = ruleNamerFor([
    'const a = { ruleId: "CL5-C5-04" };',
    'const g = { family: "AN4", noun: "announcement" };\nruleRow(g, "A4-09", evidence);',
  ]);
  assert.equal(names("CL5-C5-04"), true);
  assert.equal(names("AN4-A4-09"), true);
  assert.equal(names("AN4-A4-99"), false);
  assert.equal(names("TP4-A4-09"), false);
});

test("a condition recorded as having no row passes the reach check; one with rules may not say so", () => {
  const table = parseSymptomTable(SYMPTOMS_TS);
  const quiet = entry([range("c1", 1, 2)], {
    id: "C-23",
    group: "Analytics",
    ruleIds: [],
    noRow: "analytics only: nothing visible",
  });
  assert.deepEqual(
    unreachedForPhase(
      { phases: { 3: ["C-23"] }, conditions: [quiet] },
      3,
      table,
      () => true,
    ),
    [],
  );
  assert.deepEqual(shapeProblems({ conditions: [quiet] }), []);
  assert.deepEqual(
    shapeProblems({ conditions: [{ ...quiet, ruleIds: ["LD5-C-23"] }] }),
    ["conditions[0] (C-23): noRow with ruleIds"],
  );
  assert.deepEqual(shapeProblems({ conditions: [{ ...quiet, noRow: "" }] }), [
    "conditions[0] (C-23): noRow",
  ]);
});

/** A throwaway repository with a release branch cut before `later`, the watched commit. */
function fakeReleases() {
  const dir = mkdtempSync(join(tmpdir(), "apty-watch-"));
  git(dir, "init", "-q", "-b", "development");
  writeFileSync(join(dir, "a.ts"), "a\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "one");
  git(dir, "branch", "rc-1.0.0");
  writeFileSync(join(dir, "a.ts"), "b\n");
  git(dir, "commit", "-q", "-am", "two");
  return { dir, later: git(dir, "rev-parse", "HEAD") };
}

const watch = (commit, extra = {}) => ({
  condition: "W5-08",
  repo: "apty-dap",
  commit,
  branches: "rc-*",
  onRelease: "change",
  note: "The row changes once a release has it.",
  ...extra,
});

test("a watched development-only commit is pending until a release branch contains it, then named", () => {
  const { dir, later } = fakeReleases();
  const manifest = {
    conditions: [entry([], { status: "not_found" })],
    watch: [watch(later)],
  };
  const dirs = { "apty-dap": dir };
  assert.deepEqual(
    watchFindings(manifest, dirs).map((f) => [f.kind, f.branches]),
    [["pending", undefined]],
  );
  git(dir, "branch", "rc-1.1.0", later);
  assert.deepEqual(
    watchFindings(manifest, dirs).map((f) => [f.kind, f.branches]),
    [["released", ["rc-1.1.0"]]],
  );
  const unknown = watchFindings(
    {
      conditions: [entry([], { status: "not_found" })],
      watch: [watch("f".repeat(40))],
    },
    dirs,
  );
  assert.equal(unknown[0].kind, "unknown");
  assert.match(unknown[0].detail, /not in the checkout/);
  const noReleases = mkdtempSync(join(tmpdir(), "apty-watch-none-"));
  git(noReleases, "init", "-q", "-b", "development");
  git(noReleases, "commit", "-q", "--allow-empty", "-m", "one");
  const none = watchFindings(
    {
      conditions: [entry([], { status: "not_found" })],
      watch: [watch(git(noReleases, "rev-parse", "HEAD"))],
    },
    { "apty-dap": noReleases },
  );
  assert.equal(none[0].kind, "unknown");
  assert.match(none[0].detail, /no rc-\* branch/);
});

test("the command fails once a release has a commit whose row must change, and only names one to re-read", () => {
  const { dir, later } = fakeReleases();
  const first = git(dir, "rev-parse", "HEAD~1");
  const manifestFile = join(
    mkdtempSync(join(tmpdir(), "apty-manifest-")),
    "m.json",
  );
  const write = (watches) => {
    const manifest = {
      repos: { "apty-dap": { pinned: first } },
      conditions: [entry([], { status: "not_found" })],
      watch: watches,
    };
    writeFileSync(manifestFile, JSON.stringify(manifest));
  };
  const run = () => {
    try {
      return {
        code: 0,
        out: execFileSync(
          "node",
          [SCRIPT, "--manifest", manifestFile, "--dap", dir, "--assist", dir],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        ),
      };
    } catch (error) {
      return { code: error.status, out: `${error.stdout}${error.stderr}` };
    }
  };
  write([watch(later)]);
  const pending = run();
  assert.equal(pending.code, 0, pending.out);
  assert.match(pending.out, /watch: W5-08 .* in no rc-\* branch yet/);
  git(dir, "branch", "rc-1.1.0", later);
  const released = run();
  assert.equal(released.code, 1);
  assert.match(
    released.out,
    /W5-08: rc-1\.1\.0 contains .*The row changes once a release has it/,
  );
  write([watch(later, { onRelease: "re-read" })]);
  const reread = run();
  assert.equal(reread.code, 0, reread.out);
  assert.match(reread.out, /released: W5-08 .* rc-1\.1\.0: re-read/);
});

test("a watch needs a known condition, a repo, a full commit, a branch prefix and what to do", () => {
  const problems = shapeProblems({
    conditions: [entry([], { status: "not_found" })],
    watch: [
      watch("f".repeat(40), { condition: "NOPE" }),
      watch("abc", { branches: "rc*x", onRelease: "maybe", repo: "x" }),
    ],
  });
  assert.equal(problems.length, 5, problems.join("\n"));
  assert.ok(problems.some((p) => /watch\[0\].*NOPE/.test(p)));
  assert.ok(problems.some((p) => /watch\[1\].*commit/.test(p)));
});

test("a range that reads otherwise at the release pin needs a release split or a reason", () => {
  const { dir, first, second } = fakeDap();
  const path = "packages/player/segments.service.ts";
  const text = (commit) => git(dir, "show", `${commit}:${path}`);
  const cited = {
    repo: "apty-dap",
    commit: first,
    path,
    from: 2,
    to: 2,
    sha256: hashLines(text(first), 2, 2),
  };
  const kinds = (range, commit = second) =>
    releaseFindings(
      {
        repos: { "apty-dap": { release: { branch: "rc-5.2.5", commit } } },
        conditions: [entry([range])],
      },
      { "apty-dap": dir },
      new Set(["NEW_PANEL_FROM"]),
    ).map((f) => f.kind);
  const release = {
    from: 2,
    to: 2,
    sha256: hashLines(text(second), 2, 2),
    gate: "NEW_PANEL_FROM",
    note: "upper case from the release on",
  };

  assert.deepEqual(kinds(cited), ["unsplit"]);
  assert.deepEqual(kinds({ ...cited, from: 3, to: 3 }), []);
  assert.deepEqual(kinds({ ...cited, track: false }), []);
  assert.deepEqual(kinds({ ...cited, release }), []);
  assert.deepEqual(
    kinds({ ...cited, release: { ...release, gate: "NO_SUCH_FROM" } }),
    ["ungated"],
  );
  assert.deepEqual(
    kinds({ ...cited, release: { ...release, sha256: cited.sha256 } }),
    ["drifted"],
  );
  assert.deepEqual(kinds({ ...cited, release }, first), ["needless"]);
  assert.deepEqual(kinds({ ...cited, release: { gone: true, note: "x" } }), [
    "drifted",
  ]);
  assert.deepEqual(kinds(cited, "0".repeat(40)), ["no-pin"]);
});

test("a release note without its reason, lines or full pin is malformed", () => {
  const range = {
    repo: "apty-dap",
    commit: "abc",
    path: "a.ts",
    from: 1,
    to: 1,
  };
  const problems = (release, repos) =>
    shapeProblems({ repos, conditions: [entry([{ ...range, release }])] });
  assert.match(problems({ gone: true }).join(), /release: note/);
  assert.match(problems({ note: "x", from: 1, to: 1 }).join(), /sha256/);
  assert.deepEqual(problems({ gone: true, note: "x" }), []);
  assert.match(
    problems(undefined, {
      "apty-dap": { release: { branch: "rc-5.2.5", commit: "abc" } },
    }).join(),
    /full 40-character commit/,
  );
});

test("release gates are the constants and functions agent-core exports", () => {
  assert.deepEqual(
    [
      ...releaseGates([
        "export const A_FROM = 1;\nconst b = 2;\nexport function mayHave() {}",
      ]),
    ],
    ["A_FROM", "mayHave"],
  );
});

test("reads the checkout it is given, not the repository a git hook names", () => {
  const hooked = mkdtempSync(join(tmpdir(), "apty-coverage-hooked-"));
  git(hooked, "init", "-q");
  git(hooked, "commit", "-q", "--allow-empty", "-m", "base");
  git(hooked, "worktree", "add", "-q", join(hooked, "linked"));
  const gitDir = join(hooked, ".git/worktrees/linked");
  const state = () => [
    readFileSync(join(hooked, ".git/config"), "utf8"),
    git(hooked, "log", "--all", "--format=%H"),
  ];
  const untouched = state();
  const before = process.env.GIT_DIR;
  process.env.GIT_DIR = gitDir;
  try {
    const { dir, first } = fakeDap();
    assert.equal(
      GIT_IO.show(dir, first, "packages/player/segments.service.ts"),
      "a\nb\nc\nd\n",
    );
  } finally {
    if (before === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = before;
  }
  assert.deepEqual(state(), untouched);
});
