/**
 * Debugger Manager
 *
 * Manages Chrome DevTools debugger connections with auto-detach and locking
 */

import { createLogger } from "@apty/agent-core";
import { rejectPendingCommands } from "./cdp-commander";

const log = createLogger("DebuggerManager");

const AUTO_DETACH_TIMEOUT = 30 * 1000;

export class DebuggerManager {
  private debuggerAttachedTabs = new Set<number>();
  private debuggerLock = new Map<number, Promise<boolean>>();
  private autoDetachTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private initialized = false;

  constructor() {
    this.initialize();
  }

  private getChrome(): typeof chrome | undefined {
    return (globalThis as any).chrome as typeof chrome | undefined;
  }

  private initialize(): void {
    if (this.initialized) return;
    const chromeApi = this.getChrome();
    if (!chromeApi) {
      return;
    }
    this.initialized = true;

    if (chromeApi.debugger?.onDetach) {
      chromeApi.debugger.onDetach.addListener((source, reason) => {
        const tabId = source.tabId;
        if (tabId !== undefined) {
          this.debuggerAttachedTabs.delete(tabId);
          this.cancelAutoDetach(tabId);
          rejectPendingCommands(tabId, `Debugger detached: ${reason}`);
        }
      });
    }

    if (chromeApi.tabs?.onRemoved) {
      chromeApi.tabs.onRemoved.addListener((tabId) => {
        this.debuggerAttachedTabs.delete(tabId);
        this.cancelAutoDetach(tabId);
        rejectPendingCommands(tabId, "Tab closed");
      });
    }

    // Chrome keeps a session after the page that attached it closes (the side panel); its timers go with the page.
    const page = globalThis as {
      addEventListener?: (type: string, listener: () => void) => void;
    };
    page.addEventListener?.("pagehide", () => {
      for (const tabId of [...this.debuggerAttachedTabs]) {
        void this.safeDetachDebugger(tabId, true);
      }
    });
  }

  /** Attaches; a session this extension left behind (a closed panel's) is detached first. Another debugger's never is. */
  private attach(chromeApi: typeof chrome, tabId: number): Promise<boolean> {
    const once = () =>
      new Promise<string | undefined>((resolve) => {
        chromeApi.debugger.attach({ tabId }, "1.3", () => {
          resolve(chromeApi.runtime?.lastError?.message);
        });
      });
    return once().then(async (error) => {
      if (error && /already attached/i.test(error)) {
        const detached = await new Promise<boolean>((resolve) => {
          chromeApi.debugger.detach({ tabId }, () => {
            resolve(!chromeApi.runtime?.lastError);
          });
        });
        if (detached) error = await once();
      }
      if (error) {
        console.error("❌ [DEBUG] Failed to attach debugger:", error);
        return false;
      }
      this.debuggerAttachedTabs.add(tabId);
      log.debug("✅ Debugger attached successfully");
      return true;
    });
  }

  private scheduleAutoDetach(tabId: number): void {
    if (this.autoDetachTimers.has(tabId)) {
      clearTimeout(this.autoDetachTimers.get(tabId)!);
    }

    const timer = setTimeout(() => {
      this.safeDetachDebugger(tabId, true);
      this.autoDetachTimers.delete(tabId);
    }, AUTO_DETACH_TIMEOUT);

    this.autoDetachTimers.set(tabId, timer);
  }

  private cancelAutoDetach(tabId: number): void {
    if (this.autoDetachTimers.has(tabId)) {
      clearTimeout(this.autoDetachTimers.get(tabId)!);
      this.autoDetachTimers.delete(tabId);
    }
  }

  async safeAttachDebugger(tabId: number): Promise<boolean> {
    this.initialize();
    this.cancelAutoDetach(tabId);

    const chromeApi = this.getChrome();
    if (!chromeApi) {
      return false;
    }

    if (this.debuggerLock.has(tabId)) {
      const result = await this.debuggerLock.get(tabId)!;
      if (result) {
        this.scheduleAutoDetach(tabId);
      }
      return result;
    }

    const attachPromise = !chromeApi.debugger
      ? Promise.resolve(false)
      : this.debuggerAttachedTabs.has(tabId)
        ? Promise.resolve(true)
        : this.attach(chromeApi, tabId);

    this.debuggerLock.set(tabId, attachPromise);

    try {
      const result = await attachPromise;
      if (result) {
        this.scheduleAutoDetach(tabId);
      }
      return result;
    } finally {
      this.debuggerLock.delete(tabId);
    }
  }

  async safeDetachDebugger(
    tabId: number,
    immediately: boolean = false,
  ): Promise<void> {
    const chromeApi = this.getChrome();
    if (immediately) {
      this.cancelAutoDetach(tabId);
      rejectPendingCommands(tabId, "Debugger detaching");

      return new Promise((resolve) => {
        if (
          this.debuggerAttachedTabs.has(tabId) &&
          chromeApi?.debugger?.detach
        ) {
          chromeApi.debugger.detach({ tabId }, () => {
            this.debuggerAttachedTabs.delete(tabId);
            resolve();
          });
        } else {
          this.debuggerAttachedTabs.delete(tabId);
          resolve();
        }
      });
    } else {
      this.scheduleAutoDetach(tabId);
      return Promise.resolve();
    }
  }
}

export const debuggerManager = new DebuggerManager();
