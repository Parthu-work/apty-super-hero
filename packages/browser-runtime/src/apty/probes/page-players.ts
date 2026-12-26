/** The players the page read found, one per Client or Injected config. */
import type { AptyVersion } from "@apty/agent-core";
import type { AptyPageConfig, AptyPageProbe } from "./tab-page.js";

/** One player the page read found. */
export interface PlayerOnPage {
  version: AptyVersion;
  mode: "extension" | "injected";
  tenantId: string;
  inFrame?: true;
}

/** The players that run on the page; an installed Client that does not is not one. */
export function playersOf(probe: AptyPageProbe | undefined): PlayerOnPage[] {
  if (!probe?.ok) return [];
  const all: AptyPageConfig[] = probe.config.players ?? [probe.config];
  return all
    .filter((p) => !p.notOnPage)
    .map((p) => ({
      version: p.version ?? "5.x",
      mode: p.mode,
      tenantId: p.tenantId,
      ...(p.inFrame ? { inFrame: true as const } : {}),
    }));
}

/** The page's player of one version, which is not the first when both run. */
export const playerConfigOf = (
  probe: AptyPageProbe | undefined,
  version: AptyVersion,
): AptyPageConfig | undefined =>
  probe?.ok
    ? (probe.config.players ?? [probe.config]).find(
        (p) => (p.version ?? "5.x") === version,
      )
    : undefined;
