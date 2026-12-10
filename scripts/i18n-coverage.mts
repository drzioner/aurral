// Reports English literals in the frontend that have no Spanish translation.
//
// Modes:
//   node scripts/i18n-coverage.mts [paths...]        -> list uncovered literals (exit 1 if any)
//   node scripts/i18n-coverage.mts --unused          -> list dictionary keys nobody uses (exit 1 if any)
//   node scripts/i18n-coverage.mts --check-detector  -> prove the detector is not vacuous
//   node scripts/i18n-coverage.mts --missing-keys    -> list t()/tNode()/tf()/interpolate()/translateText()
//                                                       string arguments that are not dictionary keys (exit 1 if any)
//   node scripts/i18n-coverage.mts --missing-keys --self-test -> prove that mode is not vacuous (exit 1 = ok)
//
// The detector is a hand-rolled scanner: it reads the source text of the files in
// SCOPE and collects the strings a user can actually see. Two kinds of literal
// qualify:
//   - JSX text: the run of characters between a tag's ">" and the next "<".
//   - String props: placeholder/title/aria-label/alt/label with a quoted value.
//
// A candidate is covered when it is an exact key of SPANISH_STRINGS or when it
// is listed in scripts/i18n-coverage-allowlist.json (brands and technical
// tokens that stay in English).

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");

// The frontend surface this task covers. Paths are repo-relative; a path may be
// a file or a directory (walked recursively for .ts/.tsx).
const SCOPE = [
  "frontend/src/pages/ActivityPage.tsx",
  "frontend/src/pages/activity",
  "frontend/src/pages/DiscoverPage.tsx",
  "frontend/src/pages/DiscoverCards.tsx",
  "frontend/src/pages/DiscoverPlaylistSection.tsx",
  "frontend/src/pages/DiscoverLayoutModal.tsx",
  "frontend/src/pages/TrendingArtistsRail.tsx",
  "frontend/src/pages/useDiscoverLayoutState.ts",
  "frontend/src/components/DiscoverRail.tsx",
  "frontend/src/components/DiscoverFeed.tsx",
  "frontend/src/pages/LibraryPage.tsx",
  "frontend/src/pages/library",
  "frontend/src/components/LibraryItemMenu.tsx",
  "frontend/src/pages/Settings/SettingsModal.tsx",
  "frontend/src/pages/Settings/sections/ProfileSection.tsx",
  "frontend/src/pages/Settings/sections/LibrarySection.tsx",
  "frontend/src/pages/Settings/sections/DownloadsSection.tsx",
  "frontend/src/pages/Settings/sections/downloads",
  "frontend/src/components/GlobalPlayerBar.tsx",
  "frontend/src/components/Sidebar.tsx",
  "frontend/src/components/SidebarPlaylists.tsx",
  "frontend/src/components/SidebarSortablePlaylists.tsx",
  "frontend/src/components/SidebarPlayer.tsx",
  "frontend/src/pages/playlists/playlistPageUtils.ts",
  "frontend/src/components/InboxMenu.tsx",
  "frontend/src/components/UserProfileMenu.tsx",
  "frontend/src/components/GlobalSearch.tsx",
  "frontend/src/utils/discoverUtils.ts",
  "frontend/src/utils/dateTime.ts",
  "frontend/src/utils/libraryPageData.ts",
  "frontend/src/utils/albumAddAction.ts",
  "frontend/src/hooks/useAddTrackToLibrary.ts",
  "frontend/src/hooks/useTrackSaveActions.ts",
  "frontend/src/hooks/useQueueTrackActions.ts",
  "frontend/src/components/Layout.tsx",
  "frontend/src/components/Toast.tsx",
  "frontend/src/components/PlayerRailShell.tsx",
  "frontend/src/components/PlayerQueue.tsx",
  "frontend/src/components/PlayerFriends.tsx",
  "frontend/src/components/Pagination.tsx",
  "frontend/src/utils/pagination.ts",
  "frontend/src/utils/searchNavigation.ts",
  "frontend/src/components/ArtistContextMenu.tsx",
  "frontend/src/components/ArtistImage.tsx",
  "frontend/src/components/FavoriteButton.tsx",
  "frontend/src/navigation",
  "frontend/src/pages/Settings/SettingsLayout.tsx",
  "frontend/src/pages/Settings/components/ApiKeyRow.tsx",
  "frontend/src/components/DownloadFolderField.tsx",
  "frontend/src/pages/Settings/sections/FriendLibrariesGroup.tsx",
  "frontend/src/pages/Settings/sections/ListeningSection.tsx",
  "frontend/src/pages/Settings/sections/listening",
  "frontend/src/pages/Settings/sections/ConnectSection.tsx",
  "frontend/src/pages/Settings/sections/UsersSection.tsx",
  "frontend/src/pages/Settings/sections/users",
  "frontend/src/pages/Settings/sections/NotificationsSection.tsx",
  "frontend/src/pages/Settings/sections/PluginsSection.tsx",
  "frontend/src/pages/Settings/sections/SystemSection.tsx",
  "frontend/src/pages/Settings/sections/status",
  "frontend/src/pages/Settings/sections/MetadataSection.tsx",
  "frontend/src/pages/Settings/sections/discovery",
  "frontend/src/pages/Settings/components/HubLinkGroup.tsx",
  "frontend/src/components/ShareModal.tsx",
  "frontend/src/components/Select.tsx",
  "frontend/src/components/ConfirmModal.tsx",
  "frontend/src/components/TooltipButton.tsx",
];

// Props whose value is shown to the user as text.
const TEXT_PROPS = ["placeholder", "title", "aria-label", "alt", "label"];
const PROP_PATTERN = new RegExp(`\\b(?:${TEXT_PROPS.join("|")})="([^"{}]+)"`, "g");

// A candidate must look like English prose: it starts with a capital letter or a
// digit, it is at least two characters long, and it contains at least one letter.
// These rules skip CSS classes, keys, ids and punctuation-only fragments.
const STARTS_LIKE_PROSE = /^[A-Z0-9]/;
const HAS_LETTER = /\p{L}/u;

// Code fragments that survive the JSX scan are not prose. These patterns match
// operators and interpolation leftovers that a JSX text node can never contain.
const CODE_FRAGMENT = /[();=]|&&|\|\||=>|\?\s*[:(`]|: /;

// JSX text may carry HTML entities, which React decodes before rendering. The
// dictionary is keyed by the decoded text, so the candidates are decoded too.
const HTML_ENTITIES: Record<string, string> = {
  "&apos;": "'",
  "&amp;": "&",
  "&gt;": ">",
  "&lt;": "<",
  "&quot;": '"',
  "&nbsp;": " ",
};
const ENTITY_PATTERN = /&(?:apos|amp|gt|lt|quot|nbsp);/g;

const ALLOWLIST_PATH = "scripts/i18n-coverage-allowlist.json";
const DICTIONARY_PATH = "frontend/src/i18n/es.ts";
const SERVER_MESSAGES_PATH = "frontend/src/i18n/serverMessages.ts";

// Tokens of an object literal body: string literals and the brackets and commas
// that structure it.
const OBJECT_TOKEN = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|[{}[\](),]/g;
const OPEN_BRACKETS = new Set(["{", "[", "("]);
const CLOSE_BRACKETS = new Set(["}", "]", ")"]);

type Candidate = { text: string; line: number };

function normalize(text: string): string {
  return text
    .replace(ENTITY_PATTERN, (entity) => HTML_ENTITIES[entity] ?? entity)
    .replace(/\s+/g, " ")
    .trim();
}

function isProse(text: string): boolean {
  if (text.length < 2) return false;
  if (!STARTS_LIKE_PROSE.test(text)) return false;
  if (!HAS_LETTER.test(text)) return false;
  return !CODE_FRAGMENT.test(text);
}

// True when the ">" at index closes a JSX tag rather than comparing values.
// A tag close follows a tag name, a quoted attribute or the end of an
// expression; it never follows "=", "!" or another operator.
function closesTag(source: string, index: number): boolean {
  let cursor = index - 1;
  while (cursor >= 0 && /\s/.test(source.charAt(cursor))) cursor--;
  return cursor >= 0 && /[\w"'/}<]/.test(source.charAt(cursor));
}

// The JSX text nodes of a source file: the run between a tag's ">" and the next
// "<". A "{" starts an expression container, so the text stops there too. Text
// that still contains a ">", a quote or a backtick is a leftover of a code
// fragment, not copy.
function jsxTextNodes(source: string): Candidate[] {
  const found: Candidate[] = [];
  for (let index = 0; index < source.length; index++) {
    if (source[index] !== ">" && source[index] !== "}") continue;
    if (!closesTag(source, index)) continue;
    const stops = ["<", "{", "}"].map((char) => source.indexOf(char, index + 1));
    const next = stops.filter((position) => position >= 0).sort((a, b) => a - b)[0];
    if (next === undefined) break;
    const region = source.slice(index + 1, next);
    if (region.includes(">") || region.includes('"') || region.includes("`")) continue;
    const text = normalize(region);
    if (isProse(text)) found.push({ text, line: lineOf(source, index) });
  }
  return found;
}

// Every user-visible literal of a source file, with the line it sits on.
function candidatesInSource(source: string): Candidate[] {
  const candidates: Candidate[] = [];
  candidates.push(...jsxTextNodes(source));

  PROP_PATTERN.lastIndex = 0;
  let match = PROP_PATTERN.exec(source);
  while (match) {
    const text = normalize(match[1] ?? "");
    if (isProse(text)) candidates.push({ text, line: lineOf(source, match.index) });
    match = PROP_PATTERN.exec(source);
  }
  return candidates;
}

function lineOf(source: string, index: number): number {
  let line = 1;
  for (let cursor = 0; cursor < index; cursor++) {
    if (source[cursor] === "\n") line++;
  }
  return line;
}

// Resolves a path argument: repo-relative first, then relative to the current
// working directory.
function resolveTarget(target: string): string {
  const fromRepo = path.resolve(repoRoot, target);
  if (statSync(fromRepo, { throwIfNoEntry: false })) return fromRepo;
  return path.resolve(process.cwd(), target);
}

function walk(target: string, into: string[]): void {
  const absolute = resolveTarget(target);
  const stats = statSync(absolute, { throwIfNoEntry: false });
  if (!stats) return;
  if (!stats.isDirectory()) {
    if (/\.(tsx?|mts)$/.test(absolute)) into.push(absolute);
    return;
  }
  for (const entry of readdirSync(absolute)) {
    walk(path.join(absolute, entry), into);
  }
}

function repoRelative(absolute: string): string {
  return path.relative(repoRoot, absolute).split(path.sep).join("/");
}

async function spanishDictionary(): Promise<Record<string, string>> {
  try {
    const module = await import("../frontend/src/i18n/es.ts");
    return module.SPANISH_STRINGS;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not load the Spanish dictionary (${DICTIONARY_PATH}): ${reason}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function allowlist(): Set<string> {
  const raw = readFileSync(path.join(repoRoot, ALLOWLIST_PATH), "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed) || !Array.isArray(parsed.allow)) {
    throw new Error(`${ALLOWLIST_PATH} must have an "allow" array`);
  }
  const texts = new Set<string>();
  for (const entry of parsed.allow) {
    if (!isRecord(entry)) {
      throw new Error(`${ALLOWLIST_PATH} entries must be objects with "text" and "why"`);
    }
    const { text, why } = entry;
    if (typeof text !== "string" || text.length === 0) {
      throw new Error(`${ALLOWLIST_PATH} entries need a non-empty "text"`);
    }
    if (typeof why !== "string" || why.trim().length === 0) {
      throw new Error(`${ALLOWLIST_PATH} entry "${text}" needs a non-empty "why"`);
    }
    texts.add(text);
  }
  return texts;
}

// The detector must find a literal that the dictionary does not cover. A
// detector that finds nothing here would silently pass every build.
function checkDetector(covered: Set<string>): number {
  const fixture = '<button type="button">Untranslated fixture</button>';
  const found = candidatesInSource(fixture);
  if (found.length !== 1) {
    console.error("detector FAILED");
    console.error(`expected 1 fixture literal, found ${found.length}`);
    return 2;
  }
  const literal = found[0]?.text ?? "";
  if (covered.has(literal)) {
    console.error("detector FAILED");
    console.error(`the fixture literal "${literal}" is already in the dictionary`);
    return 2;
  }
  console.log("detector ok: found 1 fixture literal");
  return 1;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const dictionary = await spanishDictionary();
  const covered = new Set(Object.keys(dictionary));

  if (args.includes("--check-detector")) {
    return checkDetector(covered);
  }

  if (args.includes("--missing-keys")) {
    return runMissingKeys(args, covered);
  }

  const allowed = allowlist();

  if (args.includes("--unused")) {
    return reportUnusedKeys(dictionary);
  }

  const targets = args.filter((arg) => !arg.startsWith("--"));
  const files: string[] = [];
  // A requested target (CLI argument or SCOPE entry) that does not exist is an
  // error: skipping it would make the gate pass while scanning nothing.
  const requested = targets.length > 0 ? targets : SCOPE;
  for (const target of requested) {
    const absolute = resolveTarget(target);
    if (!statSync(absolute, { throwIfNoEntry: false })) {
      console.error(`missing path: ${target}`);
      return 2;
    }
    walk(target, files);
  }

  let uncovered = 0;
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const candidate of candidatesInSource(source)) {
      if (covered.has(candidate.text) || allowed.has(candidate.text)) continue;
      uncovered++;
      console.log(`${repoRelative(file)}:${candidate.line}: ${candidate.text}`);
    }
  }
  console.log(`${uncovered} uncovered`);
  return uncovered > 0 ? 1 : 0;
}

// The functions whose first argument is a dictionary key, and the string literal
// forms they accept: "...", '...' and a backtick string with no "${" in it.
// Non-literal arguments (t(variable), t(`a ${b}`)) are out of scope here.
const KEY_CALL_PATTERN =
  /(?<![A-Za-z0-9_$.])(?:t|tNode|tf|interpolate|translateText)\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\$]|\\.|\$(?!\{))*`)/g;
const CONTEXT_KEY_CALL_PATTERN =
  /(?<![A-Za-z0-9_$.])tc\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*,\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*\)/g;

const SIMPLE_ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r" };

// The value of a quoted literal matched by KEY_CALL_PATTERN.
function literalValue(literal: string): string {
  return literal
    .slice(1, -1)
    .replace(/\\(.)/gs, (_escape, char: string) => SIMPLE_ESCAPES[char] ?? char);
}

// Every static key passed to a translation function in a source file.
function staticKeyCalls(source: string): Candidate[] {
  const found: Candidate[] = [];
  KEY_CALL_PATTERN.lastIndex = 0;
  let match = KEY_CALL_PATTERN.exec(source);
  while (match) {
    found.push({ text: literalValue(match[1] ?? ""), line: lineOf(source, match.index) });
    match = KEY_CALL_PATTERN.exec(source);
  }
  found.push(...staticContextKeyCalls(source));
  return found;
}

// Every static context and text pair passed to tc() in a source file.
function staticContextKeyCalls(source: string): Candidate[] {
  const found: Candidate[] = [];
  CONTEXT_KEY_CALL_PATTERN.lastIndex = 0;
  let match = CONTEXT_KEY_CALL_PATTERN.exec(source);
  while (match) {
    const context = literalValue(match[1] ?? "");
    const text = literalValue(match[2] ?? "");
    found.push({ text: `${context}|${text}`, line: lineOf(source, match.index) });
    match = CONTEXT_KEY_CALL_PATTERN.exec(source);
  }
  return found;
}

// Reports static t()-style arguments across frontend/src that are not keys of
// SPANISH_STRINGS. Unlike the default mode it scans all of frontend/src, so a
// call in a hook outside SCOPE is still seen.
function reportMissingKeys(covered: Set<string>): number {
  if (!statSync(resolveTarget("frontend/src"), { throwIfNoEntry: false })) {
    console.error("missing path: frontend/src");
    return 2;
  }
  const files: string[] = [];
  walk("frontend/src", files);

  let missing = 0;
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const call of staticKeyCalls(source)) {
      if (covered.has(call.text)) continue;
      missing++;
      console.log(`${repoRelative(file)}:${call.line}: missing key ${JSON.stringify(call.text)}`);
    }
  }
  console.log(`${missing} missing`);
  return missing > 0 ? 1 : 0;
}

function runMissingKeys(args: string[], covered: Set<string>): number {
  return args.includes("--self-test")
    ? checkMissingKeysDetector(covered)
    : reportMissingKeys(covered);
}

// The missing-keys extractor must flag a key the dictionary lacks. One that
// finds nothing here would silently pass every build. Exit 1 is the success
// signal, as for --check-detector.
function checkMissingKeysDetector(covered: Set<string>): number {
  const existingKey = covered.values().next().value ?? "";
  let context = "Missing fixture context";
  let text = "Missing fixture key";
  while (covered.has(`${context}|${text}`)) text += " fixture";
  const fixture = `toast.error(t(${JSON.stringify(existingKey)})); toast.error(tc('${context}', "${text}"));`;
  const missing = staticKeyCalls(fixture).filter((call) => !covered.has(call.text));
  if (missing.length !== 1) {
    console.error("detector FAILED");
    console.error(`expected 1 missing fixture key, found ${missing.length}`);
    return 2;
  }
  console.log("detector ok: found 1 missing key");
  return 1;
}

// A dictionary key is dead when no file under frontend/src passes it to t(),
// tNode() or tf(), and it is not a key of the server message table.
function reportUnusedKeys(dictionary: Record<string, string>): number {
  const files: string[] = [];
  walk("frontend/src", files);
  const sources = files.map((file) => ({ file, text: readFileSync(file, "utf8") }));
  const serverMessageKeys = readServerMessageKeys();

  const unused: { key: string; file: string; line: number }[] = [];
  for (const key of Object.keys(dictionary)) {
    if (serverMessageKeys.has(key)) continue;
    if (findUsage(key, sources)) continue;
    unused.push(findDeclaration(key));
  }

  for (const entry of unused) {
    console.log(`${repoRelative(entry.file)}:${entry.line}: dead key ${entry.key}`);
  }
  console.log(`${unused.length} unused`);
  return unused.length > 0 ? 1 : 0;
}

const USAGE_PATTERN = /(?<![A-Za-z0-9_$])(?:t|tNode|tf)\(\s*"((?:[^"\\]|\\.)*)"/g;

function findUsage(
  key: string,
  sources: { file: string; text: string }[],
): { file: string; line: number } | null {
  for (const source of sources) {
    for (const call of staticContextKeyCalls(source.text)) {
      if (call.text === key) return { file: source.file, line: call.line };
    }
    USAGE_PATTERN.lastIndex = 0;
    let match = USAGE_PATTERN.exec(source.text);
    while (match) {
      if (match[1] === key) return { file: source.file, line: lineOf(source.text, match.index) };
      match = USAGE_PATTERN.exec(source.text);
    }
  }
  return null;
}

// Keys of the SERVER_MESSAGES object literal, when that file exists. Only the
// top level of the literal counts: a key nested inside another object is not a
// server message.
function readServerMessageKeys(): Set<string> {
  const keys = new Set<string>();
  const absolute = path.join(repoRoot, SERVER_MESSAGES_PATH);
  if (!statSync(absolute, { throwIfNoEntry: false })) return keys;
  const source = readFileSync(absolute, "utf8");
  const declaration = source.indexOf("SERVER_MESSAGES");
  if (declaration < 0) return keys;
  const body = source.slice(declaration);
  const start = body.indexOf("{");
  if (start < 0) return keys;

  let depth = 0;
  for (let index = start; index < body.length; index++) {
    const char = body[index];
    if (char === "{") depth++;
    else if (char === "}") {
      depth--;
      if (depth === 0) {
        for (const key of topLevelKeys(body.slice(start + 1, index))) keys.add(key);
        return keys;
      }
    }
  }
  return keys;
}

// The keys of an object literal body, ignoring the ones nested deeper.
function topLevelKeys(body: string): string[] {
  const keys: string[] = [];
  for (const entry of splitTopLevelEntries(body)) {
    const key = keyOfEntry(entry);
    if (key !== null) keys.push(key);
  }
  return keys;
}

// Splits an object literal body into its entries, on the commas that separate
// them at the top level.
function splitTopLevelEntries(body: string): string[] {
  const entries: string[] = [];
  let depth = 0;
  let start = 0;
  OBJECT_TOKEN.lastIndex = 0;
  let token = OBJECT_TOKEN.exec(body);
  while (token) {
    const text = token[0];
    if (text === "," && depth === 0) {
      entries.push(body.slice(start, token.index));
      start = token.index + 1;
    } else if (OPEN_BRACKETS.has(text)) depth++;
    else if (CLOSE_BRACKETS.has(text)) depth--;
    token = OBJECT_TOKEN.exec(body);
  }
  entries.push(body.slice(start));
  return entries;
}

// The key of one entry of an object literal, or null when it has none.
function keyOfEntry(entry: string): string | null {
  const trimmed = entry.trim();
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    const literal = readStringLiteral(trimmed, 0);
    if (!literal) return null;
    return /^\s*:/.test(trimmed.slice(literal.end)) ? literal.value : null;
  }
  const identifier = trimmed.match(/^[A-Za-z_$][\w$]*/)?.[0];
  if (!identifier) return null;
  return /^\s*:/.test(trimmed.slice(identifier.length)) ? identifier : null;
}

// Reads a quoted string literal, returning its value and the index just past
// its closing quote.
function readStringLiteral(source: string, start: number): { value: string; end: number } | null {
  const quote = source[start];
  if (quote !== '"' && quote !== "'" && quote !== "`") return null;
  let value = "";
  let index = start + 1;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\") {
      value += source[index + 1] ?? "";
      index += 2;
      continue;
    }
    if (char === quote) return { value, end: index + 1 };
    value += char;
    index++;
  }
  return null;
}

// Where the key is declared in the dictionary file, so the report points at the
// line to delete.
function findDeclaration(key: string): { key: string; file: string; line: number } {
  const file = path.join(repoRoot, DICTIONARY_PATH);
  const lines = readFileSync(file, "utf8").split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const quoted = line.match(/^\s*"(.*)":/);
    if (quoted?.[1] === key) return { key, file, line: index + 1 };
    const bare = line.match(/^\s*([A-Za-z_$][\w$]*)\s*:/);
    if (bare?.[1] === key) return { key, file, line: index + 1 };
  }
  return { key, file, line: 1 };
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  },
);
