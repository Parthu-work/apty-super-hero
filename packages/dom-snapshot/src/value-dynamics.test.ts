import { describe, expect, it } from "vitest";
import {
  aptyIsValueDynamic,
  DYNAMIC_SHAPES,
  matchDynamicShape,
  type PredictedDynamicKind,
  predictedDynamicKind,
  shapeOf,
} from "./value-dynamics.js";

describe("predictedDynamicKind", () => {
  it.each<[string, string, PredictedDynamicKind | null]>([
    ["id", "j_idt42", "framework-counter"],
    ["id", "form:j_idt7:name", "framework-counter"],
    ["id", "mat-input-0", "framework-counter"],
    ["id", "mat-mdc-checkbox-1-input", "framework-counter"],
    ["id", "ui-id-7", "framework-counter"],
    ["id", "gwt-uid-12", "framework-counter"],
    ["id", "x-auto-45", "framework-counter"],
    ["id", "radix-:r5:", "framework-counter"],
    ["aria-controls", "radix-:R2a6:-content-0", "framework-counter"],
    ["id", ":R2a6:", "framework-counter"],
    ["id", ":r1:", "framework-counter"],
    ["id", "«r0»", "framework-counter"],
    ["id", "headlessui-menu-button-:r3:", "framework-counter"],
    ["id", "headlessui-listbox-option-12", "framework-counter"],
    ["id", "ember123", "framework-counter"],
    ["id", "ext-gen1234", "framework-counter"],
    ["id", "react-aria6837631407-:r0:", "framework-counter"],
    ["class", "css-1x2y3z", "build-hash"],
    ["class", "btn css-1x2y3z-Button", "build-hash"],
    ["class", "sc-bdVaJa", "build-hash"],
    ["class", "jss12", "build-hash"],
    ["class", "makeStyles-root-12", "build-hash"],
    ["class", "svelte-1abc2de", "build-hash"],
    ["class", "astro-J7PV25F6", "build-hash"],
    ["class", "fe-c-1mkvw8y", "build-hash"],
    ["class", "ng-tns-c349936244-0", "build-hash"],
    ["data-v-1a2b3c4d", "", "build-hash"],
    ["_ngcontent-ng-c1137", "", "build-hash"],
    ["_nghost-ng-c3756276490", "", "build-hash"],
    ["nonce", "r4and0m", "session"],
    ["href", "/cart;jsessionid=ABC123", "session"],
    ["src", "/app/main.js?v=1.2.3", "version"],
    ["data-build", "v2.14.0", "version"],
    ["data-id", "123456", "record"],
    ["data-guid", "3f2504e0-4f89-11d3-9a0c-0305e82c3301", "record"],
    ["data-at", "2024-01-02T03:04", "record"],
    ["data-key", "a1b2c3d4e5f6a7b8c9", "record"],
    ["href", "http://localhost:44300/home", null],
    ["class", "btn-primary", null],
    ["class", "save-btn", null],
    ["id", "order-2024", null],
    ["class", "col-md-6", null],
    ["class", "MuiButton-root", null],
    ["class", "ember-view", null],
    ["class", "mat-raised-button", null],
    ["class", "sc-header", null],
    ["class", "svelte-select", null],
    ["class", "css-grid", null],
    ["class", "react-select__control", null],
    ["data-value", "", null],
  ])("%s=%j → %s", (name, value, kind) => {
    expect(predictedDynamicKind(name, value)).toBe(kind);
  });

  it("tags every counter shape as stable within a build and every build hash as changing per deploy", () => {
    for (const shape of DYNAMIC_SHAPES) {
      expect(shape.tag).toBe(
        shape.kind === "framework-counter" ? "counter" : "build-hash",
      );
    }
  });

  it("names the matching table entry, so its source and evidence can be shown", () => {
    expect(matchDynamicShape("_ngcontent-ng-c1137", "")).toMatchObject({
      id: "angular-emulated-encapsulation",
      evidence: "measured",
    });
    expect(matchDynamicShape("id", "btn-primary")).toBeNull();
  });
});

describe("shapeOf", () => {
  it.each([
    ["order-2024", "order-#"],
    ["j_idt42", "j_idt#"],
    ["data-v-1a2b3c4d", "data-v-{hex}"],
    ["row-3f2504e0-4f89-11d3-9a0c-0305e82c3301", "row-{uuid}"],
    ["css-1x2y3z", "css-#x#y#z"],
    ["deadbeef", "deadbeef"],
    ["btn-primary", "btn-primary"],
  ])("%j → %j", (value, shape) => {
    expect(shapeOf(value)).toBe(shape);
  });

  it("gives values that differ only in generated parts one shape", () => {
    expect(shapeOf("mat-input-0")).toBe(shapeOf("mat-input-17"));
  });
});

describe("aptyIsValueDynamic (apty-dap strategies.ts:123-139)", () => {
  it.each([
    ["", false, "strategies.ts:124 empty is not dynamic"],
    ["7", true, "strategies.ts:128 a bare digit string"],
    ["a123", true, "strategies.ts:128 a run of three digits"],
    ["1a2", true, "strategies.ts:138 two digits in three characters"],
    ["ab12", false, "strategies.ts:138 exactly half is not more than half"],
    ["id-12", false, "strategies.ts:138 two digits in five characters"],
    ["mat-input-0", false, "strategies.ts:138 a counter with few digits"],
  ])("%j → %s (%s)", (value, dynamic) => {
    expect(aptyIsValueDynamic(value)).toBe(dynamic);
  });
});
