#!/usr/bin/env node
// Usage: node tools/doc-lint/index.mjs [repo root]
// Prints one `file:line message` per problem and exits 1 when there are any.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatProblem, lintRepo } from './lint.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.argv[2] ?? path.join(here, '..', '..'));
const problems = lintRepo(root);
for (const p of problems) console.log(formatProblem(p));
if (problems.length) {
  console.error(`doc-lint: ${problems.length} problem${problems.length === 1 ? '' : 's'}`);
  process.exit(1);
}
console.log('doc-lint: ok');
