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

// Looks up the key "context|text". Without it the text stays English: the plain key may carry
// another meaning ("Done" is a download status elsewhere), so there is no fallback to it.
export function translateIn(context: string, text: string, language: Language): string {
  return DICTIONARIES[language][`${context}|${text}`] ?? text;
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

// Translates text that means something specific in the given context.
export function tc(context: string, text: string): string {
  return translateIn(context, text, activeLanguage);
}

// Same as t, for props typed as ReactNode: only text is translated, elements pass through.
export function tNode(node: ReactNode): ReactNode {
  return typeof node === "string" ? t(node) : node;
}

// Translates a template, then substitutes {clave} placeholders with the given values.
// A placeholder with no value stays verbatim. Pure: the language is an argument.
export function interpolate(
  template: string,
  values: Readonly<Record<string, string | number>>,
  language: Language,
): string {
  const translated = translateText(template, language);
  return translated.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

// interpolate for the module's active language.
export function tf(template: string, values: Readonly<Record<string, string | number>>): string {
  return interpolate(template, values, activeLanguage);
}

export function applyDocumentLanguage(): void {
  document.documentElement.lang = activeLanguage;
}
