import { errorMessage } from '../errors.js';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { Cdp } from './cdp.js';
import { onInterrupt } from '../shutdown.js';

export interface LaunchOptions {
  executablePath?: string;
  headless?: boolean;
  timeoutMs?: number;
  args?: string[];
  /**
   * How okproof talks to the browser. `pipe` (default) uses --remote-debugging-pipe: no TCP port is opened, so no other
   * process on the machine can attach to the browser. `port` uses --remote-debugging-port=0 on loopback. When the pipe
   * transport cannot start the browser, the launch is retried once with `port`.
   */
  transport?: 'pipe' | 'port';
}

export interface LaunchedChrome {
  /** The DevTools WebSocket URL; empty with the pipe transport (use `pipe`). */
  wsEndpoint: string;
  /** The DevTools pipes (the child's fd 3 and fd 4), with the pipe transport. */
  pipe?: { write: Writable; read: Readable };
  /** The connection over the pipe, already answering. Set exactly when `pipe` is. */
  cdp?: Cdp;
  process: ChildProcess;
  kill(): Promise<void>;
}

function candidates(): string[] {
  const env = process.env;
  if (process.platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((x): x is string => !!x);
    const rel = [
      'Google/Chrome/Application/chrome.exe',
      'Chromium/Application/chrome.exe',
      'Microsoft/Edge/Application/msedge.exe',
    ];
    return roots.flatMap((r) => rel.map((p) => join(r, p)));
  }
  if (process.platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ];
  }
  return [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/usr/bin/microsoft-edge',
    '/usr/bin/microsoft-edge-stable',
  ];
}

/** Returns the path to a Chrome/Chromium/Edge binary, or undefined. OKPROOF_CHROME wins. */
export function findChrome(): string | undefined {
  const fromEnv = process.env.OKPROOF_CHROME;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  return candidates().find((p) => existsSync(p));
}

/**
 * Starts Chrome, retrying once when it fails to come up. CI runners and containers
 * occasionally start Chrome slowly or not at all on the first try, and a verdict
 * should not depend on that.
 */
let warnedNoSandbox = false;

export async function launchChrome(opts: LaunchOptions = {}): Promise<LaunchedChrome> {
  if (!warnedNoSandbox && process.platform === 'linux' && process.getuid?.() === 0) {
    warnedNoSandbox = true;
    process.stderr.write('okproof: running as root on Linux, so Chrome starts with --no-sandbox. Page scripts then run without the browser sandbox: point okproof only at apps you trust, or run it as a non-root user.\n');
  }
  try {
    return await launchChromeOnce(opts);
  } catch (first) {
    if (/No Chrome, Chromium or Edge found/.test(String(errorMessage(first)))) throw first;
    // The retry uses the port transport: a Chrome build or sandbox that cannot hand out the pipes still works.
    return launchChromeOnce({ ...opts, transport: 'port' });
  }
}

async function launchChromeOnce(opts: LaunchOptions = {}): Promise<LaunchedChrome> {
  const executablePath = opts.executablePath ?? findChrome();
  if (!executablePath) {
    throw new Error('No Chrome, Chromium or Edge found. Install one, or set OKPROOF_CHROME to its path.');
  }
  const timeoutMs = opts.timeoutMs ?? 30000;
  const usePipe = (opts.transport ?? 'pipe') === 'pipe';
  const profile = mkdtempSync(join(tmpdir(), 'okproof-chrome-'));
  const args = [
    `--user-data-dir=${profile}`,
    usePipe ? '--remote-debugging-pipe' : '--remote-debugging-port=0',
    ...((opts.headless ?? true) ? ['--headless=new'] : []),
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--mute-audio',
    // Small /dev/shm and no GPU are common in CI containers; these avoid crashes and hangs.
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-background-networking',
    '--disable-component-update',
    ...(process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : []),
    ...(opts.args ?? []),
    'about:blank',
  ];

  const child = spawn(executablePath, args, { stdio: usePipe ? ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] : ['ignore', 'ignore', 'pipe'] });

  let exited = false;
  let killing: Promise<void> | undefined;
  child.once('exit', () => { exited = true; });
  // A binary that cannot be spawned never emits 'exit'; treat it as gone so kill() does not wait forever.
  child.once('error', () => { exited = true; });

  const cleanup = (): void => {
    // Chrome's child processes on Windows can hold the profile for a moment after the parent exits.
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* left in the temp folder */ }
  };
  // On Windows child.kill() ends only the browser process, not its renderer and GPU children.
  const killAll = (): void => {
    if (process.platform === 'win32' && child.pid !== undefined) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else child.kill('SIGKILL');
  };
  const release = onInterrupt(() => {
    if (!exited) killAll();
    cleanup();
  });
  const kill = (): Promise<void> => {
    killing ??= new Promise<void>((resolve) => {
      release();
      const finish = (): void => { setTimeout(() => { cleanup(); resolve(); }, exited ? 0 : 200); };
      if (exited) { finish(); return; }
      child.once('exit', () => { exited = true; finish(); });
      child.kill();
      setTimeout(() => { if (!exited) killAll(); }, 3000).unref();
    });
    return killing;
  };

  try {
    if (usePipe) {
      // No "listening" line with the pipe transport: the browser is up when it answers its first command.
      const pipe = { write: child.stdio[3] as Writable, read: child.stdio[4] as Readable };
      const cdp = Cdp.fromPipe(pipe.write, pipe.read, { callTimeoutMs: timeoutMs });
      const early = new Promise<never>((_, reject) => {
        child.once('error', (e) => reject(new Error(`Could not start ${executablePath}: ${e.message}`)));
        child.once('exit', (code, signal) => reject(new Error(`Chrome exited early (${signal ?? `code ${code}`}).`)));
      });
      try {
        await Promise.race([cdp.send('Browser.getVersion'), early]);
      } catch (e) {
        cdp.close();
        throw e;
      }
      child.stderr!.resume();
      return { wsEndpoint: '', pipe, cdp, process: child, kill };
    }
    const wsEndpoint = await new Promise<string>((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => {
        reject(new Error(`Chrome did not report a DevTools endpoint within ${timeoutMs}ms.${buf ? ` Output: ${buf.trim().slice(-500)}` : ''}`));
      }, timeoutMs);
      child.stderr!.on('data', (d: Buffer) => {
        buf += d.toString();
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
        if (m) { clearTimeout(timer); resolve(m[1]!); }
      });
      child.once('error', (e) => { clearTimeout(timer); reject(new Error(`Could not start ${executablePath}: ${e.message}`)); });
      child.once('exit', (code, signal) => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited early (${signal ?? `code ${code}`}).${buf ? ` Output: ${buf.trim().slice(-500)}` : ''}`));
      });
    });
    // Keep draining stderr so the pipe never fills.
    child.stderr!.removeAllListeners('data');
    child.stderr!.resume();
    return { wsEndpoint, process: child, kill };
  } catch (e) {
    await kill();
    throw e;
  }
}
