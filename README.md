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
# Direct adapter composition (2 categories: llm + wiki)
node demo.mjs "your topic here"

# Deep demo (3 categories: repo + llm + wiki). Needs OA_GITHUB_TOKEN.
node demo3.mjs                          # default: timncox/openagentry
node demo3.mjs <owner> <name>

# CLI plugin discovery
npx agentry list
npx agentry capabilities
npx agentry doctor

# Wide-load test — workspace.json under wide-test/ lists all 13 adapters,
# proves agentry capabilities loads them with no errors.
cd wide-test && npx agentry capabilities --json
```

## Findings (2026-05-07)

### Working ✓
- All 17 published `@openagentry/*` packages install cleanly from the registry
- LLM adapter shells out to the local `claude` CLI without API key
- Wiki adapter writes markdown+frontmatter atomically; `read`/`list` round-trip correctly
- CLI loads both adapters from `.agentry/workspace.json` and reports them via `list`/`capabilities`/`doctor`

### Issues surfaced — all fixed in `@openagentry/cli@0.1.0-alpha.2` (2026-05-08)
1. ~~**`agentry init` is referenced in error messages but does not exist as a CLI command.**~~ Fixed: `agentry init [<pkg> ...]` now creates `.agentry/workspace.json` (refuses to overwrite without `--force`). doctor/list/capabilities messages no longer reference the never-built "Plan G" command.

2. ~~**CLI version reports `0.0.0` instead of the published `0.1.0-alpha.1`.**~~ Fixed: the path resolver in `version.ts` was looking 2-3 dirs up from `__dirname`; in the published layout (`dist/cli.cjs` → `package.json`) it's 1 dir up. Now tries the dist layout first and validates the package name.

3. ~~**`agentry capabilities --json` shows phantom `loadErrors` despite successful loading.**~~ Fixed: Node's CJS-ESM dynamic-import interop wraps the entire `module.exports` object as `mod.default`, so tsup-bundled adapters' real adapter object lives at `mod.default.default`. The plugin loader now unwraps that double-default before validating shape.

### Documentation gaps (not bugs, but friction)
- The wiki adapter's required config field is `workspaceVaultPath` (not `root`/`path`) and write paths use a `workspace/` or `project/` prefix. Both are shown in the package's quickstart, but a skimmer will likely guess `root: './wiki'` and `'notes/foo.md'` first.

## Findings (2026-05-08, second pass — wide-load + 3-adapter demo)

The wide-load test (`wide-test/.agentry/workspace.json` listing all 13 adapters)
+ a deep 3-adapter demo (`demo3.mjs` composing repo-github + llm-cli + wiki-fs)
surfaced two new issues — one fixed in CLI alpha.3, two deferred to adapter
follow-up plans.

### Fixed in `@openagentry/cli@0.1.0-alpha.3`

4. **`agentry capabilities` reported phantom `E_PLUGIN_BAD_EXPORT` for adapters
   that export `default: null` when env config is missing.** `adapter-db-neon`
   and `adapter-host-cloudflare` intentionally return `null` from the default
   export when their required env vars (`NEON_API_KEY`,
   `CLOUDFLARE_API_TOKEN`+`CLOUDFLARE_ACCOUNT_ID`) aren't set, so a fresh
   install fails to "load" them. Fix: the plugin loader now distinguishes
   "missing/bad export" (still an error) from "explicitly null default — adapter
   needs config to instantiate" (silent skip — manifest still drives reporting).

### Deferred to follow-up plans
5. **Convention drift between adapters: 8 of 13 use the lazy-default pattern
   (default exports a frozen object with `category`/`id` plus methods that init
   from env on first call), while `adapter-db-neon`, `adapter-host-cloudflare`,
   `adapter-auth-nextauth`, `adapter-llm-cli`, `adapter-wiki-fs` use the older
   "construct or null" pattern.** Only db-neon and host-cloudflare actually fall
   back to null today (the other three always materialize a working default).
   Converting db-neon and host-cloudflare to the lazy pattern would erase the
   inconsistency, but the alpha.3 loader fix unblocks the demo without it.
6. **`agentry capabilities` reports one adapter per category, even when several
   are registered.** A workspace listing `adapter-llm-cli`,
   `adapter-llm-aigateway`, `adapter-llm-openrouter` only shows `categories.llm`
   = the *last* one. Same for the two host and two storage adapters. Plausibly
   intentional ("default per category"), but `capabilities` should also surface
   the full registered list so users can see what's available.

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
