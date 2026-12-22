/**
 * ADM5-02: whether the installed 5.x Apty Client is the tenant's latest
 * published build (`probes/client-update.ts`). A build carries the
 * environment URLs and settings of the moment it was built; Admin marks the
 * package "needs rebuilding" after a change (`tenant-extension-dirty.subscriber.ts`),
 * which no published file shows.
 */
import {
  type CheckGroup,
  groupsForVersion,
  type SymptomId,
} from "@apty/agent-core";
import { compareVersions } from "../probes/client-update.js";
import type { Finding } from "./check-group.js";
import type { ClientEvidence, RuleId } from "./types.js";

const REBUILD_HINT =
  "Admin → Installations shows \u201cPackage needs rebuilding\u201d when an environment URL or setting changed since the last build; \u201cRebuild and publish\u201d makes a new one.";

export function clientBuildFinding5x(
  evidence: ClientEvidence,
  symptoms: readonly SymptomId[],
): Finding | undefined {
  const update = evidence.clientUpdate;
  if (!update) return undefined;
  const base = {
    ruleId: "LD5-ADM5-02" as RuleId,
    condition: "ADM5-02",
    group: (groupsForVersion(symptoms, "5.x").includes("Load")
      ? "Load"
      : "Element") as CheckGroup,
    subject: "client-build",
    evidence: [
      `Installed Apty Client: ${update.installed}${update.installType ? ` (${update.installType})` : ""}`,
      ...(update.published ? [`Its update file: ${update.published}`] : []),
    ],
  };
  if (
    update.tenant &&
    evidence.tenantId &&
    update.tenant !== evidence.tenantId
  ) {
    return {
      ...base,
      label:
        "Whether the installed Apty Client is this tenant's latest build is not known",
      status: "unknown",
      reason: `The Client's update file is under ${update.tenant}, but this page's content files come from ${evidence.tenantId}, so the installed Client may be another tenant's.`,
    };
  }
  if (update.state === "read" && update.published) {
    const order = compareVersions(update.installed, update.published);
    if (order === undefined) {
      return {
        ...base,
        label:
          "Whether the installed Apty Client is the latest build is not known",
        status: "unknown",
        reason:
          "The installed version or the update file's version is not a dotted number, so the two cannot be compared.",
      };
    }
    if (order < 0) {
      return {
        ...base,
        label: `The installed Apty Client (${update.installed}) is older than the tenant's latest published build (${update.published})`,
        status: "unknown",
        candidate: true,
        reason:
          "Admin's publish writes the newest build's version to the Client's update file, and Chrome installs it on its own schedule, usually within hours. Until then the Client keeps the environment URLs and settings it was built with, so a site added or changed since may get no player.",
        fix: "In chrome://extensions, turn on Developer mode and click Update, then reload the page. A Client installed by policy updates when Chrome next checks; if it stays behind, ask IT whether the update URL is reachable.",
      };
    }
    return {
      ...base,
      label:
        order === 0
          ? `The installed Apty Client is the tenant's latest published build (${update.installed})`
          : `The installed Apty Client (${update.installed}) is newer than its update file (${update.published})`,
      status: "info",
      reason: `Whether Admin changed an environment URL or setting since that build is not in the published files. ${REBUILD_HINT}`,
    };
  }
  if (update.state === "unread" || update.state === "not-listed") {
    return {
      ...base,
      label:
        "Whether the installed Apty Client is the latest build is not known",
      status: "unknown",
      reason:
        update.state === "unread"
          ? "The Client's update file on Apty's content host could not be read."
          : "The Client's update file does not list this Client, so it may be another tenant's or an older install.",
    };
  }
  return {
    ...base,
    label:
      update.state === "no-update-url"
        ? "The installed Apty Client has no update URL"
        : "The installed Apty Client's update file is not on Apty's hosts",
    status: "info",
    reason: `${update.state === "no-update-url" ? "It has no update URL (a package loaded by hand), so whether it is the latest build is not known." : "Its update URL is not on Apty's hosts, and the Agent does not read update files outside them, so whether it is the latest build is not known."} ${REBUILD_HINT}`,
  };
}
