import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { codeRunningToolsIn, storeManifest } from "./build-store-package.mjs";

function build(files) {
  const dir = mkdtempSync(join(tmpdir(), "store-build-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

describe("build-store-package", () => {
  it("finds a code-running tool by its definition in a minified script, not by a mention of its name", () => {
    const regular = build({
      "assets/a.js": 'Re({name:"run_console_command",description:"x"});',
      "assets/b.js": "const t={name: 'execute_skill_script'};",
    });
    const store = build({
      "assets/a.js":
        'const offered=new Set(["run_console_command"]);t.name==="execute_skill_script";',
      "assets/note.txt": 'name:"run_console_command"',
    });
    try {
      assert.deepEqual(codeRunningToolsIn(regular), [
        "run_console_command",
        "execute_skill_script",
      ]);
      assert.deepEqual(codeRunningToolsIn(store), []);
    } finally {
      rmSync(regular, { recursive: true, force: true });
      rmSync(store, { recursive: true, force: true });
    }
  });

  it("drops only the manifest key", () => {
    assert.deepEqual(
      storeManifest({ name: "Apty Agent", version: "1.0.0", key: "MIIB" }),
      {
        name: "Apty Agent",
        version: "1.0.0",
      },
    );
  });
});
