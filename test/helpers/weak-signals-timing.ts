// Executed by weak-signals.test.ts in a plain Node process, including under coverage.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { judge } from '../../src/weak-signals.js';

assert.equal(process.env.NODE_V8_COVERAGE ?? '', '', 'timing must not inherit V8 coverage');
assert.equal(process.env.NODE_OPTIONS, undefined, 'timing must not inherit Node instrumentation options');
assert.deepEqual(process.execArgv, [], 'timing must use a plain Node invocation');

const assertion = 'expect(a).toBe(1);';
const returns = (count: number) => 'return;\n'.repeat(count) + assertion;
const deadIfs = 'if (false) { '.repeat(3000) + assertion + ' }'.repeat(3000);
const start = performance.now();
judge(deadIfs);
judge('function f() { '.repeat(2000) + assertion + ' }'.repeat(2000));
judge('try { '.repeat(2000) + assertion + ' } catch (e) {}'.repeat(2000));
judge(returns(5000));
const elapsed = performance.now() - start;
assert.ok(elapsed < 1500, `nested dead-code constructs took ${elapsed.toFixed(1)} ms (limit: 1500 ms)`);

// Above the return scanner's cap, input length can scale but per-return work
// must not: an eightfold stretch should be comfortably below quadratic growth.
const small = returns(800);
const large = returns(6400);
const cpuTime = (code: string): number => {
  const start = process.cpuUsage();
  judge(code);
  const elapsed = process.cpuUsage(start);
  return elapsed.user + elapsed.system;
};
for (let warm = 0; warm < 3; warm++) {
  judge(small);
  judge(large);
}
const smallTimes: number[] = [];
const largeTimes: number[] = [];
for (let run = 0; run < 5; run++) {
  if (run % 2 === 0) {
    smallTimes.push(cpuTime(small));
    largeTimes.push(cpuTime(large));
  } else {
    largeTimes.push(cpuTime(large));
    smallTimes.push(cpuTime(small));
  }
}
const median = (times: number[]) => times.sort((a, b) => a - b)[2]!;
const smallTime = median(smallTimes);
const largeTime = median(largeTimes);
assert.ok(largeTime < 20 * smallTime + 2_000,
  `8× return input took ${largeTime} µs versus ${smallTime} µs of CPU time (limit: 20× + 2000 µs)`);
