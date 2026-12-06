/**
 * The organization policy in the extension (KB-RAG K22, S1): IT deploys it
 * to Chrome's managed storage (docs/security/ORG_POLICY.md), and
 * `@apty/browser-runtime/runtime/org-policy` reads and parses it.
 *
 * Playwright cannot set managed storage, so an E2E build (and only an E2E
 * build: `VITE_APTY_E2E_POLICY_SEAM`, set by tooling/e2e/policy-build.mjs)
 * reads the policy from a chrome.storage.local key the test writes. In a
 * production build the condition is the literal `"" === "1"` and the whole
 * branch, key included, is dropped; tooling/scripts/check-dist-policy.mjs
 * (run by `npm run build`) checks dist/.
 */
import type { AskDaptyPolicy } from "@apty/agent-core";
import { setOrgPolicySource } from "@apty/browser-runtime/runtime/org-policy";

/** Call once at the start of each extension page and the service worker. */
export function installOrgPolicySource(): void {
  if (import.meta.env.VITE_APTY_E2E_POLICY_SEAM === "1") {
    const key = "apty-e2e-org-policy";
    setOrgPolicySource({
      // Local pack servers in E2E (K26, D7); never in a production build.
      parseOptions: { allowLoopbackPackSources: true },
      async read() {
        const stored = await chrome.storage.local.get(key);
        return stored[key] ?? {};
      },
      // Owner U-2: a fake ai-service in place of the built-in KB.
      async askDaptyKb() {
        const fake = "apty-e2e-ask-dapty";
        const stored = await chrome.storage.local.get(fake);
        return stored[fake] as AskDaptyPolicy | undefined;
      },
      watch(onChange) {
        const listener = (changes: object, area: string) => {
          if (area === "local" && key in changes) onChange();
        };
        chrome.storage.onChanged.addListener(listener);
        return () => chrome.storage.onChanged.removeListener(listener);
      },
    });
  }
}
