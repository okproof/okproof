// Stable criterion ids as the default (docs/stable-ids.md, docs/stable-ids-default.md).
//
//   slugFor(text, taken)         a readable, unique {#slug} for a criterion text
//   addStableIds(source)         rewrites a proof file so every positional criterion gets a {#slug}
//   migrateStableIds(...)        okproof migrate-ids: the same for a folder, plus the test tags that named the old ids
//   positionalIdWarnings(...)    gate: a proof file the pull request changed that still uses positional ids
import { readFile, readdir } from 'node:fs/promises';
import { safeWriteFile } from './safe-write.js';
import { join, resolve } from 'node:path';
import { matchItem, parseProof, splitCriterionFlags, formatCriterionFlags, type ProofFile } from './proof.js';
import { discoverTestFiles } from './lint.js';
import { readBaseProofs, readHeadProofs } from './criteria-diff.js';

const MAX_SLUG = 40;
const MAX_WORDS = 5;
const FILLER = new Set(['a', 'an', 'the', 'can', 'is', 'are', 'be', 'to', 'of', 'and', 'or', 'on', 'in', 'for', 'with', 'user', 'users']);

/** A slug for the criterion text: lower-case a-z0-9 words joined by "-", at least one letter, unique among `taken` (which it extends). */
export function slugFor(text: string, taken: Set<string>): string {
  const ascii = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
  const all = ascii.split(/[^a-z0-9]+/).filter((w) => w !== '');
  const meaningful = all.filter((w) => !FILLER.has(w));
  const words = (meaningful.length >= 2 ? meaningful : all).slice(0, MAX_WORDS);
  let base = words.join('-').slice(0, MAX_SLUG).replace(/-+$/, '');
  if (!/[a-z]/.test(base)) base = base === '' ? 'criterion' : `c-${base}`;
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  taken.add(slug);
  return slug;
}

export interface IdRewrite {
  /** Positional id, such as "142.3". */
  from: string;
  /** Stable id, such as "142.sign-out". */
  to: string;
}

/** Adds a {#slug} to every criterion line of a proof file that has none. Existing ids, levels and flags are kept. */
export function addStableIds(source: string): { text: string; rewrites: IdRewrite[] } {
  const proof = parseProof(source);
  const taken = new Set<string>(proof.criteria.flatMap((c) => (c.stableId ? [c.stableId] : [])));
  const lines = source.split('\n');
  const rewrites: IdRewrite[] = [];
  let fence: string | undefined;
  let index = 0;
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]!;
    const t = line.trimStart();
    const m = /^(`{3,}|~{3,})/.exec(t);
    if (fence !== undefined) {
      if (m && m[1]![0] === fence && t.trim() === m[1]) fence = undefined;
      continue;
    }
    if (m) {
      fence = m[1]![0];
      continue;
    }
    const item = matchItem(line.replace(/\r$/, ''));
    if (item === undefined) continue;
    index++;
    const flags = splitCriterionFlags(item);
    if (flags.id !== undefined) continue;
    // The item text starts where matchItem found it; replace that suffix.
    const at = line.lastIndexOf(item);
    if (at < 0) continue;
    const slug = slugFor(flags.text, taken);
    const prefix = formatCriterionFlags({ id: slug, level: flags.level, pre: flags.pre });
    lines[n] = `${line.slice(0, at)}${prefix}${flags.text}${line.endsWith('\r') ? '\r' : ''}`;
    rewrites.push({ from: `${proof.issue}.${index}`, to: `${proof.issue}.${slug}` });
  }
  const text = lines.join('\n');
  parseProof(text);
  return { text, rewrites };
}

/** Rewrites `[okproof:<from>` and `[okproof:<from>#hash]` tags in a source text. Returns the text and the number of tags changed. */
export function retag(source: string, rewrites: IdRewrite[]): { text: string; changed: number } {
  const map = new Map(rewrites.map((r) => [r.from, r.to]));
  let changed = 0;
  const text = source.replace(/\[okproof:([\w-]+\.[a-z0-9-]+)(?=[\]#])/g, (whole, id: string) => {
    const to = map.get(id);
    if (to === undefined) return whole;
    changed++;
    return `[okproof:${to}`;
  });
  return { text, changed };
}

export interface MigrateOptions {
  dir?: string;
  /** Project root whose test files are retagged. Default ".". */
  root?: string;
  /** Tests path or glob, as for okproof lint. Default: everything lint scans. */
  tests?: string;
  /** Report only; write nothing. */
  dryRun?: boolean;
}

export interface MigrateResult {
  files: { file: string; rewrites: IdRewrite[] }[];
  retagged: { file: string; tags: number }[];
  lines: string[];
}

/** okproof migrate-ids: gives every positional criterion in a proof folder a stable id and rewrites the matching test tags. */
export async function migrateStableIds(opts: MigrateOptions = {}): Promise<MigrateResult> {
  const dir = opts.dir ?? '.okproof';
  const root = resolve(opts.root ?? '.');
  const names = (await readdir(dir)).filter((n) => n.endsWith('.md') && !n.startsWith('ledger-')).sort();
  const result: MigrateResult = { files: [], retagged: [], lines: [] };
  const all: IdRewrite[] = [];
  for (const n of names) {
    const path = join(dir, n);
    let src: string;
    try {
      src = await readFile(path, 'utf8');
      parseProof(src);
    } catch {
      continue;
    }
    const { text, rewrites } = addStableIds(src);
    if (rewrites.length === 0) continue;
    if (!opts.dryRun) await safeWriteFile(path, text);
    result.files.push({ file: path, rewrites });
    all.push(...rewrites);
    for (const r of rewrites) result.lines.push(`  ${r.from} -> ${r.to}`);
  }
  if (all.length > 0) {
    const { files } = await discoverTestFiles(root, opts.tests);
    for (const f of files) {
      let src: string;
      try {
        src = await readFile(f, 'utf8');
      } catch {
        continue;
      }
      const { text, changed } = retag(src, all);
      if (changed === 0) continue;
      if (!opts.dryRun) await safeWriteFile(f, text, { root });
      result.retagged.push({ file: f, tags: changed });
      result.lines.push(`  retagged ${changed} tag(s) in ${f}`);
    }
  }
  return result;
}

/** CLI entry for `okproof migrate-ids [dir] [--tests <path|glob>] [--dry-run]`. */
export async function runMigrateIds(list: string[]): Promise<number> {
  let dir: string | undefined;
  let tests: string | undefined;
  let dryRun = false;
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    if (a === '--dry-run') dryRun = true;
    else if (a === '--tests') tests = list[++i];
    else if (a.startsWith('--tests=')) tests = a.slice('--tests='.length);
    else if (a.startsWith('--')) {
      console.error(`Unknown option ${a}. Usage: okproof migrate-ids [dir] [--tests <path|glob>] [--dry-run]`);
      return 2;
    } else dir = a;
  }
  let r: MigrateResult;
  try {
    r = await migrateStableIds({ dir, tests, dryRun });
  } catch (e) {
    console.error(`migrate-ids: ${(e as Error).message}`);
    return 2;
  }
  if (r.files.length === 0) console.log('Every criterion already has a stable id.');
  else {
    console.log(`${dryRun ? 'Would give' : 'Gave'} ${r.files.reduce((s, f) => s + f.rewrites.length, 0)} criteria a stable id:`);
    for (const l of r.lines) console.log(l);
    if (!dryRun) console.log('Review the diff, commit it, and let a code owner approve the proof file change.');
  }
  return 0;
}

/** Positional ids still used by a proof file (those without a {#id}). */
export function positionalCriteria(p: ProofFile): string[] {
  return p.criteria.filter((c) => c.stableId === undefined).map((c) => c.id);
}

/** Gate: proof files that differ from the base and still have positional criteria. One message per file. */
export async function positionalIdWarnings(root: string, dirRel: string, baseSha: string, dir: string): Promise<string[]> {
  const base = readBaseProofs(root, dirRel, baseSha);
  const head = await readHeadProofs(resolve(dir));
  const out: string[] = [];
  for (const [issue, p] of [...head.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const pos = positionalCriteria(p);
    if (pos.length === 0) continue;
    const b = base.get(issue);
    const same = b !== undefined && JSON.stringify(b.criteria.map((c) => [c.id, c.text])) === JSON.stringify(p.criteria.map((c) => [c.id, c.text]));
    if (same) continue;
    out.push(`#${issue}: proof file changed and ${pos.length} criterion/criteria still use positional ids (${pos.slice(0, 3).join(', ')}${pos.length > 3 ? ', ...' : ''}); an inserted or removed line would re-point their tags. Run okproof migrate-ids.`);
  }
  return out;
}
