// Test-title and assertion scanners for Ruby (RSpec), PHP (PHPUnit and Pest) and Rust, used by `okproof lint`
// (issue #38). Same contract as the JS/Python/Go scanner in lint.ts: find the tests that carry an [okproof:<id>]
// tag and say whether each one has a real assertion. Heuristic and biased towards NOT flagging: no parser, a
// length-preserving blanker for strings and comments, then plain scans over the blanked text. Every loop either
// advances one character or jumps past a region, and tag, test and line counts are capped.
//
// Where a tag may sit:
//   Ruby   in the string of `it`/`specify`/`example`/`scenario` (the reported title) or of `describe`/`context`
//          (a suite tag), or in a comment on the line above or inside the example.
//   PHP    in the docblock, a comment or a `#[TestDox('...')]` above a test method, inside the method, in the
//          string of a Pest `it('...')`/`test('...')`, or above a class (a suite tag).
//   Rust   in a comment above (or inside) a `#[test]` function. The reported name of a Rust test is its function
//          path, which cannot carry a tag, so the claim itself is attached with .okproof/mapping.json.
import { bodyWords, stripTags } from './relevance.js';
import { isConstantExpr } from './weak-signals.js';
import type { WeakDetail } from './weak-signals.js';

export type OtherLang = 'ruby' | 'php' | 'rust';

/** File extension (without the dot) to the language scanned here. */
export const OTHER_EXT: ReadonlyMap<string, OtherLang> = new Map<string, OtherLang>([
  ['rb', 'ruby'],
  ['php', 'php'],
  ['rs', 'rust'],
]);

/**
 * Test files of these languages, by path: RSpec/Minitest `*_spec.rb` and `*_test.rb`, PHPUnit and Pest `*Test.php`,
 * Rust integration tests (`tests/*.rs`, `*_test.rs`, `*_tests.rs`, `tests.rs`). Rust unit tests live in `src/` next
 * to the code: name that file with --tests to scan it.
 */
export const OTHER_TEST_NAME = /(?:_spec\.rb|_test\.rb|Test\.php|(?:^|\/)tests\/[^/]+\.rs|_tests?\.rs|(?:^|\/)tests\.rs)$/;

export function otherLangOf(path: string): OtherLang | undefined {
  return OTHER_EXT.get(path.slice(path.lastIndexOf('.') + 1));
}

export interface OtherTest {
  line: number;
  title: string;
  ids: string[];
  weak: boolean;
  trivial: boolean;
  detail?: WeakDetail;
  name: string;
  words: Set<string>;
  suite?: boolean;
  inner?: number;
}
export interface OtherFindings {
  tests: OtherTest[];
  tags: { id: string; hash?: string; line: number; title: string }[];
}

const MAX_TAGS = 5000;
const MAX_CONTAINERS = 5000;
const MAX_LINES_BACK = 300;
const MAX_BLOCK_LINES = 5000;
const MAX_LITS = 20000;
const TAG_AT = /\[okproof:([\w-]+\.[a-z0-9-]+)(?:#([0-9a-f]{8}|[0-9a-f]{4}))?\]/y;

// ---------------------------------------------------------------------------
// Blanking

interface Stripped {
  /** Same length as the source: comments and string contents are spaces (line breaks stay). */
  code: string;
  /** 1 where the character is in a comment, 2 inside a string, else 0. */
  mask: Uint8Array;
  lits: { start: number; end: number; text: string }[];
}

class Blanker {
  readonly chars: string[];
  readonly mask: Uint8Array;
  readonly lits: Stripped['lits'] = [];
  constructor(readonly src: string) {
    this.chars = src.split('');
    this.mask = new Uint8Array(src.length);
  }
  blank(from: number, to: number, kind: 1 | 2): void {
    for (let k = from; k < to && k < this.chars.length; k++) {
      this.mask[k] = kind;
      const c = this.chars[k];
      if (c !== '\n' && c !== '\r') this.chars[k] = ' ';
    }
  }
  lit(from: number, to: number): void {
    if (this.lits.length < MAX_LITS) this.lits.push({ start: from, end: to, text: this.src.slice(from, to) });
    this.blank(from, to, 2);
  }
  done(): Stripped {
    return { code: this.chars.join(''), mask: this.mask, lits: this.lits };
  }
}

const isIdent = (c: string | undefined): boolean => c !== undefined && /[A-Za-z0-9_]/.test(c);
const eolOf = (src: string, i: number): number => {
  const nl = src.indexOf('\n', i);
  return nl === -1 ? src.length : nl;
};

/** End (index of the closing quote, or src.length) of a quoted run that starts after the opening quote at `from`. */
function quoteEnd(src: string, from: number, q: string, stopAtEol = false): number {
  for (let k = from; k < src.length; k++) {
    const c = src[k];
    if (c === '\\') k++;
    else if (c === q) return k;
    else if (stopAtEol && c === '\n') return k;
  }
  return src.length;
}

/** Previous non-blank character on the same line before `i`, or '' at the start of the line. */
function prevSig(src: string, i: number): string {
  for (let k = i - 1; k >= 0; k--) {
    const c = src[k]!;
    if (c === '\n') return '';
    if (c !== ' ' && c !== '\t') return c;
  }
  return '';
}

/** Word that ends just before `i` (after blanks), lower-case, or ''. */
function prevWord(src: string, i: number): string {
  let k = i - 1;
  while (k >= 0 && (src[k] === ' ' || src[k] === '\t')) k--;
  let j = k;
  while (j >= 0 && isIdent(src[j])) j--;
  return src.slice(j + 1, k + 1);
}

const CLOSERS: Record<string, string> = { '(': ')', '[': ']', '{': '}', '<': '>' };

function stripRuby(src: string): Stripped {
  const b = new Blanker(src);
  const n = src.length;
  const heredocs: { id: string }[] = [];
  let i = 0;
  while (i < n) {
    const c = src[i]!;
    const lineStart = i === 0 || src[i - 1] === '\n';
    if (lineStart && src.startsWith('=begin', i)) {
      const e = src.indexOf('\n=end', i);
      const stop = e === -1 ? n : eolOf(src, e + 1);
      b.blank(i, stop, 1);
      i = stop;
      continue;
    }
    if (c === '\n') {
      i++;
      // Heredoc bodies start on the line after their marker.
      while (heredocs.length > 0 && i < n) {
        const h = heredocs.shift()!;
        const bodyStart = i;
        while (i < n) {
          const e = eolOf(src, i);
          const isEnd = src.slice(i, e).trim() === h.id;
          i = Math.min(n, e + 1);
          if (isEnd) break;
        }
        b.lit(bodyStart, Math.max(bodyStart, i - 1));
      }
      continue;
    }
    if (c === '#') {
      const e = eolOf(src, i);
      b.blank(i, e, 1);
      i = e;
      continue;
    }
    if (c === "'") {
      const e = quoteEnd(src, i + 1, "'");
      b.lit(i + 1, e);
      i = e + 1;
      continue;
    }
    if (c === '"' || c === '`') {
      let k = i + 1;
      while (k < n) {
        const d = src[k]!;
        if (d === '\\') k += 2;
        else if (d === c) break;
        else if (d === '#' && src[k + 1] === '{') {
          let depth = 0;
          for (; k < n; k++) {
            if (src[k] === '{') depth++;
            else if (src[k] === '}' && --depth === 0) break;
            else if (src[k] === '"' || src[k] === "'") k = quoteEnd(src, k + 1, src[k]!);
          }
          k++;
        } else k++;
      }
      b.lit(i + 1, Math.min(k, n));
      i = k + 1;
      continue;
    }
    if (c === '%') {
      const c1 = src[i + 1];
      const c2 = src[i + 2];
      let open: string | undefined;
      let at = i + 2;
      if (c1 !== undefined && /[qQwWiIrsx]/.test(c1) && c2 !== undefined && /[^A-Za-z0-9\s]/.test(c2)) open = c2;
      else if (c1 !== undefined && /[([{<|!/]/.test(c1) && /^[=(,[{:]?$/.test(prevSig(src, i))) {
        open = c1;
        at = i + 1;
      }
      if (open !== undefined) {
        const close = CLOSERS[open] ?? open;
        let depth = 1;
        let k = at + 1;
        for (; k < n; k++) {
          const d = src[k]!;
          if (d === '\\') k++;
          else if (close !== open && d === open) depth++;
          else if (d === close && --depth === 0) break;
        }
        b.lit(at + 1, Math.min(k, n));
        i = k + 1;
        continue;
      }
    }
    if (c === '/') {
      const p = prevSig(src, i);
      const w = prevWord(src, i);
      if (p === '' || '=(,[{!&|~;:'.includes(p) || ['when', 'if', 'unless', 'and', 'or', 'not', 'return', 'split', 'match', 'scan', 'sub', 'gsub'].includes(w)) {
        const e = quoteEnd(src, i + 1, '/', true);
        if (src[e] === '/') {
          b.blank(i + 1, e, 2);
          i = e + 1;
          continue;
        }
      }
    }
    if (c === '<' && src[i + 1] === '<') {
      const m = /^<<([~-]?)(["'`]?)([A-Za-z_]\w*)\2/.exec(src.slice(i, i + 80));
      if (m && (m[1] !== '' || /^[=(,]?$/.test(prevSig(src, i)))) {
        heredocs.push({ id: m[3]! });
        i += m[0].length;
        continue;
      }
    }
    i++;
  }
  return b.done();
}

function stripPhp(src: string): Stripped {
  const b = new Blanker(src);
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src[i]!;
    if ((c === '/' && src[i + 1] === '/') || (c === '#' && src[i + 1] !== '[')) {
      const e = eolOf(src, i);
      b.blank(i, e, 1);
      i = e;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      const stop = e === -1 ? n : e + 2;
      b.blank(i, stop, 1);
      i = stop;
      continue;
    }
    if (c === "'" || c === '"') {
      const e = quoteEnd(src, i + 1, c);
      b.lit(i + 1, e);
      i = e + 1;
      continue;
    }
    if (c === '<' && src.startsWith('<<<', i)) {
      const m = /^<<<[ \t]*(["']?)([A-Za-z_]\w*)\1[ \t]*\r?\n/.exec(src.slice(i, i + 100));
      if (m) {
        const bodyStart = i + m[0].length;
        const id = m[2]!;
        let k = bodyStart;
        let stop = n;
        while (k < n) {
          const e = eolOf(src, k);
          if (new RegExp(`^[ \\t]*${id}\\b`).test(src.slice(k, e))) {
            stop = k;
            break;
          }
          k = e + 1;
        }
        b.lit(bodyStart, stop);
        i = stop;
        continue;
      }
    }
    i++;
  }
  return b.done();
}

function stripRust(src: string): Stripped {
  const b = new Blanker(src);
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src[i]!;
    if (c === '/' && src[i + 1] === '/') {
      const e = eolOf(src, i);
      b.blank(i, e, 1);
      i = e;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      let depth = 1;
      let k = i + 2;
      while (k < n && depth > 0) {
        if (src[k] === '/' && src[k + 1] === '*') {
          depth++;
          k += 2;
        } else if (src[k] === '*' && src[k + 1] === '/') {
          depth--;
          k += 2;
        } else k++;
      }
      b.blank(i, k, 1);
      i = k;
      continue;
    }
    if (c === 'r' && !isIdent(src[i - 1] === 'b' ? src[i - 2] : src[i - 1])) {
      const m = /^r(#*)"/.exec(src.slice(i, i + 40));
      if (m) {
        const close = `"${m[1]}`;
        const e = src.indexOf(close, i + m[0].length);
        const stop = e === -1 ? n : e;
        b.lit(i + m[0].length, stop);
        i = e === -1 ? n : e + close.length;
        continue;
      }
    }
    if (c === '"') {
      const e = quoteEnd(src, i + 1, '"');
      b.lit(i + 1, e);
      i = e + 1;
      continue;
    }
    if (c === "'") {
      if (src[i + 1] === '\\') {
        const e = src.indexOf("'", i + 3);
        if (e !== -1 && e - i < 12) {
          b.blank(i + 1, e, 2);
          i = e + 1;
          continue;
        }
      } else if (src[i + 2] === "'" && src[i + 1] !== '\n') {
        b.blank(i + 1, i + 2, 2);
        i += 3;
        continue;
      }
    }
    i++;
  }
  return b.done();
}

// ---------------------------------------------------------------------------
// Shared helpers

type Range = [number, number];

function blankRanges(code: string, ranges: Range[]): string {
  if (ranges.length === 0) return code;
  const chars = code.split('');
  for (const [a, b] of ranges) for (let k = a; k < b && k < chars.length; k++) if (chars[k] !== '\n') chars[k] = ' ';
  return chars.join('');
}

function matchRanges(code: string, re: RegExp): Range[] {
  const out: Range[] = [];
  const g = new RegExp(re.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = g.exec(code)) !== null && out.length < 2000) {
    out.push([m.index, m.index + m[0].length]);
    if (m[0].length === 0) g.lastIndex++;
  }
  return out;
}

/** Index of the bracket that closes the one at `open` (same kind only), or -1. Code is already blanked. */
function matchClose(code: string, open: number): number {
  const o = code[open]!;
  const c = CLOSERS[o];
  if (c === undefined) return -1;
  let depth = 0;
  for (let k = open; k < code.length; k++) {
    const d = code[k];
    if (d === o) depth++;
    else if (d === c && --depth === 0) return k;
  }
  return -1;
}

/** Index after the first line break at or after `from` (but never past `limit`): a comment that trails earlier code on its own line is not "above" the next item. */
function afterLine(code: string, from: number, limit: number): number {
  const nl = code.indexOf('\n', from);
  return nl === -1 || nl + 1 > limit ? Math.min(from, limit) : nl + 1;
}

interface Judged {
  weak: boolean;
  trivial: boolean;
  detail?: WeakDetail;
}

function judgeBody(code: string, assertion: RegExp, trivial: (code: string) => Range[]): Judged {
  if (!assertion.test(code)) return { weak: true, trivial: false };
  const ranges = trivial(code);
  if (ranges.length > 0 && !assertion.test(blankRanges(code, ranges))) return { weak: true, trivial: true, detail: 'only constant or fixture comparisons' };
  return { weak: false, trivial: false };
}

class Lines {
  readonly starts: number[] = [0];
  constructor(text: string) {
    for (let k = text.indexOf('\n'); k !== -1; k = text.indexOf('\n', k + 1)) this.starts.push(k + 1);
  }
  /** Zero-based line of character index `idx`. */
  of(idx: number): number {
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.starts[mid]! <= idx) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
}

function lineText(src: string, idx: number): string {
  const from = Math.max(0, idx - 120);
  const before = src.slice(from, idx);
  const start = from + before.lastIndexOf('\n') + 1;
  const after = src.slice(idx, idx + 120);
  const nl = after.indexOf('\n');
  return src.slice(start, idx + (nl === -1 ? after.length : nl)).trim();
}

function collectTags(src: string, lines: Lines): { found: { idx: number; id: string; hash?: string; line: number }[]; tags: OtherFindings['tags'] } {
  const found: { idx: number; id: string; hash?: string; line: number }[] = [];
  const tags: OtherFindings['tags'] = [];
  let pos = 0;
  while (found.length < MAX_TAGS) {
    const idx = src.indexOf('[okproof:', pos);
    if (idx === -1) break;
    pos = idx + 7;
    TAG_AT.lastIndex = idx;
    const m = TAG_AT.exec(src);
    if (!m) continue;
    const line = lines.of(idx) + 1;
    found.push({ idx, id: m[1]!, ...(m[2] ? { hash: m[2] } : {}), line });
    tags.push({ id: m[1]!, ...(m[2] ? { hash: m[2] } : {}), line, title: lineText(src, idx) });
  }
  return { found, tags };
}

function litsIn(s: Stripped, from: number, to: number): string[] {
  return s.lits.filter((l) => l.start >= from && l.end <= to && !l.text.includes('[okproof:')).map((l) => l.text);
}

/** The text of the string literal that contains `idx`, or the first literal at or after `from` on the same line. */
function titleLit(s: Stripped, idx: number, lineEnd: number, from: number): string {
  const own = s.lits.find((l) => l.start <= idx && idx <= l.end);
  if (own) return own.text;
  const next = s.lits.find((l) => l.start >= from && l.start < lineEnd);
  return next ? next.text : '';
}

function addId(t: { ids: string[] }, id: string): void {
  if (!t.ids.includes(id)) t.ids.push(id);
}

// ---------------------------------------------------------------------------
// Ruby (RSpec)

const RB_TEST = /^[ \t]*(?:it|specify|example|scenario|xit|fit|xspecify|xexample|fspecify|fexample|its)\b(?![?!:=]|\s*=[^=~>])/;
const RB_SUITE = /^[ \t]*(?:RSpec\.)?(?:describe|context|feature|xdescribe|xcontext|fdescribe|fcontext|shared_examples|shared_examples_for|shared_context)\b(?![?!:=])/;
const RB_ASSERTION =
  /\bexpect(?:_\w+)?\s*(?:[({]|do\b)|\bexpect\s+(?=[\w:@$"'])|\bis_expected\b|\.should(?:_not)?\b|\bshould(?:_not)?\s*[({.]|\bshould(?:_not)?\s+(?=[\w:@$"'=~!])|\b(?:assert|refute)(?:_\w+)?\b(?!\s*[:=][^=~])|\bhave_received\b|\.(?:must|wont)_\w+|\b(?:must|wont)_\w+\b/;
const RB_C = `(?:true|false|nil|-?\\d[\\d_]*(?:\\.\\d+)?|""|'')`;
const RB_TRIVIAL = [
  new RegExp(`\\bexpect\\s*\\(\\s*${RB_C}\\s*\\)\\s*\\.\\s*(?:not_to|to_not|to)\\s*\\(?\\s*(?:(?:eq|eql|equal|be)(?:\\s*\\(\\s*${RB_C}\\s*\\)|\\s+${RB_C})|(?:be_truthy|be_falsey|be_falsy|be_nil)\\b(?:\\s*\\(\\s*\\))?)`),
  new RegExp(`\\bassert\\s*\\(?\\s*(?:true|1)\\s*\\)?(?=\\s*(?:\\n|;|$))`),
  new RegExp(`\\b(?:assert_equal|assert_same|refute_equal)\\s*\\(?\\s*${RB_C}\\s*,\\s*${RB_C}\\s*\\)?`),
  new RegExp(`\\bassert_nil\\s*\\(?\\s*nil\\s*\\)?`),
];

const normalizeStrings = (code: string): string => code.replace(/(["'])[ \t]*\1/g, '$1$1');

function rubyTrivial(code: string): Range[] {
  const norm = normalizeStrings(code); // same length: a blanked string stays its length
  const out: Range[] = [];
  for (const re of RB_TRIVIAL) out.push(...matchRanges(norm, re));
  return out;
}

function indentOf(line: string): number {
  let k = 0;
  while (k < line.length && (line[k] === ' ' || line[k] === '\t')) k++;
  return k;
}

/** Last line (inclusive) of the example or group whose header is on line `h`, and the body lines to judge. */
function rubyExtent(lines: string[], h: number): { end: number; body: string } {
  const head = lines[h]!;
  const base = indentOf(head);
  const doBlock = /\bdo\s*(?:\|[^|]*\|)?\s*$/.test(head);
  const brace = !doBlock && /\{\s*(?:\|[^|]*\|)?\s*$/.test(head);
  if (doBlock || brace) {
    const closer = doBlock ? /^[ \t]*end\b/ : /^[ \t]*\}/;
    let end = lines.length - 1;
    for (let k = h + 1; k < lines.length && k <= h + MAX_BLOCK_LINES; k++) {
      const l = lines[k]!;
      if (l.trim() !== '' && indentOf(l) <= base) {
        end = closer.test(l) ? k : k - 1;
        break;
      }
      if (k === h + MAX_BLOCK_LINES) end = k;
    }
    return { end, body: lines.slice(h + 1, end).join('\n') };
  }
  if (/\bdo\b|\{/.test(head)) return { end: h, body: head };
  return { end: h, body: '' };
}

function analyzeRuby(src: string): OtherFindings {
  const s = stripRuby(src);
  const lineIdx = new Lines(src);
  const lines = s.code.split('\n').map((l) => l.replace(/\r$/, ''));
  const rawLines = src.split('\n');
  const { found, tags } = collectTags(src, lineIdx);
  const out: OtherFindings = { tests: [], tags };
  const byHeader = new Map<number, OtherTest>();
  const ends = new Map<number, number>();

  const headerFor = (idx: number, L: number): number | undefined => {
    const here = lines[L] ?? '';
    if (RB_TEST.test(here) || RB_SUITE.test(here)) return L;
    if (s.mask[idx] === 1) {
      for (let k = L + 1; k < lines.length && k <= L + 6; k++) {
        const l = lines[k]!;
        if (l.trim() === '') continue;
        return RB_TEST.test(l) || RB_SUITE.test(l) ? k : undefined;
      }
      return undefined;
    }
    return undefined;
  };
  const enclosingExample = (L: number): number | undefined => {
    const myIndent = indentOf(rawLines[L] ?? '');
    for (let k = L - 1; k >= 0 && k >= L - MAX_LINES_BACK; k--) {
      const l = lines[k]!;
      if (!RB_TEST.test(l) || indentOf(l) >= myIndent) continue;
      let end = ends.get(k);
      if (end === undefined) {
        end = rubyExtent(lines, k).end;
        ends.set(k, end);
      }
      if (end >= L) return k;
    }
    return undefined;
  };

  for (const t of found) {
    const L = t.line - 1;
    let h = headerFor(t.idx, L);
    if (h === undefined) h = enclosingExample(L);
    if (h === undefined) continue;
    const existing = byHeader.get(h);
    if (existing) {
      addId(existing, t.id);
      continue;
    }
    const ext = rubyExtent(lines, h);
    ends.set(h, ext.end);
    const suite = RB_SUITE.test(lines[h]!);
    const headStart = lineIdx.starts[h]!;
    const headEnd = headStart + lines[h]!.length;
    const lit = titleLit(s, t.idx, headEnd, headStart);
    const bodyFrom = lineIdx.starts[Math.min(h + 1, lineIdx.starts.length - 1)]!;
    const bodyTo = ext.end + 1 < lineIdx.starts.length ? lineIdx.starts[ext.end + 1]! : src.length;
    const judged = judgeBody(ext.body, RB_ASSERTION, rubyTrivial);
    const test: OtherTest = {
      line: t.line,
      title: lineText(src, t.idx),
      ids: [t.id],
      ...judged,
      name: stripTags(lit),
      words: bodyWords(ext.body, litsIn(s, headEnd, Math.max(bodyTo, bodyFrom))),
      ...(suite ? { suite: true } : {}),
    };
    if (test.name === '') test.name = stripTags(test.title);
    byHeader.set(h, test);
    out.tests.push(test);
  }
  // A suite tag with tagged examples inside it: count them (they are tests of their own).
  for (const [h, test] of byHeader) {
    if (!test.suite) continue;
    const end = ends.get(h) ?? h;
    let inner = 0;
    for (const [h2] of byHeader) if (h2 > h && h2 <= end) inner++;
    if (inner > 0) test.inner = inner;
  }
  return out;
}

// ---------------------------------------------------------------------------
// PHP (PHPUnit, Pest)

const PHP_ASSERTION =
  /(?:->|::)\s*assert[A-Za-z_]*\s*\(|(?:->|::)\s*expect[A-Z]\w*\s*\(|\bexpect\s*\(|->\s*expects\s*\(|->\s*shouldReceive\s*\(|\bAssert\s*::|\bassert\s*\(|(?:->|::)\s*fail\s*\(|\bverify\s*\(/;
const PHP_C = `(?:true|false|null|TRUE|FALSE|NULL|-?\\d[\\d_]*(?:\\.\\d+)?|""|'')`;
const PHP_TRIVIAL = [
  new RegExp(`(?:\\$this\\s*->|self\\s*::|static\\s*::|Assert\\s*::)\\s*assert(?:True|False|Null|NotNull|Same|Equals|EqualsCanonicalizing|NotSame|NotEquals|Count|IsNotNull)\\s*\\(\\s*${PHP_C}(?:\\s*,\\s*${PHP_C})*\\s*\\)`),
  new RegExp(`\\bexpect\\s*\\(\\s*${PHP_C}\\s*\\)\\s*->\\s*(?:toBe|toEqual|toBeTrue|toBeFalse|toBeNull|toBeTruthy|toBeFalsy|toBeNumeric|toBeInt)\\s*\\((?:\\s*${PHP_C}\\s*)?\\)`),
];

function phpTrivial(code: string): Range[] {
  const norm = normalizeStrings(code);
  const out: Range[] = [];
  for (const re of PHP_TRIVIAL) out.push(...matchRanges(norm, re));
  return out;
}

interface Container {
  /** Where a tag counts for this test: from its leading comments to the end of its body. */
  from: number;
  to: number;
  bodyFrom: number;
  bodyTo: number;
  name: string;
  suite: boolean;
  /** Tags in a suite count only before its body starts. */
  headerOnly: boolean;
  isTest: boolean;
  shouldPanic?: boolean;
  litTitle?: boolean;
}

/** Start of the region of leading comments and attributes of an item that begins at `at`: just after the previous statement or block boundary, from the next line. */
function regionStart(code: string, at: number, boundary: RegExp): number {
  let k = at - 1;
  while (k >= 0 && !boundary.test(code[k]!)) k--;
  return afterLine(code, k + 1, at);
}

function analyzePhp(src: string): OtherFindings {
  const s = stripPhp(src);
  const code = s.code;
  const lineIdx = new Lines(src);
  const { found, tags } = collectTags(src, lineIdx);
  const out: OtherFindings = { tests: [], tags };
  const boundary = /[;{}]/;
  const cs: Container[] = [];

  const fnRe = /\bfunction\s+&?\s*([A-Za-z_]\w*)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(code)) !== null && cs.length < MAX_CONTAINERS) {
    const name = m[1]!;
    const paren = m.index + m[0].length - 1;
    const pc = matchClose(code, paren);
    if (pc === -1) continue;
    let k = pc + 1;
    while (k < code.length && code[k] !== '{' && code[k] !== ';') k++;
    if (code[k] !== '{') continue; // abstract or interface method: nothing to judge
    const close = matchClose(code, k);
    if (close === -1) continue;
    const from = regionStart(code, m.index, boundary);
    const header = src.slice(from, m.index);
    const isTest = /^test/i.test(name) || /@test\b/.test(header) || /#\[[^\]]*\bTest\s*[\](,]/.test(header);
    cs.push({ from, to: close, bodyFrom: k, bodyTo: close, name, suite: false, headerOnly: false, isTest });
  }
  const classRe = /\b(?:(?:final|abstract|readonly)\s+)*class\s+([A-Za-z_]\w*)/g;
  while ((m = classRe.exec(code)) !== null && cs.length < MAX_CONTAINERS) {
    let k = m.index + m[0].length;
    while (k < code.length && code[k] !== '{' && code[k] !== ';') k++;
    if (code[k] !== '{') continue;
    const close = matchClose(code, k);
    if (close === -1) continue;
    cs.push({ from: regionStart(code, m.index, boundary), to: k, bodyFrom: k, bodyTo: close, name: m[1]!, suite: true, headerOnly: true, isTest: true });
  }
  const pestRe = /(?<![\w$>:])(it|test|describe)\s*\(/g;
  while ((m = pestRe.exec(code)) !== null && cs.length < MAX_CONTAINERS) {
    const paren = m.index + m[0].length - 1;
    const close = matchClose(code, paren);
    if (close === -1) continue;
    cs.push({ from: regionStart(code, m.index, boundary), to: close, bodyFrom: paren, bodyTo: close, name: '', suite: m[1] === 'describe', headerOnly: false, isTest: true, litTitle: true });
  }

  const byContainer = new Map<Container, OtherTest>();
  for (const t of found) {
    let best: Container | undefined;
    for (const c of cs) {
      if (t.idx < c.from || t.idx > c.to) continue;
      if (!best || c.to - c.from < best.to - best.from) best = c;
    }
    if (!best || !best.isTest) continue;
    const existing = byContainer.get(best);
    if (existing) {
      addId(existing, t.id);
      continue;
    }
    const body = code.slice(best.bodyFrom, best.bodyTo + 1);
    const judged = best.suite && best.headerOnly ? ({ weak: false, trivial: false } as Judged) : judgeBody(body, PHP_ASSERTION, phpTrivial);
    const lit = best.litTitle ? (s.lits.find((l) => l.start >= best!.bodyFrom && l.start <= best!.bodyTo) ?? { text: '' }).text : '';
    const test: OtherTest = {
      line: t.line,
      title: lineText(src, t.idx),
      ids: [t.id],
      ...judged,
      name: stripTags(best.litTitle ? lit : best.name),
      words: bodyWords(body, litsIn(s, best.bodyFrom, best.bodyTo)),
      ...(best.suite ? { suite: true } : {}),
    };
    if (test.name === '') test.name = stripTags(test.title);
    byContainer.set(best, test);
    out.tests.push(test);
  }
  for (const [c, test] of byContainer) {
    if (!c.suite) continue;
    let inner = 0;
    for (const [c2] of byContainer) if (c2 !== c && !c2.suite && c2.from >= c.bodyFrom && c2.to <= c.bodyTo) inner++;
    for (const [c2] of byContainer) if (c2 !== c && c2.suite && c2.from > c.bodyFrom && c2.to <= c.bodyTo) inner++;
    if (inner > 0) test.inner = inner;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rust

const RUST_ASSERTION = /\b(?:debug_|prop_)?assert\w*!|\bpanic!|\.assert\w*\s*\(|\bexpect!\s*[[({]|\bexpect_that!|\bverify_that!/;
const RUST_TEST_ATTR = /^\s*(?:\w+::)*(?:test|rstest|test_case|quickcheck|proptest|wasm_bindgen_test)\b(?!\s*=)/;

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text[k]!;
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      parts.push(text.slice(from, k));
      from = k + 1;
    }
  }
  parts.push(text.slice(from));
  return parts;
}

function rustConst(expr: string): boolean {
  const e = expr
    .replace(/"[^"\n]*"|'[^'\n]*'/g, '1')
    .replace(/(\d)(?:_?(?:[ui](?:8|16|32|64|128|size)|f32|f64))\b/g, '$1')
    .trim();
  const cmp = /^(.*?)(==|!=|<=|>=|<|>)(.*)$/s.exec(e);
  return cmp ? isConstantExpr(cmp[1]!) && isConstantExpr(cmp[3]!) : isConstantExpr(e);
}

function rustTrivial(code: string): Range[] {
  const out: Range[] = [];
  const re = /\b(?:debug_)?assert(_eq|_ne)?!\s*([([{])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null && out.length < 2000) {
    const open = m.index + m[0].length - 1;
    const close = matchClose(code, open);
    if (close === -1) continue;
    const args = splitTopLevel(code.slice(open + 1, close));
    const trivial = m[1] ? args.length >= 2 && rustConst(args[0]!) && rustConst(args[1]!) : args.length >= 1 && rustConst(args[0]!);
    if (trivial) out.push([m.index, close + 1]);
    re.lastIndex = close + 1;
  }
  return out;
}

function analyzeRust(src: string): OtherFindings {
  const s = stripRust(src);
  const code = s.code;
  const lineIdx = new Lines(src);
  const { found, tags } = collectTags(src, lineIdx);
  const out: OtherFindings = { tests: [], tags };
  const cs: Container[] = [];
  const fnRe = /\bfn\s+([A-Za-z_]\w*)/g;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(code)) !== null && cs.length < MAX_CONTAINERS) {
    if (isIdent(code[m.index - 1])) continue;
    // Walk back over modifiers and attributes.
    let k = m.index - 1;
    let first = m.index;
    let isTest = false;
    let shouldPanic = false;
    for (let guard = 0; guard < 200; guard++) {
      while (k >= 0 && /\s/.test(code[k]!)) k--;
      const tail = code.slice(Math.max(0, k - 40), k + 1);
      const mod = /(?:\bpub\s*\([^)]*\)|\b(?:pub|async|unsafe|const|extern))\s*$/.exec(tail);
      if (mod) {
        k -= mod[0].length;
        first = k + 1;
        continue;
      }
      if (code[k] === ']') {
        let depth = 0;
        let o = k;
        for (; o >= 0; o--) {
          if (code[o] === ']') depth++;
          else if (code[o] === '[' && --depth === 0) break;
        }
        if (o <= 0 || code[o - 1] !== '#') break;
        const attr = src.slice(o + 1, k);
        if (RUST_TEST_ATTR.test(attr)) isTest = true;
        if (/^\s*should_panic\b/.test(attr)) shouldPanic = true;
        k = o - 2;
        first = o - 1;
        continue;
      }
      break;
    }
    if (!isTest) continue;
    let b = m.index + m[0].length;
    while (b < code.length && code[b] !== '{' && code[b] !== ';') b++;
    if (code[b] !== '{') continue;
    const close = matchClose(code, b);
    if (close === -1) continue;
    let rs = first - 1;
    while (rs >= 0 && /\s/.test(code[rs]!)) rs--;
    cs.push({ from: afterLine(code, rs + 1, first), to: close, bodyFrom: b, bodyTo: close, name: m[1]!, suite: false, headerOnly: false, isTest: true, shouldPanic });
  }
  const byContainer = new Map<Container, OtherTest>();
  for (const t of found) {
    let best: Container | undefined;
    for (const c of cs) {
      if (t.idx < c.from || t.idx > c.to) continue;
      if (!best || c.to - c.from < best.to - best.from) best = c;
    }
    if (!best) continue;
    const existing = byContainer.get(best);
    if (existing) {
      addId(existing, t.id);
      continue;
    }
    const body = code.slice(best.bodyFrom, best.bodyTo + 1);
    const judged = best.shouldPanic ? ({ weak: false, trivial: false } as Judged) : judgeBody(body, RUST_ASSERTION, rustTrivial);
    const test: OtherTest = {
      line: t.line,
      title: lineText(src, t.idx),
      ids: [t.id],
      ...judged,
      name: best.name,
      words: bodyWords(body, litsIn(s, best.bodyFrom, best.bodyTo)),
    };
    byContainer.set(best, test);
    out.tests.push(test);
  }
  return out;
}

// ---------------------------------------------------------------------------

/** Scan the source of a Ruby, PHP or Rust test file. */
export function analyzeOther(src: string, lang: OtherLang): OtherFindings {
  switch (lang) {
    case 'ruby':
      return analyzeRuby(src);
    case 'php':
      return analyzePhp(src);
    case 'rust':
      return analyzeRust(src);
  }
}
