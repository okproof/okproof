// Tests that claim many criteria at once. One weak test tagged with five ids "proves" five criteria; the gate only
// stops that when a limit is set (--max-claims / OKPROOF_MAX_CLAIMS), but the report and the PR comment always show
// such tests so a reviewer sees them.
import { claimedCriteria } from './proof.js';
import type { Ledger } from './ledger.js';

/** A test claiming more than this many criteria is always shown. */
export const WIDE_CLAIM_NOTE_ABOVE = 2;

export interface WideClaim {
  title: string;
  ids: string[];
}

/** Distinct test titles in the ledgers that claim more than `above` criteria, most claims first. */
export function wideClaims(ledgers: Ledger[], above = WIDE_CLAIM_NOTE_ABOVE): WideClaim[] {
  const seen = new Map<string, string[]>();
  for (const l of ledgers) {
    for (const e of l.entries) {
      for (const t of e.tests ?? []) {
        if (seen.has(t.title)) continue;
        seen.set(t.title, [...new Set(claimedCriteria(t.title))]);
      }
    }
  }
  return [...seen.entries()]
    .filter(([, ids]) => ids.length > above)
    .map(([title, ids]) => ({ title, ids }))
    .sort((a, b) => b.ids.length - a.ids.length || a.title.localeCompare(b.title));
}

/** One line per wide claim, for notes: `'<title>' claims N criteria (a, b, c)`. */
export function wideClaimLines(claims: WideClaim[]): string[] {
  return claims.map((c) => `'${c.title.replace(/[\r\n]+/g, ' ')}' claims ${c.ids.length} criteria (${c.ids.join(', ')})`);
}
