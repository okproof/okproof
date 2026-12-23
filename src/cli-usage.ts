// Usage for commands outside the core usage block. Keep these lines usable by
// both top-level help and individual commands without loading their runners.
export const PAGE_USAGE = 'okproof page [--out file.html] [--title text] <ledger.json|dir>... (oldest first)';
export const HARDEN_USAGE = 'okproof harden <repro.json> [--out <test file>] [--runner playwright|node-test] [--replays <replay-results.json> | --replay [--url <baseUrl>] [--chrome <path>]]';

export function completeHelp(usage: string): string {
  const [commands, ...notes] = usage.split('\n\n');
  const extra = [PAGE_USAGE, HARDEN_USAGE, 'okproof help [command]', 'okproof version'];
  return [[commands, ...extra.map((line) => `  ${line}`)].join('\n'), ...notes].join('\n\n');
}
