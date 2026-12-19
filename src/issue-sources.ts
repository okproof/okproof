// Issue sources: where the text of an issue comes from. One small interface, one reader per source. Readers are
// read-only; the network reader (GitHub) keeps the validated URL and the token from the environment as before.
// The file readers need no network: a Markdown spec in the repository, and a JSON export from Jira, Linear or GitLab.
import { open } from 'node:fs/promises';
import { fetchIssue, type FetchedIssue } from './sync.js';

/** Largest issue file the file readers accept. An issue text is small; a larger file is a mistake or a hostile input. */
export const MAX_SOURCE_BYTES = 1024 * 1024;

/** Reads a regular file of at most MAX_SOURCE_BYTES as UTF-8. Refuses anything else with a plain message. */
async function readSourceFile(path: string): Promise<string> {
  const fh = await open(path, 'r');
  try {
    const st = await fh.stat();
    if (!st.isFile()) throw new Error(`${path} is not a regular file.`);
    if (st.size > MAX_SOURCE_BYTES) throw new Error(`${path} is larger than ${MAX_SOURCE_BYTES} bytes; an issue source this big is refused.`);
    const buf = Buffer.alloc(Math.min(st.size, MAX_SOURCE_BYTES) + 1);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    if (bytesRead > MAX_SOURCE_BYTES) throw new Error(`${path} is larger than ${MAX_SOURCE_BYTES} bytes; an issue source this big is refused.`);
    return buf.subarray(0, bytesRead).toString('utf8');
  } finally {
    await fh.close();
  }
}

export interface IssueSource {
  /** Short name, used in messages and docs. */
  readonly name: string;
  /** Reads one issue. `ref` is source specific (an issue number, a file path). Throws a plain message on failure. */
  read(ref: string): Promise<FetchedIssue>;
}

/** The GitHub reader, unchanged: GET /repos/{repo}/issues/{n}. */
export function githubSource(opts: { repo: string; token?: string; apiUrl?: string; fetchImpl?: typeof fetch }): IssueSource {
  return {
    name: 'github',
    async read(ref: string): Promise<FetchedIssue> {
      if (!/^[1-9]\d{0,8}$/.test(ref)) throw new Error(`GitHub issue must be a positive number, got "${ref}".`);
      return fetchIssue({ repo: opts.repo, issue: Number(ref), token: opts.token, apiUrl: opts.apiUrl, fetchImpl: opts.fetchImpl });
    },
  };
}

/** First Markdown heading that is not just "Acceptance criteria", else undefined. */
export function markdownTitle(text: string): string | undefined {
  for (const line of text.split(/\r?\n/)) {
    const h = /^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line);
    if (h && !/^acceptance criteria:?$/i.test(h[1]!)) return h[1];
  }
  return undefined;
}

/** A Markdown file in the repository (a spec, a requirements note). The file is the body; the title is its first heading. */
export function markdownFileSource(): IssueSource {
  return {
    name: 'markdown',
    async read(ref: string): Promise<FetchedIssue> {
      const text = await readSourceFile(ref);
      return { title: markdownTitle(text) ?? ref, body: text };
    },
  };
}

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

/** Atlassian Document Format (Jira Cloud descriptions) flattened to text, one line per block. */
function adfText(node: unknown): string {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  const n = node as { type?: string; text?: string; content?: unknown[] };
  if (n.type === 'text') return n.text ?? '';
  const inner = (n.content ?? []).map(adfText);
  if (n.type === 'listItem') return '- [ ] ' + inner.join('').trim() + '\n';
  if (n.type === 'paragraph' || n.type === 'heading') return inner.join('') + '\n';
  return inner.join('');
}

/**
 * One issue from a JSON export. Recognised shapes (the first that fits):
 *   Jira      { "fields": { "summary": "...", "description": "..." | <ADF document> } }   (REST /issue/KEY or an export)
 *   Linear    { "title": "...", "description": "..." }                                       (GraphQL issue node)
 *   GitLab    { "title": "...", "description": "..." }                                       (REST /issues/:iid)
 *   Generic   { "title": "...", "body": "..." }
 * An export holding an array, or `{ "issues": [...] }`, needs `key` to pick one (Jira `key`, GitLab `iid`/`id`,
 * Linear `identifier`/`number`).
 */
export function issueFromExport(json: unknown, key?: string): FetchedIssue {
  let item: unknown = json;
  const list = Array.isArray(json) ? json : json && typeof json === 'object' && Array.isArray((json as { issues?: unknown }).issues) ? (json as { issues: unknown[] }).issues : undefined;
  if (list) {
    if (key === undefined) throw new Error('The export holds several issues; name one with its key.');
    item = list.find((x) => {
      const o = x as Record<string, unknown>;
      return [o?.key, o?.iid, o?.id, o?.identifier, o?.number].some((k) => k !== undefined && String(k) === key);
    });
    if (item === undefined) throw new Error(`No issue with key "${key}" in the export.`);
  }
  if (!item || typeof item !== 'object') throw new Error('The export is not an issue object.');
  const o = item as Record<string, unknown>;
  const fields = o.fields && typeof o.fields === 'object' ? (o.fields as Record<string, unknown>) : undefined;
  const title = fields ? str(fields.summary) : (str(o.title) ?? str(o.summary));
  if (title === undefined) throw new Error('The export has no title (Jira fields.summary, or title).');
  const rawBody = fields ? fields.description : (o.description ?? o.body);
  const body = typeof rawBody === 'string' ? rawBody : rawBody ? adfText(rawBody) : '';
  const at = str(fields?.updated) ?? str(o.updated_at) ?? str(o.updatedAt);
  return { title, body, ...(at ? { updatedAt: at } : {}) };
}

/** A JSON export file from Jira, Linear or GitLab. `ref` is `path` or `path#key` when the file holds several issues. */
export function jsonExportSource(): IssueSource {
  return {
    name: 'json-export',
    async read(ref: string): Promise<FetchedIssue> {
      const hash = ref.lastIndexOf('#');
      const path = hash > 0 ? ref.slice(0, hash) : ref;
      const key = hash > 0 ? ref.slice(hash + 1) : undefined;
      let json: unknown;
      try {
        json = JSON.parse(await readSourceFile(path));
      } catch (e) {
        throw new Error(`Could not read the JSON export ${path}: ${(e as Error).message}`);
      }
      return issueFromExport(json, key);
    },
  };
}

/** The sources that need no network, by the name `okproof sync --source` takes. */
export const FILE_SOURCES: Record<string, () => IssueSource> = { markdown: markdownFileSource, 'json-export': jsonExportSource };
