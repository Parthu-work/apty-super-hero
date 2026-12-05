import type { AgentInputItem } from "@openai/agents";
import { beforeEach, describe, expect, it } from "vitest";
import { CASE_CONTENT_TOOLS } from "../apty/case-content.js";
import { InMemoryStorage } from "../storage/memory.js";
import type { SerializedSession } from "../types.js";
import { Session } from "./session.js";
import { SessionStorage } from "./storage.js";

const createUserMessage = (content: string): AgentInputItem => ({
  type: "message",
  role: "user",
  content,
});

const createAssistantMessage = (content: string): AgentInputItem => ({
  type: "message",
  role: "assistant",
  status: "completed",
  content: [{ type: "output_text", text: content }],
});

describe("SessionStorage", () => {
  let storage: SessionStorage;
  let session1: Session;
  let session2: Session;

  beforeEach(async () => {
    storage = new SessionStorage(new InMemoryStorage<SerializedSession>());
    session1 = new Session("session-1");
    session2 = new Session("session-2");

    await session1.addItems([
      createUserMessage("Test"),
      createAssistantMessage("Response"),
    ]);
  });

  it("should save and load sessions", async () => {
    await storage.save(session1);
    const loaded = await storage.load("session-1");

    expect(loaded).toBeDefined();
    expect(loaded?.id).toBe("session-1");
  });

  it("should return null for non-existent session", async () => {
    const loaded = await storage.load("non-existent");
    expect(loaded).toBeNull();
  });

  it("should delete sessions", async () => {
    await storage.save(session1);
    await storage.delete("session-1");

    const loaded = await storage.load("session-1");
    expect(loaded).toBeNull();
  });

  it("should list all sessions", async () => {
    await storage.save(session1);
    await storage.save(session2);

    const summaries = await storage.listAll();
    expect(summaries.length).toBe(2);
  });

  describe("Fork tree support", () => {
    it("should get children of a session", async () => {
      const forked1 = session1.fork(0);
      const forked2 = session1.fork(0);

      await storage.save(session1);
      await storage.save(forked1);
      await storage.save(forked2);

      const children = await storage.getChildren("session-1");
      expect(children.length).toBe(2);
      expect(children.every((c) => c.parentSessionId === "session-1")).toBe(
        true,
      );
    });

    it("should build session tree", async () => {
      const forked1 = session1.fork(0);
      const forked2 = forked1.fork(0);

      await storage.save(session1);
      await storage.save(forked1);
      await storage.save(forked2);

      const tree = await storage.getSessionTree("session-1");

      expect(tree.length).toBe(1);
      expect(tree[0]?.session.id).toBe("session-1");
      expect(tree[0]?.children.length).toBe(1);
      expect(tree[0]?.children[0]?.children.length).toBe(1);
    });

    it("should get all root sessions when no rootId provided", async () => {
      const forked = session1.fork(0);

      await storage.save(session1);
      await storage.save(session2);
      await storage.save(forked);

      const tree = await storage.getSessionTree();
      expect(tree.length).toBe(2);
    });
  });
});

describe("SessionStorage: a case's content is never stored (D-2, AUDIT A13)", () => {
  const result = (name: string, text: string): AgentInputItem => ({
    type: "function_call_result",
    callId: `call-${name}`,
    name,
    status: "completed",
    output: { type: "text", text },
  });

  it("stores a case tool's result as a note, keeps other tools' results, and leaves the live session whole", async () => {
    const backing = new InMemoryStorage<SerializedSession>();
    const storage = new SessionStorage(backing);
    const session = new Session("case-1");
    await session.addItems([
      createUserMessage("the FIXTURE tour does not open"),
      result(
        "run_diagnosis",
        "segment FIXTURE-SEGMENT, selector #fixture-start",
      ),
      result("fetch_apty_file", "FIXTURE-BODY"),
      result("search_kb", "card 4001"),
    ]);

    await storage.save(session);

    const stored = JSON.stringify(await backing.load("case-1"));
    expect(stored).not.toMatch(/FIXTURE-SEGMENT|#fixture-start|FIXTURE-BODY/);
    expect(stored).toContain("card 4001");
    expect(stored).toContain("the FIXTURE tour does not open");
    expect(JSON.stringify(await session.getItems())).toContain(
      "FIXTURE-SEGMENT",
    );
  });

  it.each([
    "get_evidence_json",
    "get_apty_page_logs",
    "get_apty_client_diagnostics",
    "inspect_extension_network",
    "list_extension_network_resources",
    "ask_dapty_retry",
  ])("stores %s's result as a note: it holds what was read from the page or the Client", async (tool) => {
    expect(CASE_CONTENT_TOOLS.has(tool)).toBe(true);
    const backing = new InMemoryStorage<SerializedSession>();
    const session = new Session("evidence-1");
    await session.addItems([result(tool, "FIXTURE-EVIDENCE")]);
    await new SessionStorage(backing).save(session);
    expect(JSON.stringify(await backing.load("evidence-1"))).not.toContain(
      "FIXTURE-EVIDENCE",
    );
  });
});
