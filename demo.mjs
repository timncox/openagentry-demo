/**
 * OpenAgentry end-to-end smoke demo.
 *
 * Composes three published packages:
 *   - @openagentry/adapter-llm-cli   — operator LLM (shells out to claude CLI)
 *   - @openagentry/adapter-wiki-fs   — markdown+frontmatter knowledge store
 *   - @openagentry/core              — type interfaces (only used transitively)
 *
 * What it does:
 *   1. Uses claude CLI to draft a one-paragraph note on a topic
 *   2. Writes the draft into a wiki page on disk (with frontmatter)
 *   3. Reads it back via the wiki adapter, prints to stdout
 *
 * Proves: adapters install from npm, import in ESM, compose across categories,
 * and the LlmAdapter / WikiAdapter interfaces from @openagentry/core hold.
 *
 * Run: `node demo.mjs <topic>`   (e.g., `node demo.mjs "octopuses"`)
 */

import path from 'node:path';
import { mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { createLlmCliAdapter } from '@openagentry/adapter-llm-cli';
import { createWikiFsAdapter } from '@openagentry/adapter-wiki-fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WIKI_ROOT = path.join(__dirname, '.wiki');

async function main() {
  const topic = process.argv[2] ?? 'octopuses';
  const slug = topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const wikiPath = `workspace/notes/${slug}.md`;

  // Fresh wiki dir each run.
  await rm(WIKI_ROOT, { recursive: true, force: true });
  await mkdir(WIKI_ROOT, { recursive: true });

  // 1) LLM — operator flavor, shells out to local `claude` CLI (no API key).
  const llm = createLlmCliAdapter({ cli: 'claude' });
  console.log(`[1/3] Asking claude CLI for a one-paragraph note on "${topic}"...`);
  const draft = await llm.generate(
    `Write ONE short paragraph (max 4 sentences) about ${topic}. Plain text only — no headings, no markdown lists.`,
    { maxTokens: 300 },
  );
  console.log(`      → "${draft.text.slice(0, 80).replace(/\s+/g, ' ')}..." (${draft.text.length} chars)`);

  // 2) Wiki — write the page with YAML frontmatter title + tags.
  const wiki = createWikiFsAdapter({ workspaceVaultPath: WIKI_ROOT });
  const fileContent = [
    '---',
    `title: ${topic}`,
    'tags: [demo, auto-generated]',
    '---',
    '',
    draft.text.trim(),
    '',
  ].join('\n');

  console.log(`[2/3] Writing wiki page ${wikiPath} ...`);
  const writeResult = await wiki.write(wikiPath, fileContent);
  console.log(`      → status=${writeResult.status}, path=${writeResult.path}`);

  // 3) Wiki — read it back.
  console.log(`[3/3] Reading it back via wiki adapter ...`);
  const raw = await wiki.read(wikiPath);
  console.log('---');
  console.log(raw);
  console.log('---');

  // Bonus: list to prove indexing works.
  const pages = await wiki.list();
  console.log(`Wiki has ${pages.length} page(s): ${pages.map((p) => p.path).join(', ')}`);
  console.log('OK');
}

main().catch((err) => {
  console.error('demo failed:');
  console.error(err);
  process.exit(1);
});
