/**
 * Owner U-3 (C11-3): what the local KB packs left in this browser goes at
 * start-up: their two IndexedDB databases (packs, sync records, the KB send
 * record), the pack-sync alarm and the packs-changed signal.
 */
import { deleteRemovedDatabases } from "@apty/browser-runtime/storage/removed-databases";

/** @internal exported for tests */
export const REMOVED_ALARM = "kb-pack-sync";
/** @internal exported for tests */
export const REMOVED_STORAGE_KEYS = ["apty_kb_packs_changed"] as const;

export async function removeKbPackLeftovers(
  chromeApi: Pick<typeof chrome, "alarms" | "storage"> = chrome,
  deleteDatabases: () => Promise<void> = deleteRemovedDatabases,
): Promise<void> {
  await Promise.allSettled([
    deleteDatabases(),
    chromeApi.alarms.clear(REMOVED_ALARM),
    chromeApi.storage.local.remove([...REMOVED_STORAGE_KEYS]),
  ]);
}
