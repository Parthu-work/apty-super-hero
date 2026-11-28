/**
 * Whether the Agent may contact the Apty Client (SE flow WP3, D-CLIENT):
 * the organization policy's `aptyClientRecord`. Off unless the policy says
 * `optional`, so no code path detects, pings or messages the Client by
 * default. Apty Studio is not the Client and is not gated here.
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
