import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { presetsFromSql, renderModule } from "./apty-application-presets.mjs";

describe("presetsFromSql", () => {
  it("reads each seeded row, unescaping doubled quotes, and skips commented-out rows", () => {
    const sql = `
-- ('Old', 'OLD', '{"domDebounceTime": 1}'),
INSERT INTO application_type (name, code, dom_config) VALUES
  ('Generic', 'GENERIC', '{"domDebounceTime": 500}'),
  ('O''Brien CRM', 'OBRIEN', '{"ignoreSelectorIdFunction": "return id === ''x''"}');
`;
    assert.deepEqual(presetsFromSql(sql), [
      { code: "GENERIC", name: "Generic", domConfig: { domDebounceTime: 500 } },
      {
        code: "OBRIEN",
        name: "O'Brien CRM",
        domConfig: { ignoreSelectorIdFunction: "return id === 'x'" },
      },
    ]);
  });

  it("finds no preset in a row without a DOM config", () => {
    assert.deepEqual(
      presetsFromSql("VALUES ('Dynamics', 'DYNAMICS365', NULL);"),
      [],
    );
  });
});

describe("renderModule", () => {
  it("names the apty-dap commit and keeps the presets as data", () => {
    const presets = [{ code: "GENERIC", name: "Generic", domConfig: {} }];
    const text = renderModule(presets, "abc123");
    assert.match(text, /APTY_DAP_PRESETS_COMMIT = "abc123"/);
    assert.match(text, /from apty-dap\n \* abc123/);
    assert.ok(text.includes(JSON.stringify(presets, null, 2)));
  });
});
