// The live replay step of `okproof harden`: run the repro against the running app and refuse to harden it unless the
// bug is gone. The replay driver is injectable so the step is testable without a browser; the default drives Chrome
// through the okproof driver, exactly like `okproof verify --replay-only`.
import { findingKey } from './verify/detectors.js';
import { freshReplay } from './verify/run.js';
import { validateBaseUrl } from './verify/safety.js';
import type { ReplayResult } from './verify/replay.js';
import type { ReproFile } from './verify/types.js';

/** Replays a repro's actions against a base URL and returns the replay result. */
export type ReplayDriver = (repro: ReproFile, o: { baseUrl: string; chrome?: string }) => Promise<ReplayResult>;

/** The default driver: a fresh Chrome through the okproof driver. */
export const chromeReplayDriver: ReplayDriver = async (repro, o) => (await freshReplay(repro.actions, { baseUrl: o.baseUrl, chrome: o.chrome, checkLinks: repro.checkLinks })).result;

export interface LiveReplayVerdict {
  /** True when the recorded bug still shows. */
  reproduced: boolean;
  aborted: boolean;
  refused: boolean;
  lines: string[];
}

/** Judges a replay result the way `verify --replay-only` does: an assertion that fails again, or a detector that fires again. */
export function judgeReplay(repro: ReproFile, result: ReplayResult): LiveReplayVerdict {
  const seen = new Set(result.findings.map(findingKey));
  const lines: string[] = [];
  let reproduced = false;
  for (const v of repro.violations) {
    const again = result.assertionFailed.get(v.assertIndex) === true;
    reproduced ||= again;
    lines.push(`${again ? 'still failing' : 'no longer failing'}: ${v.title}`);
  }
  for (const d of repro.detectors) {
    const again = seen.has(findingKey(d));
    reproduced ||= again;
    lines.push(`${again ? 'still detected' : 'no longer detected'}: ${d.title}`);
  }
  if (result.abortedAt !== undefined) lines.push(`replay stopped at step ${result.abortedAt + 1}: ${result.abortReason}`);
  return { reproduced, aborted: result.abortedAt !== undefined, refused: result.refusedOrigin === true, lines };
}

/**
 * Runs the replay and returns why the repro must not be hardened, or undefined when it ran to the end and the bug is gone.
 * The base URL is `url` when given (any http or https host); otherwise it comes from the repro file, which is only
 * trusted for a public host (the same rule as `verify --replay-only`).
 */
export async function liveReplayRefusal(repro: ReproFile, o: { url?: string; chrome?: string; driver?: ReplayDriver; log?: (line: string) => void }): Promise<string | undefined> {
  if (o.url !== undefined) validateBaseUrl(o.url, { label: '--url' });
  else validateBaseUrl(String(repro.baseUrl), { fromRepro: true, label: 'the repro baseUrl' });
  const baseUrl = o.url ?? repro.baseUrl;
  const verdict = judgeReplay(repro, await (o.driver ?? chromeReplayDriver)(repro, { baseUrl, chrome: o.chrome }));
  for (const l of verdict.lines) o.log?.(`  ${l}`);
  if (verdict.refused) return 'the replay tried to leave the app origin';
  if (verdict.aborted) return 'the replay did not complete';
  if (verdict.reproduced) return 'the replay still reproduces the bug';
  return undefined;
}
