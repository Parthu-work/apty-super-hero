/** Loads a workspace package's build output for a tooling script. */

/** A workspace package's built module; a clear message when it is not built yet. */
export async function loadBuilt(url, packageName) {
  try {
    return await import(url.href);
  } catch (error) {
    if (error?.code !== "ERR_MODULE_NOT_FOUND") throw error;
    throw new Error(
      `Build ${packageName} first (npm run build): ${error.code}`,
    );
  }
}

export const loadAgentCore = () =>
  loadBuilt(
    new URL("../../packages/agent-core/dist/src/index.js", import.meta.url),
    "@apty/agent-core",
  );
