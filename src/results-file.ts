// Reading a test-results file (JUnit XML or CTRF JSON) with a size cap, so a
// huge or hostile file is refused with a clear message before it is read.
import { open } from 'node:fs/promises';
import { MAX_RESULTS_BYTES } from './junit.js';

/** Reads `path` as UTF-8, without a leading byte-order mark. Throws a plain-language error when it is larger than `max` bytes. */
export async function readResultsFile(path: string, max: number = MAX_RESULTS_BYTES): Promise<string> {
  const fh = await open(path, 'r');
  try {
    const st = await fh.stat();
    // A FIFO or device reports size 0 and could then be read without end.
    if (!st.isFile()) throw new Error(`${path} is not a regular file; give the path of a test-results file.`);
    const { size } = st;
    if (size > max) {
      throw new Error(`${path} is ${size} bytes, larger than the ${max >= 1024 * 1024 ? `${Math.round(max / (1024 * 1024))} MB` : `${max} byte`} limit for test results. Split the report or drop noisy output (system-out).`);
    }
    const text = await fh.readFile('utf8');
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  } finally {
    await fh.close();
  }
}
