import type { ReactNode } from "react";
import { SPANISH_STRINGS } from "./es.ts";

export type Language = "en" | "es";

export const LANGUAGE_STORAGE_KEY = "aurralLanguage";

const DICTIONARIES: Readonly<Record<Language, Readonly<Record<string, string>>>> = {
  en: {},
  es: SPANISH_STRINGS,
};

export function translateText(text: string, language: Language): string {
  return DICTIONARIES[language][text] ?? text;
}

export function readStoredLanguage(): Language {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === "es" ? "es" : "en";
  } catch {
    // Storage can be blocked (private mode, disabled site data). English is the safe default.
    return "en";
  }
}

export function writeStoredLanguage(language: Language): void {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
}

const activeLanguage: Language = readStoredLanguage();

export function getLanguage(): Language {
  return activeLanguage;
}

// Translates an English interface string into the active language.
export function t(text: string): string {
  return translateText(text, activeLanguage);
}

// Same as t, for props typed as ReactNode: only text is translated, elements pass through.
export function tNode(node: ReactNode): ReactNode {
  return typeof node === "string" ? t(node) : node;
}

export function applyDocumentLanguage(): void {
  document.documentElement.lang = activeLanguage;
}
