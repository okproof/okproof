// Reading a test-results file (JUnit XML or CTRF JSON) with a byte cap before buffering.
import { open } from 'node:fs/promises';
import { MAX_RESULTS_BYTES } from './junit.js';

export type CheckResultBytes = (bytes: number) => void;

/** Reads completed results and returns the exact bytes read, including a possible UTF-8 byte-order mark. */
export async function readResultsFileWithSize(path: string, max: number = MAX_RESULTS_BYTES, checkBytes?: CheckResultBytes): Promise<{ text: string; bytes: number }> {
  const fh = await open(path, 'r');
  try {
    const st = await fh.stat();
    // A FIFO or device reports size 0 and could then be read without end.
    if (!st.isFile()) throw new Error(`${path} is not a regular file; give the path of a test-results file.`);
    const { size } = st;
    if (size > max) {
      throw new Error(`${path} is ${size} bytes, larger than the ${max >= 1024 * 1024 ? `${Math.round(max / (1024 * 1024))} MB` : `${max} byte`} limit for test results. Split the report or drop noisy output (system-out).`);
    }
    checkBytes?.(size);
    // Enforce the allocation checked above, with one extra byte to detect growth while reading.
    const raw = Buffer.allocUnsafe(size + 1);
    let bytes = 0;
    while (bytes < raw.length) {
      const { bytesRead } = await fh.read(raw, bytes, raw.length - bytes, null);
      if (bytesRead === 0) break;
      bytes += bytesRead;
    }
    if (bytes > size) throw new Error(`${path} grew while it was being read. Finish writing the results file before running okproof.`);
    const text = raw.toString('utf8', 0, bytes);
    return { text: text.charCodeAt(0) === 0xfeff ? text.slice(1) : text, bytes };
  } finally {
    await fh.close();
  }
}

/** Reads `path` as UTF-8 without a byte-order mark. */
export async function readResultsFile(path: string, max: number = MAX_RESULTS_BYTES): Promise<string> {
  return (await readResultsFileWithSize(path, max)).text;
}
