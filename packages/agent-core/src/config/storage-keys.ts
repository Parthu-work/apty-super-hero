const PREFIX = "apty_";

export const STORAGE_KEYS = {
  THEME: `${PREFIX}theme`,
  LANGUAGE: `${PREFIX}language`,
  SETTINGS: `${PREFIX}settings`,
  HOST_ACCESS_CONFIG: `${PREFIX}host_access_config`,
  AUTOMATION_MODE: `${PREFIX}automation_mode`,
  /** Origins the user has explicitly approved a risky tool call on — see tools/approval.ts. */
  RISKY_ORIGIN_GRANTS: `${PREFIX}risky_origin_grants`,
  /** K27, F4: show tab hosts as customer-a, customer-b in the panel and in lists. */
  SITE_ALIASES: `${PREFIX}site_aliases`,
  /** How often each rule's verdict was marked right or wrong: counters only. */
  VERDICT_COUNTS: `${PREFIX}verdict_counts`,
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/**
 * Automation mode type - controls visual effects and window focus behavior
 * - 'focus': Visual effects enabled, window focus allowed (immersive)
 * - 'background': Silent operation, no window focus changes
 */
export type AutomationMode = "focus" | "background";

/**
 * Validate and normalize automation mode value from storage
 * Returns a valid mode or the default ('focus') if invalid
 */
export function validateAutomationMode(value: unknown): AutomationMode {
  const VALID_MODES: AutomationMode[] = ["focus", "background"];
  if (
    typeof value === "string" &&
    VALID_MODES.includes(value as AutomationMode)
  ) {
    return value as AutomationMode;
  }
  // Default to focus mode
  return "focus";
}
