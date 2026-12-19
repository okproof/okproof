// pytest markers as the third way to attach a criterion to a test (issue #37, docs/other-ways-to-attach.md):
//
//   @pytest.mark.okproof("7.1")            or   @pytest.mark.okproof("7.1", "7.2")
//
// pytest does not write markers to JUnit XML by default. A conftest fixture records each one as a testcase property
// (`record_property("okproof", "7.1")`), which pytest writes as <property name="okproof" value="7.1"/>. okproof reads
// that property and claims the criterion for the test exactly as if its title carried [okproof:7.1]. `okproof lint`
// reads the decorator itself in test source.

const ID = /[\w-]+\.[a-z0-9-]+/;
const ID_ALL = /[\w-]+\.[a-z0-9-]+/g;

/** Property names a pytest run may report a marker under, lower-case. */
export const MARKER_PROPERTIES: ReadonlySet<string> = new Set(['okproof', 'okproof.id', 'okproof_id', 'okproof.ids', 'pytest.mark.okproof', 'mark.okproof', 'marker.okproof']);

/** Criterion ids a testcase property claims: `name` must be one of MARKER_PROPERTIES; `value` lists ids ("7.1", "7.1, 7.2") or is a printed marker (`Mark(name='okproof', args=('7.1',), kwargs={})`). */
export function markerIds(name: string | undefined, value: string | undefined): string[] {
  if (name === undefined || value === undefined || !MARKER_PROPERTIES.has(name.trim().toLowerCase())) return [];
  const v = value.length > 2000 ? value.slice(0, 2000) : value;
  const out: string[] = [];
  for (const m of v.matchAll(ID_ALL)) if (!out.includes(m[0])) out.push(m[0]);
  return out;
}

/** `title` plus a [okproof:<id>] tag for each id it does not already carry. */
export function withMarkerTags(title: string, ids: readonly string[]): string {
  let out = title;
  for (const id of ids) if (!out.includes(`[okproof:${id}]`) && !out.includes(`[okproof:${id}#`)) out += ` [okproof:${id}]`;
  return out;
}

const DECORATOR = /@pytest\.mark\.okproof\(([^)\n]{0,2000})\)/g;
const QUOTED = /(["'])((?:(?!\1)[^\\\n])*)\1/g;

/**
 * Python source with each `@pytest.mark.okproof("7.1")` decorator line replaced by a comment tag (`# [okproof:7.1]`),
 * so lint treats the decorator like a tag above the test. Only the decorator text changes; line numbers stay.
 */
export function pytestMarkersAsTags(src: string): string {
  if (!src.includes('pytest.mark.okproof')) return src;
  return src.replace(DECORATOR, (whole: string, args: string) => {
    const ids: string[] = [];
    for (const q of args.matchAll(QUOTED)) {
      const text = q[2]!;
      if (ID.test(text) && new RegExp(`^${ID.source}$`).test(text)) ids.push(text);
    }
    return ids.length === 0 ? whole : `# ${ids.map((i) => `[okproof:${i}]`).join(' ')}`;
  });
}
