/**
 * Background Service Worker
 * Handles extension lifecycle events and keyboard commands
 */

import { createLogger } from "@apty/agent-core";
import { startPageCspWatch } from "@apty/browser-runtime/apty/probes/page-csp";
import { watchPageHookSettings } from "@apty/browser-runtime/runtime/page-hooks-registration";
import { getRedactionMode } from "@apty/browser-runtime/runtime/redaction-mode";
import { initLogging } from "../../lib/logging";
import { installOrgPolicySource } from "../../services/org-policy";
import { registerCommandHandlers } from "./commands";
import "./dapty-capture-registration";
import { registerGlobalDownloadHelper } from "./downloads";
import { registerGlobalErrorHandlers } from "./global-errors";
import { registerInstallHandler, seedAptyIntegrationConfig } from "./lifecycle";
import { registerMcpBridge } from "./mcp-bridge";
import { registerMessageRouter } from "./message-router";
import { removeKbPackLeftovers } from "./removed-kb-packs";
import { registerSidepanelActionClick } from "./sidepanel";
import { lockdownStorageAccess } from "./storage-lockdown";

const log = createLogger("Background");

registerGlobalErrorHandlers();
installOrgPolicySource();
initLogging();
lockdownStorageAccess();
// Read the redaction mode now, so the first MCP tool result is redacted in it.
void getRedactionMode();
// Register the MAIN-world console bridge per Settings → Troubleshooting, on
// every service-worker start (install, update, browser start) and change.
watchPageHookSettings();
seedAptyIntegrationConfig();
registerSidepanelActionClick();
// The page CSP from the document's response header, per tab, in memory (AUDIT-CORRECTIONS B3).
startPageCspWatch();
registerCommandHandlers();
registerInstallHandler();
registerMessageRouter();
registerGlobalDownloadHelper();
registerMcpBridge();
void removeKbPackLeftovers();

log.debug("Apty Agent background service worker started");
