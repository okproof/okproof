function cpuMicros(): number {
  const { user, system } = process.cpuUsage();
  return user + system;
}

// CPU time is returned in microseconds, but short measurements can occupy
// no clock ticks at all. Accumulate several ticks before comparing averages.
const MIN_SAMPLE_MICROS = 62_500;
const MAX_INVOCATIONS = 1024;

export function sampleCpuWork(work: () => void, readCpu = cpuMicros): number {
  const start = readCpu();
  let completed = 0;
  for (let target = 1; target <= MAX_INVOCATIONS; target *= 2) {
    while (completed < target) {
      work();
      completed++;
    }
    const elapsed = readCpu() - start;
    if (elapsed >= MIN_SAMPLE_MICROS) return elapsed / completed;
  }
  throw new Error(`CPU clock did not advance enough to measure work after ${completed} invocations.`);
}

export function scalingBudget(smallMicros: number): number {
  return 20 * smallMicros + 2_000;
}
