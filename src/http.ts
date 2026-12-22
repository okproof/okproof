// Requests to the GitHub API: every call has a timeout, and a request GitHub refused for load is tried once more.
// A hung connection would otherwise hold a CI job until the runner's own limit (six hours by default).
import { setTimeout as sleep } from 'node:timers/promises';

const DEFAULT_TIMEOUT_SECONDS = 30;
/** The longest wait okproof honours from a retry-after header before giving up on the retry. */
const MAX_RETRY_WAIT_MS = 10_000;
const DEFAULT_RETRY_WAIT_MS = 500;

/** Seconds a single request may take: OKPROOF_HTTP_TIMEOUT (1 to 600), else 30. */
export function httpTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.OKPROOF_HTTP_TIMEOUT?.trim() ?? '';
  const n = /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
  return (n >= 1 && n <= 600 ? n : DEFAULT_TIMEOUT_SECONDS) * 1000;
}

function retryWaitMs(res: Response): number | undefined {
  const after = res.headers.get('retry-after');
  if (after === null) return undefined;
  const s = /^\d{1,6}$/.test(after.trim()) ? Number(after.trim()) : NaN;
  return Number.isFinite(s) ? s * 1000 : undefined;
}

/**
 * Wraps a fetch so each request times out and is retried at most once when GitHub asked for that: a 429, or a 403
 * with retry-after (the secondary rate limit). A GET is also retried after a 5xx or a network error. A POST or PATCH
 * is not retried after a 5xx, since the first attempt may have been applied and a second would post twice.
 */
export function resilientFetch(fetchImpl: typeof fetch, env: NodeJS.ProcessEnv = process.env): typeof fetch {
  const timeout = httpTimeoutMs(env);
  return async (input, init = {}) => {
    const attempt = () => fetchImpl(input, init.signal ? init : { ...init, signal: AbortSignal.timeout(timeout) });
    const idempotent = (init.method ?? 'GET').toUpperCase() === 'GET';
    let res: Response;
    try {
      res = await attempt();
    } catch (e) {
      if (!idempotent || (e as Error)?.name === 'TimeoutError') throw e;
      await sleep(DEFAULT_RETRY_WAIT_MS);
      return attempt();
    }
    const wait = retryWaitMs(res);
    const limited = res.status === 429 || (res.status === 403 && wait !== undefined);
    if (!limited && !(idempotent && res.status >= 500)) return res;
    const ms = wait ?? DEFAULT_RETRY_WAIT_MS;
    if (ms > MAX_RETRY_WAIT_MS) return res;
    await sleep(ms);
    return attempt();
  };
}
