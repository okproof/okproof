// Chrome's --remote-debugging-pipe transport: DevTools messages travel over two inherited pipes (fd 3 in, fd 4 out) as
// JSON texts ending in a NUL byte. Nothing listens on a TCP port, so no other local process can attach to the browser.
// PipeSocket has the small WebSocket shape Cdp uses (send, close, addEventListener for message, close and error).
import type { Readable, Writable } from 'node:stream';

type Handler = (ev: { data?: string }) => void;

export class PipeSocket {
  private readonly handlers = new Map<string, Set<Handler>>();
  private buffer = '';
  private closed = false;

  constructor(private readonly out: Writable, input: Readable) {
    input.setEncoding('utf8');
    input.on('data', (chunk: string) => this.onData(chunk));
    input.on('close', () => this.fire('close', {}));
    input.on('error', () => this.fire('error', {}));
    out.on('error', () => this.fire('error', {}));
  }

  addEventListener(type: string, handler: Handler): void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(handler);
  }

  send(text: string): void {
    if (this.closed) throw new Error('the pipe is closed');
    this.out.write(`${text}\0`);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try { this.out.end(); } catch { /* already gone */ }
    this.fire('close', {});
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let at = this.buffer.indexOf('\0');
    while (at !== -1) {
      const message = this.buffer.slice(0, at);
      this.buffer = this.buffer.slice(at + 1);
      if (message !== '') this.fire('message', { data: message });
      at = this.buffer.indexOf('\0');
    }
  }

  private fire(type: string, ev: { data?: string }): void {
    for (const h of [...(this.handlers.get(type) ?? [])]) {
      try { h(ev); } catch { /* a listener error must not break the pump */ }
    }
  }
}
