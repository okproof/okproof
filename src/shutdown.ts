// Cleanup when the run is interrupted. Ctrl-C, or a cancelled CI job (SIGTERM), ends the process without running any
// `finally` block, which would leave a git worktree registered, a headless Chrome running and a test command's process
// group alive. Work that holds such a resource registers a synchronous cleanup here for as long as it holds it.

type Cleanup = () => void;

const pending = new Set<Cleanup>();
let installed = false;

/** Exit codes a shell uses for a process ended by the signal. */
const EXIT_CODE: Record<'SIGINT' | 'SIGTERM', number> = { SIGINT: 130, SIGTERM: 143 };

/** Runs every registered cleanup once, newest first; a failing one does not stop the rest. Exposed for tests. */
export function runCleanups(): void {
  for (const fn of [...pending].reverse()) {
    pending.delete(fn);
    try {
      fn();
    } catch {
      /* best effort: the process is ending */
    }
  }
}

function onSignal(signal: 'SIGINT' | 'SIGTERM'): void {
  runCleanups();
  process.exit(EXIT_CODE[signal]);
}

/**
 * Registers `fn` to run if the process is interrupted, and returns a function that unregisters it. Call that once the
 * resource is released normally. The handlers are installed on first use, so a command that holds nothing keeps the
 * default signal behaviour.
 */
export function onInterrupt(fn: Cleanup): () => void {
  if (!installed) {
    installed = true;
    process.once('SIGINT', () => onSignal('SIGINT'));
    process.once('SIGTERM', () => onSignal('SIGTERM'));
  }
  pending.add(fn);
  return () => {
    pending.delete(fn);
  };
}
