import { getLanguage, translateText, type Language } from "./index.ts";

// The backend answers in English. This is the closed list of its messages the
// interface shows as-is; anything else passes through untouched. Each value is
// the dictionary key in ./es.ts, so the Spanish text lives in one place only.
// Keep it an object literal: scripts/i18n-coverage.mts reads these keys.
const SERVER_MESSAGES: Readonly<Record<string, string>> = {
  "Playlist not found": "Playlist not found",
  "Track not found": "Track not found",
  "Album not found": "Album not found",
  "Artist not found": "Artist not found",
  Forbidden: "Forbidden",
  Unauthorized: "Unauthorized",
  "Not found": "Not found",
  "Authentication required": "Authentication required",
  "Internal server error": "Internal server error",
  "Current password is incorrect": "Current password is incorrect",
  "Couldn't reach Plex": "Couldn't reach Plex",
  "Couldn't reach aurral.org. Try again.": "Couldn't reach aurral.org. Try again.",
  "Couldn't reach the server": "Couldn't reach the server",
  "Sign in with aurral.org is turned off on this server.":
    "Sign in with aurral.org is turned off on this server.",
  "Track file missing": "Track file missing",
  "Album metadata is unavailable; try again": "Album metadata is unavailable; try again",
};

// Translates a backend message the interface is about to display. Never use it
// where the text drives logic: unknown text is returned unchanged, and known
// text comes back in the current language.
export function translateServerMessage(text: string, language: Language = getLanguage()): string {
  const dictionaryKey = SERVER_MESSAGES[text];
  return dictionaryKey === undefined ? text : translateText(dictionaryKey, language);
}
