/**
 * The least a language's strings must hold for the 5.x player to start: the
 * sections every 5.x release requires (apty-dap @7136bd44
 * libs/shared/contracts/src/dap/locale/locale.schema.ts:231-249).
 */
export const PLAYER_STRINGS = Object.fromEntries(
  [
    "widgetWheelOptions",
    "aiAssistant",
    "reminders",
    "configurations",
    "helpLibrary",
    "buttons",
    "validations",
    "workflows",
    "emptyWidget",
    "toolNames",
    "needHelp",
    "checklists",
  ].map((section) => [section, {}]),
);

/** A row of `application-locales.json` the player keeps (application-locale.schema.ts:16-30, the same commit). */
export const playerLanguage = (localeCode, more = {}) => ({
  id: "1a000000-0000-7000-8000-000000000001",
  localeCode,
  name: localeCode,
  enabled: true,
  isDefault: true,
  isRTL: false,
  resources: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdBy: "golden",
  updatedBy: "golden",
  ...more,
});
