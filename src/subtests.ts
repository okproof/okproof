// Nested tests. Runners report a subtest as its own entry named "Parent > child" (or "Parent/child"), or as a
// test inside a suite named for the parent. A tag on the parent claims the criterion for the parent entry only:
// the subtests are separate entries, they can fail while the parent is reported as passed, and nothing says which
// of them were meant to prove the criterion. This module finds those parents so the gate can say so, and lets
// `--tag-scope suite` hand the parent's tags down to the subtests.
import { claimedCriteria } from './proof.js';
import type { TestOutcome } from './ledger.js';

const TAG_TEXT = /\s*\[okproof:[\w-]+\.[a-z0-9-]+(?:#[0-9a-f]{4})?\]/g;
const SEPARATORS = [' > ', '/'];

/** The title without its tags, whitespace collapsed. */
export function bareTitle(title: string): string {
  return title.replace(TAG_TEXT, '').replace(/\s+/g, ' ').trim();
}

export interface NestedTag {
  /** The tagged parent entry. */
  parent: TestOutcome;
  /** Criterion ids the parent claims. */
  ids: string[];
  /** Subtests of the parent, whether or not they carry the tag. */
  children: TestOutcome[];
  /** The ones that do not claim every id of the parent. */
  untagged: TestOutcome[];
}

/** Parent candidates an entry can have: every proper prefix of its title at a separator, and each suite name. */
function ancestors(o: TestOutcome): string[] {
  const own = bareTitle(o.title);
  const out: string[] = [];
  for (const sep of SEPARATORS) {
    let at = own.indexOf(sep);
    while (at > 0) {
      out.push(own.slice(0, at));
      at = own.indexOf(sep, at + sep.length);
    }
  }
  if (o.suite) for (const s of o.suite.split(' > ')) if (s !== '') out.push(bareTitle(s));
  return out;
}

const sameFile = (a: TestOutcome, b: TestOutcome): boolean => a.file === undefined || b.file === undefined || a.file === b.file;

/** Tagged entries that have subtests among `outcomes`. */
export function nestedTags(outcomes: TestOutcome[]): NestedTag[] {
  const tagged = new Map<string, TestOutcome[]>();
  for (const o of outcomes) {
    if (claimedCriteria(o.title).length === 0) continue;
    const k = bareTitle(o.title);
    if (k === '') continue;
    const list = tagged.get(k);
    if (list) list.push(o);
    else tagged.set(k, [o]);
  }
  if (tagged.size === 0) return [];
  const kids = new Map<TestOutcome, Set<TestOutcome>>();
  for (const o of outcomes) {
    for (const a of new Set(ancestors(o))) {
      for (const p of tagged.get(a) ?? []) {
        if (p === o || !sameFile(p, o)) continue;
        const s = kids.get(p) ?? new Set<TestOutcome>();
        s.add(o);
        kids.set(p, s);
      }
    }
  }
  const out: NestedTag[] = [];
  for (const [parent, set] of kids) {
    const ids = [...new Set(claimedCriteria(parent.title))];
    const children = [...set];
    const untagged = children.filter((c) => {
      const mine = claimedCriteria(c.title);
      return !ids.every((id) => mine.includes(id));
    });
    out.push({ parent, ids, children, untagged });
  }
  return out;
}

/** One line per tagged parent whose subtests do not carry its tag. */
export function nestedTagLines(outcomes: TestOutcome[], scope: 'test' | 'suite' = 'test'): string[] {
  const lines: string[] = [];
  for (const n of nestedTags(outcomes)) {
    if (n.untagged.length === 0) continue;
    const names = n.untagged.slice(0, 5).map((c) => `"${c.title}"`).join(', ') + (n.untagged.length > 5 ? `, and ${n.untagged.length - 5} more` : '');
    const failed = n.untagged.filter((c) => c.status === 'failed');
    const tags = n.ids.map((id) => `[okproof:${id}]`).join(' ');
    lines.push(
      `okproof: ${tags} is on "${bareTitle(n.parent.title)}", which has ${n.untagged.length} nested subtest${n.untagged.length === 1 ? '' : 's'} without the tag: ${names}. ` +
        `Only the parent entry counts as proof${failed.length > 0 && n.parent.status !== 'failed' ? `; ${failed.length} subtest${failed.length === 1 ? ' failed' : 's failed'} while the parent is reported as ${n.parent.status}` : ''}. ` +
        (scope === 'suite' ? 'The subtests inherited the tag (--tag-scope suite).' : 'Tag each subtest, or use --tag-scope suite so subtests inherit the parent tag.'),
    );
  }
  return lines;
}

/** `--tag-scope suite`: a subtest entry also claims what its parent entry claims. Pure. */
export function inheritParentTags(outcomes: TestOutcome[]): TestOutcome[] {
  const extra = new Map<TestOutcome, string[]>();
  for (const n of nestedTags(outcomes)) {
    for (const c of n.untagged) {
      const have = new Set([...claimedCriteria(c.title), ...(extra.get(c) ?? [])]);
      const add = n.ids.filter((id) => !have.has(id));
      if (add.length > 0) extra.set(c, [...(extra.get(c) ?? []), ...add]);
    }
  }
  if (extra.size === 0) return outcomes;
  return outcomes.map((o) => {
    const add = extra.get(o);
    return add ? { ...o, title: `${o.title} ${add.map((id) => `[okproof:${id}]`).join(' ')}` } : o;
  });
}
