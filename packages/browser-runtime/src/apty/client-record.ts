/**
 * Whether the Agent may contact the Apty Client (SE flow WP3, D-CLIENT):
 * the organization policy's `aptyClientRecord`. Off unless the policy says
 * `optional`, so no code path pings or messages the Client by default.
 * Reading the page's own script tags, or the installed Client's version
 * from Chrome's extension list once the SE allows it (WP17 C-1), does not
 * contact the Client and is not gated. Apty Studio is not the Client and is
 * not gated here.
 */
import { policyOf } from "@apty/agent-core";
import { loadOrgPolicy } from "../runtime/org-policy.js";

export type ClientRecordSetting = "off" | "optional";

export async function policyClientRecord(): Promise<ClientRecordSetting> {
  const policy = policyOf(await loadOrgPolicy());
  return policy?.aptyClientRecord ?? "off";
}

export const CLIENT_RECORD_OFF_MESSAGE =
  'Reading the Apty Client is off: the organization policy\'s aptyClientRecord is not "optional".';
