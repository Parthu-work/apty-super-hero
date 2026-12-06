/** IndexedDB databases the Agent opens. ZenFS names its one object store after its database. */
export const CONVERSATIONS_DB = "apty-conversations-db";
export const SCREENSHOTS_DB = "apty-screenshots-db";
export const SKILLS_FS_DB = "apty-skills-fs";
export const SKILLS_DB = "apty-skills-db";
/** Cases and their outcomes (KB-RAG K25, L1, L3): on the device only, ids and the SE's own redacted words. */
export const CASES_DB = "apty-cases-db";
/** The held DOM Config capture (KB-RAG K26, D-DOM1): redacted as in memory, kept for the policy's domConfigRetentionDays. */
export const DOM_CONFIG_DB = "apty-dom-config-db";
