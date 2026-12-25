// The one place small git and path helpers live: running git with an argument array (never a shell), turning a path
// into forward slashes, and refusing a ref that git could read as an option. Used by the gate, the guards, the
// verify-findings checker and the MCP server (which uses the async form so it never blocks the stdio loop).
import { execFile, spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { isAbsolute, parse } from 'node:path';

/** Backslashes to forward slashes. */
export const toPosix = (p: string): string => p.replace(/\\/g, '/');

/** Resolve a full existing local path, without probing foreign drive or UNC paths from reports. */
export function existingLocalRealpath(path: string, reference: string): string | undefined {
  if (!isAbsolute(path) || /^(?:\\\\|\/\/)/.test(path)) return undefined;
  if (process.platform === 'win32' && toPosix(parse(path).root).toLowerCase() !== toPosix(parse(reference).root).toLowerCase()) return undefined;
  try { return realpathSync.native(path); } catch { return undefined; }
}

/** A ref or revision goes into git: refuse empty, option-looking, or NUL/CR/LF-carrying names. */
export function isSafeRef(ref: string): boolean {
  return ref !== '' && !ref.startsWith('-') && !/[\0\r\n]/.test(ref);
}

/** Throws a plain message for a ref git could read as an option (for example --output=<file>). `what` names it in the message. */
export function assertSafeRef(ref: string, what = 'base ref'): void {
  if (!isSafeRef(ref)) throw new Error(`Invalid ${what} "${ref.slice(0, 40)}": give a branch, tag or commit, for example origin/main.`);
}

export interface GitResult {
  ok: boolean;
  out: string;
}

const MAX_BUFFER = 64 * 1024 * 1024;
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0' };

/** How long one git command may run: OKPROOF_GIT_TIMEOUT seconds (1 to 86400), else 600. A hung git (a held lock, a filter, a partial-clone fetch) then fails the run instead of holding it. */
export function gitTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.OKPROOF_GIT_TIMEOUT?.trim() ?? '';
  const n = /^\d{1,5}$/.test(raw) ? Number(raw) : NaN;
  return (n >= 1 && n <= 86_400 ? n : 600) * 1000;
}

/** Runs git and returns its output; never throws. */
export function gitTry(cwd: string, args: string[], timeoutMs?: number): GitResult {
  try {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER, env: GIT_ENV, timeout: timeoutMs ?? gitTimeoutMs() });
    return { ok: r.status === 0, out: r.stdout ?? '' };
  } catch {
    return { ok: false, out: '' };
  }
}

/** The same, without blocking the event loop. */
export function gitAsync(cwd: string, args: string[], timeoutMs?: number): Promise<GitResult> {
  return new Promise((done) => {
    try {
      execFile('git', args, { cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER, env: GIT_ENV, timeout: timeoutMs ?? gitTimeoutMs() }, (err, stdout) => done({ ok: err === null, out: typeof stdout === 'string' ? stdout : '' }));
    } catch {
      done({ ok: false, out: '' });
    }
  });
}

/** Runs git and returns its output; throws with git's own message on failure. */
export function gitText(args: string[], cwd: string): string {
  const timeout = gitTimeoutMs();
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: GIT_ENV, timeout });
  if ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') {
    throw new Error(`git ${args.find((a) => !a.startsWith('-')) ?? ''} did not finish within ${timeout / 1000}s; raise OKPROOF_GIT_TIMEOUT if the repository is very large.`);
  }
  if (r.error) throw new Error(`Could not run git: ${r.error.message}`);
  if (r.status !== 0) {
    const sub = args.find((a) => !a.startsWith('-')) ?? 'git';
    throw new Error(`git ${sub} failed: ${(r.stderr || r.stdout || `exit ${r.status}`).trim()}`);
  }
  return r.stdout;
}

/**
 * Reads many blobs (`<rev>:<path>`) with one `git cat-file --batch` instead of one git process per file. A spec git cannot
 * find, or a blob larger than `maxBytes`, maps to undefined. A spec with a line break cannot go through the batch protocol
 * and is read on its own.
 */
export function gitBlobs(cwd: string, specs: string[], maxBytes: number): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  const batch = specs.filter((s) => !/[\r\n]/.test(s));
  for (const s of specs) {
    if (/[\r\n]/.test(s)) {
      const size = gitTry(cwd, ['cat-file', '-s', s]);
      const blob = size.ok && Number(size.out) <= maxBytes ? gitTry(cwd, ['cat-file', 'blob', s]) : undefined;
      out.set(s, blob?.ok ? blob.out : undefined);
    }
  }
  if (batch.length === 0) return out;
  let raw: Buffer;
  try {
    const r = spawnSync('git', ['cat-file', '--batch'], { cwd, input: batch.join('\n') + '\n', maxBuffer: 1024 * 1024 * 1024, env: GIT_ENV, timeout: gitTimeoutMs() });
    if (r.status !== 0 || !r.stdout) {
      for (const s of batch) out.set(s, undefined);
      return out;
    }
    raw = r.stdout as Buffer;
  } catch {
    for (const s of batch) out.set(s, undefined);
    return out;
  }
  let pos = 0;
  for (const spec of batch) {
    const nl = raw.indexOf(10, pos);
    if (nl < 0) {
      out.set(spec, undefined);
      continue;
    }
    const header = raw.subarray(pos, nl).toString('utf8');
    pos = nl + 1;
    const m = /^[0-9a-f]{40,64} (\w+) (\d+)$/.exec(header);
    if (!m) {
      out.set(spec, undefined); // "<spec> missing" or "ambiguous"
      continue;
    }
    const size = Number(m[2]);
    const body = raw.subarray(pos, pos + size);
    pos += size + 1; // the content is followed by a newline
    out.set(spec, m[1] === 'blob' && size <= maxBytes ? body.toString('utf8') : undefined);
  }
  return out;
}
