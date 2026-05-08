# openagentry-demo

End-to-end smoke test for the published `@openagentry/*` packages on npm.

**Goal:** prove that a fresh install from npm composes into working code with no manual fix-ups.

## What it tests

- `npm install @openagentry/cli @openagentry/core @openagentry/adapter-llm-cli @openagentry/adapter-wiki-fs` resolves cleanly
- The `agentry` CLI binary is on PATH after install
- Direct imports (`createLlmCliAdapter`, `createWikiFsAdapter`) work in ESM
- Two adapters compose end-to-end: LLM drafts a paragraph, wiki adapter writes + reads it
- Workspace plugin discovery works — `agentry list` and `agentry capabilities` find the adapters declared in `.agentry/workspace.json`

## Running it

```bash
# Direct adapter composition
node demo.mjs "your topic here"

# CLI plugin discovery
npx agentry list
npx agentry capabilities
npx agentry doctor
```

## Findings (2026-05-07)

### Working ✓
- All 17 published `@openagentry/*` packages install cleanly from the registry
- LLM adapter shells out to the local `claude` CLI without API key
- Wiki adapter writes markdown+frontmatter atomically; `read`/`list` round-trip correctly
- CLI loads both adapters from `.agentry/workspace.json` and reports them via `list`/`capabilities`/`doctor`

### Issues surfaced
1. **`agentry init` is referenced in error messages but does not exist as a CLI command.** A fresh user running `agentry doctor` in a non-workspace directory is told "Run `agentry init` (Plan G)" — but that command was never built. The workaround is to hand-create `.agentry/workspace.json` with `{plugins: [...], defaultEnv: 'dev'}` (schema is in `cli/dist/lib.cjs:workspaceConfigSchema`). **Fix:** add `agentry init` (or update the suggestedFix to drop the reference).

2. **CLI version reports `0.0.0` instead of the published `0.1.0-alpha.1`.** `agentry --version` and `agentry version` both hardcode `'0.0.0'` rather than reading from the package's own `package.json`. Cosmetic but misleading. **Fix:** read version at build time via tsup `define` or at runtime via `createRequire`.

3. **`agentry capabilities --json` shows phantom `loadErrors` despite successful loading.** The text output reports both adapters loaded correctly into `capabilities.llm` and `capabilities.wiki`, but the `loadErrors` array also lists them with `E_PLUGIN_BAD_EXPORT`. Either the capabilities command re-loads adapters in a different ESM/CJS context, or the load-error stash isn't cleared between successful loads. **Fix:** clear `loadErrors` on success, or stop double-loading.

### Documentation gaps (not bugs, but friction)
- The wiki adapter expects `workspaceVaultPath` config field (not `root` or `path`) — first-time users will guess wrong without reading the LLM.md.
- Wiki paths require the `workspace/` or `project/` prefix; passing a bare `notes/foo.md` falls back to workspace but the convention isn't obvious.
- LLM adapter's factory is `createLlmCliAdapter`, not `createCliLlmAdapter` — the package's own README says one and exports the other (this demo had to fix that mismatch).

## Output sample

```
$ node demo.mjs "octopuses"
[1/3] Asking claude CLI for a one-paragraph note on "octopuses"...
      → "Octopuses are among the most remarkable creatures..." (591 chars)
[2/3] Writing wiki page workspace/notes/octopuses.md ...
      → status=created, path=workspace/notes/octopuses.md
[3/3] Reading it back via wiki adapter ...
---
---
title: octopuses
tags: [demo, auto-generated]
---

Octopuses are among the most remarkable creatures on Earth, possessing three hearts, blue blood...
---
Wiki has 1 page(s): workspace/notes/octopuses.md
OK
```
