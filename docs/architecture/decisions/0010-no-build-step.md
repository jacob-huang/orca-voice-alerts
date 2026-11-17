# 0010. Use no build step

## Status

Recorded after the fact.

## Context

The plugin is written in TypeScript. Orca [transpiles](../glossary.md#transpile) the worker file and its imports when it loads the plugin.

## Decision

- The repository holds only the TypeScript source. It has no build output and no `package.json`.
- Orca loads `src/worker.ts` as it is.
- The code uses only Node.js built-in modules.
- The reason not to add a build step, other than that Orca transpiles: reason not recorded.

## Consequences

- A release is the source at a commit. Its catalog entry has a [content hash](../glossary.md#content-hash). (code: orca-catalog.json)
- A developer needs no install step before `orca plugin test`.
- The plugin cannot use npm packages without a change to this decision.
- `tsconfig.json` and the `.orca/` types are for type-checking in an editor only.

## Evidence

- (code: worker.ts), with the comment "Orca transpiles this file when it loads: no build step."
- (code: orca-plugin.json main)
- Commit `48ae20a`, 2026-11-06.
