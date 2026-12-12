/**
 * Ren'Py translations (game/tl/<language>/) as Emaki catalogs (lang/<code>.po).
 *
 * Ren'Py translates a line of dialogue with a `translate <language> <id>:` block, which `renpy translate` writes with
 * the line's place (`# game/script.rpy:12`) and its original text (`# e "Hello."`) above the translated statement.
 * The id hashes Ren'Py's own code, so the block is matched by that place instead, checked against the original
 * text, and by the text alone when the script has moved since. Menu choices, names and the game's other strings are
 * `old`/`new` pairs in `translate <language> strings:`, matched by their text. Files under tl/<language>/ replace the
 * game's own in that language, which Emaki does with `name.<code>.ext` (D-043).
 */
import { readFileSync } from 'node:fs';
import { type Catalog, compileTranslation, updateCatalog, type SourceString } from '@emaki/format';
import { parseRpy, type RpyLine } from './lines.ts';
import type { Issue, SayOrigin } from './convert.ts';
import { convertText, readString, sayWhitespace } from './text.ts';

/** Ren'Py's language folders, as language codes. Others that already look like codes (fr, pt_BR) are used as they are. */
const CODES: Record<string, string> = {
  english: 'en', french: 'fr', german: 'de', spanish: 'es', italian: 'it', portuguese: 'pt', brazilian: 'pt-BR',
  brazilian_portuguese: 'pt-BR', portuguese_br: 'pt-BR', russian: 'ru', ukrainian: 'uk', belarusian: 'be', polish: 'pl',
  czech: 'cs', slovak: 'sk', hungarian: 'hu', romanian: 'ro', bulgarian: 'bg', croatian: 'hr', serbian: 'sr',
  slovenian: 'sl', greek: 'el', turkish: 'tr', dutch: 'nl', danish: 'da', swedish: 'sv', norwegian: 'nb', finnish: 'fi',
  icelandic: 'is', estonian: 'et', latvian: 'lv', lithuanian: 'lt', catalan: 'ca', basque: 'eu', galician: 'gl',
  esperanto: 'eo', japanese: 'ja', korean: 'ko', chinese: 'zh-Hans', schinese: 'zh-Hans', simplified_chinese: 'zh-Hans',
  chinese_simplified: 'zh-Hans', tchinese: 'zh-Hant', traditional_chinese: 'zh-Hant', chinese_traditional: 'zh-Hant',
  vietnamese: 'vi', thai: 'th', indonesian: 'id', malay: 'ms', filipino: 'fil', tagalog: 'fil', arabic: 'ar',
  hebrew: 'he', persian: 'fa', farsi: 'fa', hindi: 'hi', bengali: 'bn', tamil: 'ta', urdu: 'ur',
};
const CODE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/;

/** The language code for a Ren'Py language name, or null when there's no telling. */
export function languageCode(name: string): string | null {
  const known = CODES[name.toLowerCase()];
  if (known) return known;
  const code = name.replace(/_/g, '-');
  return CODE.test(code) ? code : null;
}

/** One translated line of dialogue, as the tl file has it. */
interface TlSay {
  file: string;
  line: number;
  /** Where the original is, from the comment above the block. */
  at: { rpy: string; line: number } | null;
  /** The original text, from the comment in the block. */
  original: string | null;
  /** The translated text; null when the block has no line (Ren'Py's `pass` drops the line in that language). */
  what: string | null;
}

export interface TlLanguage {
  /** Ren'Py's name for it (french). */
  name: string;
  says: TlSay[];
  /** Ren'Py text → translated text. */
  strings: Map<string, string>;
  /** Other kinds of translate blocks (python, style), by kind. */
  other: Record<string, number>;
}

/** The say statement's text, or null when the line isn't one. */
export function sayWhat(t: string): string | null {
  if (/^[rRuU]?["'`]/.test(t)) {
    const first = readString(t, 0);
    if (!first) return null;
    const rest = t.slice(first.end).trimStart();
    const second = /^[rRuU]?["'`]/.test(rest) ? readString(rest, 0) : null;
    return (second ?? first).value;
  }
  const m = /^([A-Za-z_][\w.]*)((?:\s+[@-]?[\w-]+)*)\s+(?=[rRuU]?["'`])/.exec(t);
  return m ? readString(t, m[0].length)?.value ?? null : null;
}

/**
 * Every translate block in one script: dialogue, strings and the rest, added to `langs` by language. Ren'Py writes
 * them under tl/, but a game's own scripts may have some too.
 */
export function readTranslateBlocks(file: string, source: string, langs: Map<string, TlLanguage>): void {
  const raw = source.split(/\r?\n/);
  const lang = (name: string) => {
    if (!langs.has(name)) langs.set(name, { name, says: [], strings: new Map(), other: {} });
    return langs.get(name)!;
  };
  for (const l of parseRpy(source)) {
    const m = /^translate\s+(\w+)\s+(\w+)(?:\s+[\w.]+)?\s*:$/.exec(l.text);
    if (!m || m[1] === 'None') continue;
    const tl = lang(m[1]!);
    const kind = m[2]!;
    if (kind === 'strings') { readStrings(l.block, tl.strings); continue; }
    if (kind === 'python' || kind === 'style') { tl.other[kind] = (tl.other[kind] ?? 0) + 1; continue; }
    // `# game/script.rpy:12` just above the block.
    let at: TlSay['at'] = null;
    for (let i = l.line - 2; i >= 0 && i >= l.line - 4; i--) {
      const c = /^\s*#\s*(\S.*?\.rpym?):(\d+)\s*$/.exec(raw[i]!);
      if (c) { at = { rpy: c[1]!.replace(/\\/g, '/').replace(/^game\//, ''), line: Number(c[2]) }; break; }
      if (raw[i]!.trim() && !raw[i]!.trim().startsWith('#')) break;
    }
    // `# e "Hello."` between the block's head and its first statement.
    let original: string | null = null;
    const first = l.block[0]?.line ?? l.line + 1;
    for (let i = l.line; i < first - 1 && i < raw.length; i++) {
      const c = /^\s*#\s?(.*)$/.exec(raw[i]!);
      const w = c ? sayWhat(c[1]!.trim()) : null;
      if (w !== null) original = w;
    }
    const lines = l.block.map((b) => sayWhat(b.text)).filter((w): w is string => w !== null);
    tl.says.push({ file, line: l.line, at, original, what: lines.length ? lines.join(' ') : null });
  }
}

function readStrings(block: RpyLine[], into: Map<string, string>): void {
  let old: string | null = null;
  for (const b of block) {
    const m = /^(old|new)\s+/.exec(b.text);
    const s = m ? readString(b.text, m[0].length) : null;
    if (!m || !s) continue;
    if (m[1] === 'old') old = s.value;
    else if (old !== null) { if (s.value) into.set(old, s.value); old = null; }
  }
}

export interface TlOutcome {
  catalog: Catalog;
  /** Lines of dialogue in the game, and how many got their translation. */
  lines: number;
  translated: number;
  /** Other strings (choices, names, the title, the player's buttons) translated. */
  strings: number;
  issues: Issue[];
}

const textOf = (what: string) => convertText(sayWhitespace(what)).text;
const key = (s: { vn: string; line: number; part: number }) => `${s.vn}:${s.line}:${s.part}`;

/**
 * One language as an Emaki catalog: every string of the game (`all`, compiled after the import), with the
 * translations the tl blocks have for them. A translation Emaki can't use (a {variable} the line doesn't have,
 * broken markup) is kept for review rather than dropped.
 */
export function translationCatalog(tl: TlLanguage, code: string, says: SayOrigin[], all: SourceString[]): TlOutcome {
  const issues: Issue[] = [];
  const at = new Map(says.map((s) => [`${s.rpy}:${s.rpyLine}`, s]));
  const byText = new Map<string, SayOrigin[]>();
  for (const s of says) {
    const k = sayWhitespace(s.what);
    byText.set(k, [...(byText.get(k) ?? []), s]);
  }
  const used = new Set<string>();
  const parts = new Map<string, string>(); // vn:line:part → Emaki text

  for (const t of tl.says) {
    const where = t.at ? `${t.at.rpy}:${t.at.line}` : '';
    let origin: SayOrigin | undefined = t.at ? at.get(where) : undefined;
    if (origin && t.original !== null && sayWhitespace(t.original) !== sayWhitespace(origin.what)) origin = undefined;
    if (!origin && t.original !== null) {
      // The script moved since the translation was made: the same words, not used yet, nearest to where it was.
      const same = (byText.get(sayWhitespace(t.original)) ?? []).filter((s) => !used.has(key(s)));
      const near = (s: SayOrigin) => (t.at && s.rpy === t.at.rpy ? Math.abs(s.rpyLine - t.at.line) : 1e9);
      origin = same.sort((a, b) => near(a) - near(b))[0];
    }
    const text = t.original ?? '';
    if (!origin) {
      issues.push({ file: t.file, line: t.line, text: text || where, why: 'a translated line whose original wasn’t found (removed, changed, or left out by the import)' });
      continue;
    }
    if (t.what === null) {
      issues.push({ file: t.file, line: t.line, text, why: 'a line this language leaves out (Emaki shows the original)' });
      continue;
    }
    used.add(key(origin));
    parts.set(key(origin), textOf(t.what));
  }

  // Each Emaki line from its parts: a line and the `extend`s after it.
  const lines = new Map<string, SayOrigin[]>();
  for (const s of says) lines.set(`${s.vn}:${s.line}`, [...(lines.get(`${s.vn}:${s.line}`) ?? []), s]);
  const lineText = new Map<string, string>();
  for (const [k, list] of lines) {
    const done = list.sort((a, b) => a.part - b.part).map((s) => parts.get(key(s)));
    if (done.every((x) => x !== undefined)) lineText.set(k, done.join('[w] '));
    else if (done.some((x) => x !== undefined)) {
      const s = list[0]!;
      issues.push({ file: s.rpy, line: s.rpyLine, text: s.what, why: 'a line only partly translated (an `extend` after it has no translation): left untranslated' });
    }
  }

  const strings = new Map([...tl.strings].map(([o, n]) => [textOf(o), textOf(n)]));
  const catalog = updateCatalog(all, null, code);
  let translated = 0;
  let other = 0;
  const lineIds = new Set<string>();
  const source = new Map(all.map((s) => [s.id, s]));
  for (const e of catalog.entries) {
    const s = source.get(e.id)!;
    if (s.kind === 'line') {
      lineIds.add(e.id);
      const t = s.file ? lineText.get(`${s.file}:${s.line}`) : undefined;
      if (t !== undefined) { e.translation = t; translated++; }
    } else {
      const t = strings.get(e.source);
      if (t !== undefined && t !== e.source) { e.translation = t; other++; }
    }
  }
  // What the game couldn't use stays in the catalog for a translator to fix.
  const bad = new Set(compileTranslation(catalog, all).diagnostics.filter((d) => d.severity === 'error').map((d) => d.message.slice(0, d.message.indexOf(':'))));
  for (const e of catalog.entries) {
    if (!bad.has(e.id)) continue;
    e.status = 'review';
    if (lineIds.has(e.id)) translated--; else other--;
    const s = source.get(e.id)!;
    issues.push({ file: s.file ?? 'story.vn', line: s.line, text: e.translation, why: 'a translation the game can’t show as it is (a {variable} the original doesn’t use, or broken markup): kept for review' });
  }
  return { catalog, lines: lineIds.size, translated, strings: other, issues };
}

/** Read every script of a tl/ folder (and translate blocks elsewhere). */
export function readTranslations(paths: { file: string; abs: string }[]): Map<string, TlLanguage> {
  const langs = new Map<string, TlLanguage>();
  for (const p of paths) {
    const text = readFileSync(p.abs, 'utf8');
    if (/^\s*translate\s/m.test(text)) readTranslateBlocks(p.file, text, langs);
  }
  return langs;
}
