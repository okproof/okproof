// The one place small git and path helpers live: running git with an argument array (never a shell), turning a path
// into forward slashes, and refusing a ref that git could read as an option. Used by the gate, the guards, the
// verify-findings checker and the MCP server (which uses the async form so it never blocks the stdio loop).
import { execFile, spawnSync } from 'node:child_process';

/** Backslashes to forward slashes. */
export const toPosix = (p: string): string => p.replace(/\\/g, '/');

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

/** Runs git and returns its output; never throws. */
export function gitTry(cwd: string, args: string[], timeoutMs?: number): GitResult {
  try {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER, env: GIT_ENV, ...(timeoutMs ? { timeout: timeoutMs } : {}) });
    return { ok: r.status === 0, out: r.stdout ?? '' };
  } catch {
    return { ok: false, out: '' };
  }
}

/** The same, without blocking the event loop. */
export function gitAsync(cwd: string, args: string[], timeoutMs?: number): Promise<GitResult> {
  return new Promise((done) => {
    try {
      execFile('git', args, { cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER, env: GIT_ENV, ...(timeoutMs ? { timeout: timeoutMs } : {}) }, (err, stdout) => done({ ok: err === null, out: typeof stdout === 'string' ? stdout : '' }));
    } catch {
      done({ ok: false, out: '' });
    }
  });
}

/** Runs git and returns its output; throws with git's own message on failure. */
export function gitText(args: string[], cwd: string): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: GIT_ENV });
  if (r.error) throw new Error(`Could not run git: ${r.error.message}`);
  if (r.status !== 0) {
    const sub = args.find((a) => !a.startsWith('-')) ?? 'git';
    throw new Error(`git ${sub} failed: ${(r.stderr || r.stdout || `exit ${r.status}`).trim()}`);
  }
  return r.stdout;
}
