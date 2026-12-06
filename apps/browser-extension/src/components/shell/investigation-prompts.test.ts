import { routeSymptom } from "@apty/browser-runtime/apty/diagnosis/router";
import { createTranslationFunction } from "@apty/ui/i18n/index";
import { describe, expect, it } from "vitest";

describe("INVESTIGATION_PROMPTS", () => {
  it("routes the widget preset's text to its check, so no model answers it (6)", () => {
    const en = createTranslationFunction("en");
    expect(routeSymptom(en("investigation.welcome.widgetPrompt"))).toEqual({
      packId: "widget-not-visible",
    });
  });
});
