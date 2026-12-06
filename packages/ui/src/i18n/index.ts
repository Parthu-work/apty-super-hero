import { STORAGE_KEYS } from "@apty/agent-core";
import type { Language, TranslationKey, TranslationResources } from "./types";

// Owner C13 (U-5): a language is a file in ./locales; adding one is all it
// takes. locales.test.ts holds every file to en.json's keys.
const files = import.meta.glob<TranslationResources>("./locales/*.json", {
  eager: true,
  import: "default",
});

const translations: Record<Language, TranslationResources> =
  Object.fromEntries(
    Object.entries(files).map(([path, resources]) => [
      path.replace(/^.*\/([\w-]+)\.json$/, "$1"),
      resources,
    ]),
  );

export const LANGUAGES: readonly Language[] = Object.keys(translations).sort();
export const DEFAULT_LANGUAGE: Language = "en";
export const LANGUAGE_STORAGE_KEY = STORAGE_KEYS.LANGUAGE;

export function isValidLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(translations, value);
}

/** The language's name in itself, so a new locale file needs no name key. */
export function languageName(language: Language): string {
  return (
    new Intl.DisplayNames([language], { type: "language" }).of(language) ??
    language
  );
}

const getTranslation = (
  language: Language,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string => {
  try {
    const resource = translations[language];
    if (!resource) {
      console.warn(`Translation resource not found for language: ${language}`);
      return key;
    }

    const keys = key.split(".");
    let value: unknown = resource;

    for (const k of keys) {
      if (value && typeof value === "object" && k in value) {
        value = (value as Record<string, unknown>)[k];
      } else {
        console.warn(
          `Translation key not found: ${key} for language: ${language}`,
        );
        return key;
      }
    }

    if (typeof value !== "string") {
      console.warn(`Translation value is not a string for key: ${key}`);
      return key;
    }

    if (params) {
      return value.replace(/\{\{(\w+)\}\}/g, (match, paramKey) => {
        const paramValue = params[paramKey as string];
        return paramValue !== undefined ? String(paramValue) : match;
      });
    }

    return value;
  } catch (error) {
    console.error(`Error getting translation for key ${key}:`, error);
    return key;
  }
};

export const createTranslationFunction = (language: Language) => {
  return (
    key: TranslationKey,
    params?: Record<string, string | number>,
  ): string => {
    return getTranslation(language, key, params);
  };
};
