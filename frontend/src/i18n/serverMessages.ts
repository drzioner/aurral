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
  "Couldn't reach aurral.org.": "Couldn't reach aurral.org.",
  "Start your 14-day trial or subscribe to Aurral Connect first.":
    "Start your 14-day trial or subscribe to Aurral Connect first.",
  "Your Aurral Connect plan has reached its server limit.":
    "Your Aurral Connect plan has reached its server limit.",
  "This server is already connected to another aurral.org account.":
    "This server is already connected to another aurral.org account.",
  "That address is taken. Pick another.": "That address is taken. Pick another.",
  "That address isn't available. Pick another.": "That address isn't available. Pick another.",
  "Use 3 to 32 lowercase letters, numbers, or hyphens.":
    "Use 3 to 32 lowercase letters, numbers, or hyphens.",
  "Link your aurral.org account first.": "Link your aurral.org account first.",
  "Link an aurral.org account first.": "Link an aurral.org account first.",
  "Aurral Connect is off.": "Aurral Connect is off.",
  "aurral.org accounts are turned off.": "aurral.org accounts are turned off.",
  "Unexpected response from aurral.org.": "Unexpected response from aurral.org.",
  "Turn off Aurral Connect before removing this server.":
    "Turn off Aurral Connect before removing this server.",
  "Couldn't turn off Aurral Connect on aurral.org. Check your connection and try again.":
    "Couldn't turn off Aurral Connect on aurral.org. Check your connection and try again.",
  "An active Aurral Connect subscription is required.":
    "An active Aurral Connect subscription is required.",
  "Lost the connection to aurral.org.": "Lost the connection to aurral.org.",
  "Couldn't update Aurral Connect.": "Couldn't update Aurral Connect.",
  "Set a local password in Profile before unlinking your Aurral account.":
    "Set a local password in Profile before unlinking your Aurral account.",
  "Set a local password in Profile before turning off Aurral sign-in.":
    "Set a local password in Profile before turning off Aurral sign-in.",
  "Another copy of this server is using its Aurral Connect address, probably one restored from a backup.":
    "Another copy of this server is using its Aurral Connect address, probably one restored from a backup.",
  "Couldn't cancel.": "Couldn't cancel.",
  "Couldn't update sign-in setting.": "Couldn't update sign-in setting.",
  "Couldn't unlink.": "Couldn't unlink.",
};

// Translates a backend message the interface is about to display. Never use it
// where the text drives logic: unknown text is returned unchanged, and known
// text comes back in the current language.
export function translateServerMessage(text: string, language: Language = getLanguage()): string {
  const dictionaryKey = SERVER_MESSAGES[text];
  return dictionaryKey === undefined ? text : translateText(dictionaryKey, language);
}
