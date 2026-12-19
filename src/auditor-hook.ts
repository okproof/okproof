// The core's only hook for the optional semantic auditor (packages/semantic-auditor): a reader for
// `<proof dir>/audit-<issue>.json`, a file the auditor writes. The advice is advisory. Nothing here, and nothing in the
// gate, uses it to change a verdict or the gate result; a caller may show it next to a criterion, labelled advisory.
import { join } from 'node:path';
import { readJsonFileSafe } from './proof.js';

export type AuditStance = 'agrees' | 'doubtful' | 'cannot-tell';

export interface AuditAdvice {
  criterionId: string;
  stance: AuditStance;
  reason: string;
}

const STANCES: readonly string[] = ['agrees', 'doubtful', 'cannot-tell'];

/** Advice from a file's text. Entries of the wrong shape are dropped; reasons are cut to 300 characters. Never throws. */
export function parseAuditAdvice(text: string): AuditAdvice[] {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return [];
  }
  const list = (doc as { advice?: unknown } | null)?.advice;
  if (!Array.isArray(list)) return [];
  const out: AuditAdvice[] = [];
  for (const a of list) {
    const o = a as Partial<AuditAdvice> | null;
    if (o && typeof o.criterionId === 'string' && typeof o.reason === 'string' && typeof o.stance === 'string' && STANCES.includes(o.stance)) {
      out.push({ criterionId: o.criterionId, stance: o.stance as AuditStance, reason: o.reason.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 300) });
    }
  }
  return out;
}

/** The advice for an issue, or an empty list when there is no file. */
export async function readAuditAdvice(dir: string, issue: string): Promise<AuditAdvice[]> {
  if (!/^[\w-]+$/.test(issue)) return [];
  try {
    const r = await readJsonFileSafe(join(dir, `audit-${issue}.json`));
    return 'text' in r ? parseAuditAdvice(r.text) : [];
  } catch {
    return []; // no file (the normal case) or unreadable: no advice
  }
}
