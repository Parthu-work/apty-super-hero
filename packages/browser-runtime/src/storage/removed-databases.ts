/**
 * Databases an earlier version of the Agent kept and this one does not: the
 * local KB packs and the record of KB text sent to a model (owner U-3).
 * Deleted at start-up so no pack text stays on the device.
 */
export const REMOVED_DATABASES = ["apty-kb-db", "apty-kb-egress-db"] as const;

/** Deletes each removed database; one that is absent or blocked is left for the next start. */
export async function deleteRemovedDatabases(
  factory: IDBFactory = indexedDB,
): Promise<void> {
  await Promise.all(
    REMOVED_DATABASES.map(
      (name) =>
        new Promise<void>((resolve) => {
          const request = factory.deleteDatabase(name);
          request.onsuccess = () => resolve();
          request.onerror = () => resolve();
          request.onblocked = () => resolve();
        }),
    ),
  );
}
