/**
 * The Apty Clients the Agent knows of before it reads the page (A-13, A-23):
 * the configured Client ID, and, once the SE has granted the optional
 * `management` permission, every enabled extension whose host permissions
 * are a Client's (4.x `https://*.apty.io/*`, manifests/manifest.json:11;
 * 5.x `https://*.apty.ai/*`, wxt.config.ts:86) or whose name is one
 * ("Apty Client"; a tenant can rename its build, and a self-hosted 5.x
 * build has the customer's hosts instead, asset-downloads.service.ts:293-311).
 */
import { getAptyIntegrationConfig } from "../config.js";
import type { ClientCandidate } from "./page-readers.js";

const HOST_VERSION: ReadonlyArray<[string, "4.x" | "5.x"]> = [
  ["https://*.apty.io/*", "4.x"],
  ["https://*.apty.ai/*", "5.x"],
];

async function managedClients(): Promise<ClientCandidate[]> {
  try {
    if (!(await chrome.permissions.contains({ permissions: ["management"] }))) {
      return [];
    }
    const all = await chrome.management.getAll();
    return all.flatMap((ext): ClientCandidate[] => {
      if (ext.type !== "extension" || !ext.enabled) return [];
      if (ext.id === chrome.runtime.id || /studio/i.test(ext.name)) return [];
      const version = HOST_VERSION.find(([host]) =>
        ext.hostPermissions?.includes(host),
      )?.[1];
      if (version) return [{ id: ext.id, version, from: "management" }];
      return /\bapty client\b/i.test(ext.name)
        ? [{ id: ext.id, from: "management" }]
        : [];
    });
  } catch {
    return [];
  }
}

/** The known Clients, the configured one first; each ID once. */
export async function clientCandidates(): Promise<ClientCandidate[]> {
  const [config, managed] = await Promise.all([
    getAptyIntegrationConfig().catch(() => ({ clientExtensionId: undefined })),
    managedClients(),
  ]);
  const configured = config.clientExtensionId;
  const fromManagement = managed.find((c) => c.id === configured);
  return [
    ...(configured
      ? [
          {
            id: configured,
            ...(fromManagement?.version
              ? { version: fromManagement.version }
              : {}),
            from: "configured" as const,
          },
        ]
      : []),
    ...managed.filter((c) => c.id !== configured),
  ];
}
