// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cspMetaPoliciesInPage } from "./page-csp";

describe("cspMetaPoliciesInPage", () => {
  afterEach(() => {
    document.head.innerHTML = "";
  });

  it("reads each <meta> policy as its own, in any header case, skipping empty ones", () => {
    document.head.innerHTML = `
      <meta http-equiv="Content-Security-Policy" content="connect-src 'self'">
      <meta http-equiv="content-security-policy" content="style-src 'self'">
      <meta http-equiv="Content-Security-Policy" content="  ">
      <meta name="Content-Security-Policy" content="script-src 'none'">`;
    expect(cspMetaPoliciesInPage()).toEqual([
      "connect-src 'self'",
      "style-src 'self'",
    ]);
  });
});
