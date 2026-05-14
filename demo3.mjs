/**
 * OpenAgentry deep demo — composes THREE adapters end-to-end.
 *
 *   - @openagentry/adapter-repo-github → fetch a GitHub repo's metadata
 *   - @openagentry/adapter-llm-cli     → ask claude CLI to write a summary
 *   - @openagentry/adapter-wiki-fs     → save the summary as a markdown page
 *
 * Each adapter exercises a different IO shape:
 *   - repo-github : external HTTPS request (api.github.com)
 *   - llm-cli     : local subprocess (claude binary on PATH)
 *   - wiki-fs     : local filesystem
 *
 * If the goal of demo.mjs was to prove "does it install and run end-to-end",
 * demo3.mjs proves "does the contract hold across categories".
 *
 * Setup:
 *   - `npm install` (the demo dir's package.json pins all three).
 *   - Set `OA_GITHUB_TOKEN` to a token with `public_repo` read scope.
 *     (A short-expiry fine-grained PAT is plenty for this demo.)
 *
 * Run:
 *   node demo3.mjs               # default: timncox/openagentry
 *   node demo3.mjs <owner> <name>
 */

import path from 'node:path';
import { mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { createGithubRepoAdapter } from '@openagentry/adapter-repo-github';
import { createLlmCliAdapter } from '@openagentry/adapter-llm-cli';
import { createWikiFsAdapter } from '@openagentry/adapter-wiki-fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WIKI_ROOT = path.join(__dirname, '.wiki-deep');

async function main() {
  const owner = process.argv[2] ?? 'timncox';
  const name = process.argv[3] ?? 'openagentry';
  const token = process.env.OA_GITHUB_TOKEN;
  if (token === undefined || token.length === 0) {
    console.error('OA_GITHUB_TOKEN is required (token with public_repo read scope).');
    console.error('  Generate at https://github.com/settings/tokens?type=beta');
    process.exit(2);
  }

  await rm(WIKI_ROOT, { recursive: true, force: true });
  await mkdir(WIKI_ROOT, { recursive: true });

  // 1) repo-github: fetch the repository.
  const repo = createGithubRepoAdapter({ token });
  console.log(`[1/3] repo-github: get(${owner}, ${name}) ...`);
  const found = await repo.get(owner, name);
  if (found === null) {
    console.error(`  repo not found: ${owner}/${name}`);
    process.exit(1);
  }
  const remote = repo.remoteUrl(found, 'https');
  console.log(`      → ${found.fullName} (${found.visibility}, default branch ${found.defaultBranch})`);
  console.log(`      → remote: ${remote}`);

  // 2) llm-cli: summarize the repo for a docs page.
  const llm = createLlmCliAdapter({ cli: 'claude' });
  console.log(`[2/3] llm-cli: drafting a 4-sentence intro from the repo metadata ...`);
  const prompt = [
    `Write FOUR sentences (no more) introducing this GitHub repository to a new contributor.`,
    `Plain text. No headings, no bullets.`,
    `Mention what category of project it appears to be, based ONLY on the metadata below.`,
    ``,
    `Repository: ${found.fullName}`,
    `Default branch: ${found.defaultBranch}`,
    `Visibility: ${found.visibility}`,
    `Description: ${found.description ?? '(none provided)'}`,
  ].join('\n');
  const draft = await llm.generate(prompt, { maxTokens: 350 });
  console.log(`      → "${draft.text.slice(0, 100).replace(/\s+/g, ' ')}..." (${draft.text.length} chars)`);

  // 3) wiki-fs: save the result as a documented page with frontmatter + remote link.
  const wiki = createWikiFsAdapter({ workspaceVaultPath: WIKI_ROOT });
  const wikiPath = `workspace/repos/${owner}-${name}.md`;
  const fileContent = [
    '---',
    `title: ${found.fullName}`,
    `tags: [demo, repo-summary]`,
    `remote: ${remote}`,
    `defaultBranch: ${found.defaultBranch}`,
    `visibility: ${found.visibility}`,
    '---',
    '',
    draft.text.trim(),
    '',
  ].join('\n');
  console.log(`[3/3] wiki-fs: writing ${wikiPath} ...`);
  const writeResult = await wiki.write(wikiPath, fileContent);
  console.log(`      → status=${writeResult.status}, path=${writeResult.path}`);

  // Round-trip read to prove indexing works.
  const pages = await wiki.list();
  console.log('');
  console.log(`Wiki has ${pages.length} page(s):`);
  for (const p of pages) console.log(`  - ${p.path}`);
  console.log('OK');
}

main().catch((err) => {
  console.error('demo3 failed:');
  console.error(err);
  process.exit(1);
});
