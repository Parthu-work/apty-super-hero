import type { AptyContentContext, AptyFileResult } from "@apty/agent-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { chrome?: unknown }).chrome = {
  storage: {
    local: { get: vi.fn(async () => ({})) },
    onChanged: { addListener: vi.fn() },
    managed: { get: vi.fn(async () => ({})) },
  },
};

import {
  pinContext,
  pinUser,
  setReplaySourceFactoryForTests,
} from "../replay/case-replay";
import { createReplaySource } from "../replay/content-source";
import { readUserFile } from "./user-file";

const CONTEXT: AptyContentContext = {
  version: "5.x",
  contentURL: "https://content.apty.ai",
  tenantId: "0f000000-0000-7000-8000-000000000000",
  applicationId: "0a000000-0000-7000-8000-000000000001",
  environmentId: "0e000000-0000-7000-8000-000000000002",
  idsFrom: { tenant: "given", environment: "given" },
};

let answer: AptyFileResult;
const fetchFile = vi.fn(async () => answer);

beforeEach(() => {
  fetchFile.mockClear();
  setReplaySourceFactoryForTests((deps) => ({
    ...createReplaySource(deps),
    fetchFile,
  }));
});

describe("readUserFile", () => {
  it("reads the pinned user's file by its template name, so no row shows the ID", async () => {
    pinContext("c1", CONTEXT);
    pinUser("c1", "jane@example.com");
    answer = {
      ok: true,
      path: "p",
      httpStatus: 200,
      text: "{}",
      json: { toolsCompletionProgress: {} },
    } as AptyFileResult;

    expect(await readUserFile("c1", undefined)).toEqual({
      name: "users/{userId}.json",
      status: "ok",
      json: { toolsCompletionProgress: {} },
    });
    expect(fetchFile).toHaveBeenCalledWith(CONTEXT, "users/{userId}.json", {
      userId: "jane@example.com",
    });
  });

  it("reads a 404 as the player does: empty preferences, no record", async () => {
    pinContext("c2", CONTEXT);
    pinUser("c2", "u-2");
    answer = {
      ok: false,
      failure: "not_published",
      detail: "404",
    } as AptyFileResult;
    expect(await readUserFile("c2", undefined)).toEqual({
      name: "users/{userId}.json",
      status: "ok",
      json: {},
    });
  });

  it("reads nothing without a user ID or after a failed read", async () => {
    pinContext("c3", CONTEXT);
    expect(await readUserFile("c3", undefined)).toBeUndefined();
    expect(fetchFile).not.toHaveBeenCalled();
    pinUser("c3", "u-3");
    answer = {
      ok: false,
      failure: "timeout",
      detail: "slow",
    } as AptyFileResult;
    expect(await readUserFile("c3", undefined)).toBeUndefined();
  });

  it("reads the 4.x user's file too, which the 4.x player reads (backend.ts:385-390@bbb4cbc)", async () => {
    pinContext("c4", { ...CONTEXT, version: "4.x" });
    pinUser("c4", "u-4");
    answer = {
      ok: true,
      json: { toolsCompletionProgress: {} },
    } as AptyFileResult;
    expect(await readUserFile("c4", undefined)).toEqual({
      name: "users/{userId}.json",
      status: "ok",
      json: { toolsCompletionProgress: {} },
    });
    expect(fetchFile).toHaveBeenCalledTimes(1);
  });
});
