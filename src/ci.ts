// Which CI system is running okproof, and the identity of the run. The evidence code asks this module instead of reading
// a provider's variables itself, so supporting another CI system means adding a provider here, not editing the domain.
// Only GitHub Actions is recognised today: evidence is bound to a run only where the run's identity can be trusted
// (docs/trust.md), and each new provider needs that reviewed on its own.

/** The run that is reading or writing evidence. */
export interface CiRun {
  provider: string;
  runId: string;
  runAttempt: string;
  /** owner/name, or the provider's project path. */
  repository: string;
  /** The commit the run is for. */
  sha: string;
}

export interface CiProvider {
  name: string;
  /** True when `env` is this provider's job environment. */
  detect(env: NodeJS.ProcessEnv): boolean;
  /** The run identity from `env`; fields the environment does not set are empty strings. */
  run(env: NodeJS.ProcessEnv): CiRun;
}

export const githubActions: CiProvider = {
  name: 'github-actions',
  detect: (env) => env.GITHUB_ACTIONS === 'true',
  run: (env) => ({
    provider: 'github-actions',
    runId: env.GITHUB_RUN_ID ?? '',
    runAttempt: env.GITHUB_RUN_ATTEMPT ?? '',
    repository: env.GITHUB_REPOSITORY ?? '',
    sha: env.GITHUB_SHA ?? '',
  }),
};

export const CI_PROVIDERS: readonly CiProvider[] = [githubActions];

/** The run identity when okproof runs in a recognised CI job, else undefined. */
export function detectCi(env: NodeJS.ProcessEnv = process.env): CiRun | undefined {
  const p = CI_PROVIDERS.find((c) => c.detect(env));
  return p?.run(env);
}
