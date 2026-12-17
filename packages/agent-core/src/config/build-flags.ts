declare const __APTY_STORE_BUILD__: boolean | undefined;

/**
 * The Chrome Web Store build (`APTY_STORE_BUILD=1`, from
 * tooling/scripts/build-store-package.mjs). It runs no code from outside the
 * package: no model-written page JavaScript and no skill scripts, as the
 * store's remote-code policy requires. A literal in a build, so the bundler
 * drops what it turns off.
 */
export const STORE_BUILD: boolean =
  typeof __APTY_STORE_BUILD__ === "boolean" && __APTY_STORE_BUILD__;
