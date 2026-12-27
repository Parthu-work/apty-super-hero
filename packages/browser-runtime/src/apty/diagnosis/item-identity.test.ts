/**
 * Which item a message is about, through the whole responder: a name read
 * from a sentence is the published item or a question, never a statement
 * that it is not published.
 */
import type { Intake, RunCheckRequest } from "@apty/agent-core";
import { isLocalAnswer } from "@apty/agent-core";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { chrome?: unknown }).chrome = {
  runtime: { id: "a".repeat(32), sendMessage: vi.fn(), lastError: undefined },
  storage: {
    local: { get: vi.fn(async () => ({})) },
    onChanged: { addListener: vi.fn() },
    managed: { get: vi.fn(async () => ({})) },
  },
  tabs: { get: vi.fn() },
};

import { createReplaySource } from "../replay/../replay/content-source.js";
import {
  caseReplay,
  setReplaySourceFactoryForTests,
} from "../replay/case-replay.js";
import type { WhichItemOutput } from "./item-identity.js";
import { kindFiles, type Version } from "./named-item.js";
import { createDiagnosisResponder, itemOfModel } from "./responder.js";
import { withSchemaDrops } from "./schema-drops.js";
import type {
  ClientEvidence,
  ContentKind,
  DiagnosisResult,
  LoadedFile,
} from "./types.js";

const VERSIONS = ["4.x", "5.x"] as const;
const NAMES: Partial<Record<ContentKind, string[]>> = {
  workflow: [
    "Do not resubmit an order",
    "Close period 12",
    "New hire setup",
    "Tooltip style guide",
  ],
  tooltip: [
    "First login hint",
    "What is a cost centre",
    "Order is locked",
    "Save hint",
  ],
  launcher: ["Start the tour", "Get help now", "New supplier form"],
  announcement: ["System is down Sunday", "Policy update 2027"],
  validation: ["Amount is not zero", "Save before leaving"],
  checklist: ["First week tasks", "Getting started"],
};

function evidenceOf(version: Version, names = NAMES): ClientEvidence {
  const files: Record<string, LoadedFile> = {};
  let id = 100;
  for (const [kind, own] of Object.entries(names)) {
    const { file } = kindFiles(version, kind as ContentKind);
    files[file] = {
      name: file,
      status: "ok",
      json: own.map((name) => {
        id += 1;
        return version === "5.x"
          ? { sourceId: String(id), name }
          : { id, name: { en: name } };
      }),
    } as LoadedFile;
  }
  return {
    connection: { ok: true },
    observedNames:
      version === "5.x"
        ? ["workflow.json", "segment.json", ...Object.keys(files)]
        : ["flow.json", "segments.json", ...Object.keys(files)],
    files,
  } as ClientEvidence;
}

let conversation = 0;
async function ask(
  text: string,
  version: Version,
  {
    names,
    runCheck,
    more = {},
    in: id,
  }: {
    names?: typeof NAMES;
    runCheck?: RunCheckRequest;
    more?: object;
    in?: string;
  } = {},
) {
  conversation += 1;
  const evidence = evidenceOf(version, names);
  const filesOf = vi.fn(async () => evidence);
  const answer = await createDiagnosisResponder({
    pageUrlOf: async () => undefined,
    askFirstOf: async () => false,
    filesOf: filesOf as never,
    intakeOf: undefined,
    ...more,
  })(text, {
    runContext: { conversationId: id ?? `identity-${conversation}` },
    ...(runCheck ? { runCheck } : {}),
  });
  const local = isLocalAnswer(answer) ? answer : undefined;
  const asked = (local?.result as Partial<WhichItemOutput> | undefined)
    ?.whichItem;
  return {
    tool: local?.toolName,
    /** The name the check looks up. */
    name: (local?.params as { name?: string } | undefined)?.name,
    asked,
    names: asked?.items.map((i) => i.name),
    runCheck: (local?.result as Partial<WhichItemOutput> | undefined)?.runCheck,
    intake: (local?.result as { intake?: Intake } | undefined)?.intake,
    result: local?.result as DiagnosisResult | undefined,
    filesOf,
  };
}

const WORD: Partial<Record<ContentKind, string>> = {
  workflow: "workflow",
  tooltip: "tooltip",
  launcher: "launcher",
  announcement: "announcement",
  validation: "validation",
  checklist: "checklist",
};
const UNQUOTED = [
  "the N K is not showing",
  "N K does not show up",
  "our N K isn't visible on the order page",
  "why is the N K not appearing?",
  "the K N is not showing",
  "a K called N is not showing",
  "the N K is no longer shown",
  "hi team, the N K is not showing since this morning",
];

describe.each(VERSIONS)("the item of a message, %s", (version) => {
  afterEach(() => setReplaySourceFactoryForTests(createReplaySource));

  const every = Object.entries(NAMES).flatMap(([kind, names]) =>
    names.map((name) => [kind as ContentKind, name] as const),
  );

  it("finds a published name with no quotes, and never calls it unpublished", async () => {
    const wordings = every.flatMap(([kind, name]) =>
      UNQUOTED.map((wording) => ({
        kind,
        name,
        text: wording.replace("K", WORD[kind] ?? "").replace("N", name),
      })),
    );
    expect(wordings.length).toBeGreaterThanOrEqual(100);
    const wrong: string[] = [];
    const missed: string[] = [];
    for (const { kind, name, text } of wordings) {
      let got = await ask(text, version);
      // A kind word inside the name makes the kind the first question.
      if (got.intake?.kindChoices?.includes(kind)) {
        const runCheck = { packId: "content-not-visible", kind };
        got = await ask(text, version, { runCheck });
      }
      if (got.name === name) continue;
      (got.names?.includes(name) ? missed : wrong).push(
        `${text} -> ${got.name ?? got.tool}`,
      );
    }
    expect(wrong).toEqual([]);
    expect(missed).toEqual([]);
  });

  it("checks the item under its own kind when the message calls it another", async () => {
    const got = await ask(
      'the "Start the tour" tooltip is not showing',
      version,
    );
    expect(got.name).toBe("Start the tour");
    expect(got.result).toMatchObject({
      subject: { kind: "launcher" },
      saidKind: "tooltip",
    });
    const same = await ask('the "Save hint" tooltip is not showing', version);
    expect(same.result?.saidKind).toBeUndefined();
    const gone = await ask('the "Month end" tooltip is not showing', version);
    expect(gone.result?.saidKind).toBeUndefined();
    expect(gone.result?.subject.kind).toBe("tooltip");
  });

  it("does not call an item unpublished as one kind when it is published as the other the message names", async () => {
    const got = await ask(
      'the "Save hint" tooltip/launcher is not showing',
      version,
      {
        more: {
          intakeOf: async (
            _context: unknown,
            { symptoms }: { symptoms: Intake["symptoms"] },
          ) => ({
            symptoms,
            groups: [],
            fields: [{ field: "version", value: version }],
            missing: [],
            ready: true,
          }),
        },
      },
    );
    expect(got.result?.caseRun?.symptoms).toEqual(["S-TOOLTIP", "S-LAUNCHER"]);
    expect(got.name).toBe("Save hint");
    expect(JSON.stringify(got.result)).not.toMatch(/No \w+ named/);
  });

  it("shows what it is reading when the file that names the item is slow, and answers the same", async () => {
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const conversationId = `slow-${version}`;
    const file = "tooltip.json";
    let read: Promise<unknown> | undefined;
    setReplaySourceFactoryForTests((deps) => ({
      ...createReplaySource(deps),
      fetchFile: async () => {
        await arrived;
        return {
          ok: false,
          failure: "not_published",
          detail: "404",
          path: file,
        };
      },
    }));
    const answer = await createDiagnosisResponder({
      pageUrlOf: async () => undefined,
      askFirstOf: async () => false,
      streamRows: true,
      filesOf: (async () => {
        read ??= caseReplay(conversationId).source.fetchFile(
          { version } as never,
          file,
        );
        await read;
        return evidenceOf(version);
      }) as never,
      intakeOf: async (_context, { symptoms }) =>
        ({
          symptoms,
          groups: [],
          fields: [{ field: "version", value: version }],
          missing: [],
          ready: true,
        }) as unknown as Intake,
    })('the "save hint" tooltip is not showing', {
      runContext: { conversationId },
    });
    if (!isLocalAnswer(answer) || !answer.progress) {
      throw new Error("expected rows before the file arrived");
    }
    const rows = answer.progress[Symbol.asyncIterator]();
    expect(answer.toolName).toBe("run_diagnosis");
    expect((await rows.next()).value).toMatchObject({ id: "context" });
    expect((await rows.next()).value).toMatchObject({ id: `load:${file}` });
    arrive();
    const later = [];
    for (let row = await rows.next(); !row.done; row = await rows.next()) {
      later.push(row.value.id);
    }
    expect(later.some((id) => id.startsWith(`${version}:`))).toBe(true);
    expect((await answer.final)?.result).toMatchObject({
      packId: "content-not-visible",
      subject: { kind: "tooltip", query: "Save hint" },
      caseRun: expect.anything(),
      checklist: expect.arrayContaining([
        expect.objectContaining({ id: "context" }),
        expect.objectContaining({ id: `load:${file}` }),
      ]),
    });
  });

  it("takes no words of the sentence for the validation's name", async () => {
    const { result } = await ask(
      "The red warning of our form check does not go away after the value is fixed",
      version,
      {
        runCheck: {
          packId: "route",
          routeId: "WRONG_RESULT",
          kind: "validation",
        },
        more: {
          intakeOf: async (_context: unknown, { symptoms }: Intake) => ({
            symptoms,
            groups: [],
            fields: [{ field: "version", value: version }],
            missing: [],
            ready: true,
          }),
        },
      },
    );
    expect(result?.subject.kind).toBe("validation");
    expect(result?.subject.query).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("“red warning");
  });

  it("asks which one, or scans them all, when the message names none", async () => {
    const wordings = Object.values(WORD).flatMap((word) =>
      [
        "a K is not showing",
        "one of our Ks is not showing",
        "the first K does not show",
        "the last K never shows",
        "another K is not visible",
        "some K is not showing",
        "a published K is not visible",
        "the new K is not showing",
        "the migrated K does not appear",
        "an old K is not visible",
        "Ks are not visible",
      ].map((wording) => wording.replace("K", word)),
    );
    expect(wordings.length).toBeGreaterThanOrEqual(60);
    const invented: string[] = [];
    for (const text of wordings) {
      const got = await ask(text, version);
      if (got.name) invented.push(`${text} -> ${got.name}`);
    }
    expect(invented).toEqual([]);
  });

  it("does not take text on the page for the item", async () => {
    const got = await ask(
      'the button "Save" stays disabled by the validation',
      version,
    );
    expect(got.asked).toMatchObject({ kind: "validation", total: 2 });
  });

  it.each([
    'the tooltip "Ledger totals" is not showing',
    'the "Ledger totals" tooltip is not showing',
    "a tooltip called Ledger totals is not showing",
  ])("%s: checked as typed, so the answer can say it is not published", async (text) => {
    expect((await ask(text, version)).name).toBe("Ledger totals");
  });

  it("asks again nothing: a pick runs the check on that item, and Re-check keeps it", async () => {
    const text = "a tooltip is not showing";
    const { asked, runCheck } = await ask(text, version, { in: "pick" });
    const item = asked?.items.find((i) => i.name === "Order is locked");
    if (!item || !runCheck) throw new Error("expected the question");
    const request = { ...runCheck, kind: "tooltip", item };
    const picked = await ask(text, version, { runCheck: request, in: "pick" });
    expect(picked.name).toBe("Order is locked");
    const again = await ask(text, version, {
      runCheck: { ...runCheck, kind: "tooltip", fresh: true },
      in: "pick",
    });
    expect(again.name).toBe("Order is locked");
  });

  it("checks an item by its id when another has the same name", async () => {
    const names = { tooltip: ["Region hint", "Region hint", "Owner help"] };
    const text = "the Region hint tooltip is not showing";
    const { asked, runCheck } = await ask(text, version, { names });
    expect(asked?.items.map((i) => i.name)).toEqual([
      "Region hint",
      "Region hint",
    ]);
    const second = asked?.items[1];
    if (!second || !runCheck) throw new Error("expected the question");
    const picked = await ask(text, version, {
      names,
      runCheck: { ...runCheck, kind: "tooltip", item: second },
    });
    expect(picked.name).toBe(second.id);
  });

  it("checks the only one published, and says so", async () => {
    const got = await ask("a tooltip is not showing", version, {
      names: { tooltip: ["Owner help"], workflow: ["Close period 12"] },
    });
    expect(got.name).toBe("Owner help");
    expect(got.result?.onlyOne).toBe("Owner help");
  });

  it("says which item it checked when the words name one it does not have", async () => {
    const got = await ask("the Ledger totals tooltip is not showing", version, {
      names: { tooltip: ["Owner help"] },
    });
    expect(got.result?.onlyOne).toBe("Owner help");
  });

  it("says what 'not in this list' means without running a check", async () => {
    const got = await ask("a tooltip is not showing", version, {
      runCheck: {
        packId: "content-not-visible",
        kind: "tooltip",
        notListed: true,
      },
    });
    expect(got.asked).toMatchObject({ notListed: true, total: 4 });
  });

  it("asks which one when a checklist's name is not published, and does not drop the name", async () => {
    const intakeOf = async (
      _context: unknown,
      { symptoms }: { symptoms: Intake["symptoms"] },
    ) =>
      ({
        symptoms,
        groups: [],
        fields: [{ field: "version", value: version }],
        missing: [],
        openPage: false,
        userCopyStep: false,
        ready: true,
      }) as unknown as Intake;
    const got = await ask("the Sales basics checklist isn't showing", version, {
      more: { intakeOf },
    });
    expect(got.tool).toBe("which_item");
    expect(got.names?.sort()).toEqual(NAMES.checklist);
  });

  it("answers from the files as they are now, not from the case's copy of an earlier question", async () => {
    const reads: unknown[] = [];
    const filesOf = async (
      _context: unknown,
      _id: unknown,
      names: readonly string[],
      options?: { fresh?: boolean },
    ): Promise<ClientEvidence> => {
      const { file } = kindFiles(version, "tooltip");
      const first = reads.length === 0;
      if (names.includes(file)) reads.push(options);
      // The case's copy is from before the tooltip was published.
      return {
        ...evidenceOf(version, {
          tooltip:
            options?.fresh === false
              ? ["Save hint"]
              : ["Save hint", "First login hint"],
        }),
        ...(first ? {} : { fromReplay: true }),
      };
    };
    const got = await ask(
      "the First login hint tooltip is not showing",
      version,
      { more: { filesOf } },
    );
    expect(got.result?.verdict.causes.map((c) => c.ruleId)).not.toContain(
      version === "5.x" ? "CNV-02" : "C4X-02",
    );
    // Asked for once more in the case, and not again after that.
    expect(reads.filter((o) => o === undefined)).toHaveLength(2);
  });

  it("still names the item the player drops when its file is read a second time", async () => {
    const { file } = kindFiles(version, "announcement");
    const published = evidenceOf(version);
    // No text in any language: the player drops the row on both versions.
    const files = {
      ...published.files,
      [file]: {
        ...published.files[file],
        json: [
          { sourceId: "900", id: 900, name: "Policy update 2027", locales: [] },
        ],
      } as LoadedFile,
    };
    const filesOf = async (
      _context: unknown,
      _id: unknown,
      names: readonly string[],
    ): Promise<ClientEvidence> =>
      withSchemaDrops({
        ...published,
        // The version is told from the files of this one read.
        observedNames: names.filter((name) => name !== file),
        files: Object.fromEntries(
          names.flatMap((name) => {
            const read = files[name];
            return read ? [[name, read]] : [];
          }),
        ),
      });
    const got = await ask(
      "the announcement 'Policy update 2027' is not showing",
      version,
      { more: { filesOf } },
    );
    expect(
      [
        ...(got.result?.verdict.causes ?? []),
        ...(got.result?.caseRun?.issues ?? []),
      ].map((c) => c.summary),
    ).toContainEqual(expect.stringMatching(/^Dropped by the player/));
  });

  it.each([
    ["New hire setup", "workflow"],
    ["Policy update 2027", "announcement"],
  ])("lets the content say what the '%s' popup is after Run checks", async (name, kind) => {
    let ready = false;
    const more = {
      askFirstOf: async () => true,
      intakeOf: async (
        _context: unknown,
        { symptoms }: { symptoms: Intake["symptoms"] },
      ) =>
        ({
          symptoms,
          groups: [],
          fields: ready ? [{ field: "version", value: version }] : [],
          missing: [],
          openPage: false,
          userCopyStep: false,
          askFirst: !ready,
          ready,
        }) as unknown as Intake,
    };
    const text = `the '${name}' popup keeps showing`;
    const card = await ask(text, version, { more });
    expect(card.tool).toBe("case_intake");
    expect(card.filesOf).not.toHaveBeenCalled();
    ready = true;
    const got = await ask(text, version, {
      more,
      ...(card.runCheck ? { runCheck: card.runCheck as RunCheckRequest } : {}),
    });
    expect(got.result?.subject).toMatchObject({ kind, query: name });
  });

  it("reads no content file before Run checks with ask-first on", async () => {
    const intakeOf = async (
      _context: unknown,
      { symptoms }: { symptoms: Intake["symptoms"] },
    ) =>
      ({
        symptoms,
        groups: [],
        fields: [],
        missing: [],
        openPage: false,
        userCopyStep: false,
        askFirst: true,
        ready: false,
      }) as Intake;
    for (const text of [
      "a tooltip is not showing",
      "the Ledger totals tooltip is not showing",
      "Ledger totals is not showing",
    ]) {
      const got = await ask(text, version, {
        more: { askFirstOf: async () => true, intakeOf },
      });
      expect(got.tool).toBe("case_intake");
      expect(got.filesOf).not.toHaveBeenCalled();
    }
  });

  it("asks before it checks again with ask-first on, and then reads fresh files", async () => {
    let ready = false;
    const more = {
      askFirstOf: async () => true,
      intakeOf: async (
        _context: unknown,
        { symptoms }: { symptoms: Intake["symptoms"] },
      ) =>
        ({
          symptoms,
          groups: [],
          fields: ready ? [{ field: "version", value: version }] : [],
          missing: [],
          openPage: false,
          userCopyStep: false,
          askFirst: !ready,
          ready,
        }) as unknown as Intake,
    };
    const chat = `ask-first-again-${version}`;
    const text = 'the "Ledger totals" tooltip is not showing';
    const first = await ask(text, version, { more, in: chat });
    ready = true;
    const checked = await ask(text, version, {
      more,
      in: chat,
      runCheck: first.runCheck as RunCheckRequest,
    });
    expect(checked.tool).toBe("run_diagnosis");
    ready = false;
    for (const followUp of [
      "I published it, check again",
      "and the launcher?",
    ]) {
      const card = await ask(followUp, version, { more, in: chat });
      expect(card.tool).toBe("case_intake");
      expect(card.filesOf).not.toHaveBeenCalled();
      expect(Boolean((card.runCheck as RunCheckRequest).fresh)).toBe(
        followUp.includes("again"),
      );
    }
  });

  it("asks the model back about a name nothing published has, and corrects a slip", async () => {
    const sources = {
      clientExtensionId: async () => undefined,
      filesOf: (async () => evidenceOf(version)) as never,
    };
    const given = (name: string) =>
      itemOfModel(
        { packId: "content-not-visible", kind: "tooltip", name },
        sources,
        {},
      );
    expect(await given("What is a cost center")).toEqual({
      query: "What is a cost centre",
    });
    const unknown = await given("the broken one");
    expect(unknown).toMatchObject({
      whichItem: { total: 4 },
      note: expect.stringContaining("only if the user gave exactly this"),
    });
  });
});
