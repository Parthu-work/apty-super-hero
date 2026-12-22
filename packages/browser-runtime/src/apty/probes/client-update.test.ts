import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clientUpdateOf,
  compareVersions,
  updateXmlVersion,
} from "./client-update";

const ID = "a".repeat(32);
const UPDATE_URL = "https://content.apty.ai/tenant-t1/update.xml";

const xml = (appId: string, version: string) =>
  `<?xml version='1.0' encoding='UTF-8'?>
<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>
  <app appid='${appId}'>
    <updatecheck codebase='https://content.apty.ai/tenant-t1/assets/5.4.0/widget/client-chrome.crx' version='${version}' />
  </app>
</gupdate>`;

function stubChrome(info: Record<string, unknown>, granted = true) {
  vi.stubGlobal("chrome", {
    permissions: { contains: async () => granted },
    management: { get: async () => ({ id: ID, ...info }) },
  });
}

const respond = (status: number, body: string) =>
  vi.fn(async () => new Response(body, { status }));

describe("ADM5-02: the installed Client against its update file", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the version the update file gives this Client, and compares versions part by part", () => {
    expect(updateXmlVersion(xml(ID, "5.4.0.7"), ID)).toBe("5.4.0.7");
    expect(updateXmlVersion(xml("b".repeat(32), "5.4.0.7"), ID)).toBe(
      undefined,
    );
    expect(compareVersions("5.4.0.6", "5.4.0.10")).toBeLessThan(0);
    expect(compareVersions("5.4.0", "5.4.0.0")).toBe(0);
    expect(compareVersions("5.4.x", "5.4.0")).toBeUndefined();
    expect(compareVersions("5.4.0", "5..4")).toBeUndefined();
  });

  it("reads the update file of a Client that updates from Apty, with no credentials", async () => {
    stubChrome({
      version: "5.4.0.6",
      updateUrl: UPDATE_URL,
      installType: "admin",
    });
    const fetchImpl = respond(200, xml(ID, "5.4.0.7"));
    expect(await clientUpdateOf(ID, fetchImpl)).toEqual({
      installed: "5.4.0.6",
      installType: "admin",
      state: "read",
      published: "5.4.0.7",
      tenant: "tenant-t1",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      UPDATE_URL,
      expect.objectContaining({ method: "GET", credentials: "omit" }),
    );
  });

  it("never fetches an update URL off Apty's https hosts", async () => {
    for (const updateUrl of [
      "https://clients2.google.com/service/update2/crx",
      "http://content.apty.ai/tenant-t1/update.xml",
      "https://intranet.example/update.xml",
    ]) {
      stubChrome({ version: "5.4.0.6", updateUrl });
      const fetchImpl = respond(200, xml(ID, "5.4.0.7"));
      expect((await clientUpdateOf(ID, fetchImpl))?.state).toBe("not-apty");
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it("R2 nit ADM5-02: caps the update file at 64 KB of bytes, and stops reading past it", async () => {
    stubChrome({ version: "5.4.0.6", updateUrl: UPDATE_URL });
    // 40,000 characters, 80,000 bytes: under the cap by characters, over it by bytes.
    expect(
      (await clientUpdateOf(ID, respond(200, "é".repeat(40_000))))?.state,
    ).toBe("unread");
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(16 * 1024));
      },
    });
    const fetchImpl = vi.fn(async () => new Response(endless));
    expect((await clientUpdateOf(ID, fetchImpl))?.state).toBe("unread");
    expect(pulled).toBeLessThan(10);
  });

  it("says when there is no update URL, the file is unreadable or does not list the Client, and reads nothing without management", async () => {
    stubChrome({ version: "5.4.0.6" });
    expect((await clientUpdateOf(ID, respond(200, "")))?.state).toBe(
      "no-update-url",
    );
    stubChrome({ version: "5.4.0.6", updateUrl: UPDATE_URL });
    expect((await clientUpdateOf(ID, respond(404, "")))?.state).toBe("unread");
    expect(
      (await clientUpdateOf(ID, respond(200, xml("b".repeat(32), "5.4.0.7"))))
        ?.state,
    ).toBe("not-listed");
    stubChrome({ version: "5.4.0.6", updateUrl: UPDATE_URL }, false);
    expect(await clientUpdateOf(ID, respond(200, ""))).toBeUndefined();
  });
});
