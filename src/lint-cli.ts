import { parseArgs } from 'node:util';
import { lintCommandTests } from './lint.js';
import { parseTagScope } from './tag-scope.js';

const positiveCount = /^[1-9]\d{0,5}$/;

export async function runLintCommand(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      tests: { type: 'string' },
      'strict-relevance': { type: 'boolean' },
      'max-claims': { type: 'string' },
      'tag-scope': { type: 'string' },
      json: { type: 'boolean' },
    },
  });
  if (positionals.length > 1) {
    throw new Error(`okproof lint accepts one scan directory; unexpected "${positionals[1]}". Run okproof lint --help.`);
  }
  if (positionals[0] === '') throw new Error('The lint scan directory cannot be empty.');
  if (values.tests === '') throw new Error('--tests needs a path or glob value.');
  if (values['tag-scope'] === '') throw new Error('--tag-scope needs "test" or "suite".');
  const explicitMax = values['max-claims'];
  if (explicitMax !== undefined && !positiveCount.test(explicitMax)) {
    throw new Error('--max-claims needs a positive whole number.');
  }
  const rawMax = explicitMax ?? process.env.OKPROOF_MAX_CLAIMS;
  const result = await lintCommandTests({
    dir: positionals[0],
    tests: values.tests,
    strictRelevance: values['strict-relevance'] === true || process.env.OKPROOF_STRICT_RELEVANCE === '1',
    maxClaims: rawMax !== undefined && positiveCount.test(rawMax) ? Number(rawMax) : undefined,
    tagScope: parseTagScope(values['tag-scope'] ?? process.env.OKPROOF_TAG_SCOPE),
  });
  if (values.json) {
    const { lines: _lines, ...report } = result;
    console.log(JSON.stringify({ schemaVersion: 1, command: 'lint', ...report }));
  } else for (const line of result.lines) console.log(line);
  return result.ok ? 0 : 1;
}
