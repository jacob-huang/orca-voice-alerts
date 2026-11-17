# 0009. Distribute through an Orca catalog in this repository

## Status

Recorded after the fact.

## Context

Each machine needs new versions of the plugin. Orca updates a plugin on its own only when it was installed from a catalog.

## Decision

- This repository is its own [catalog](../glossary.md#catalog), in `orca-catalog.json`.
- `scripts/release.py` tags a version and adds it to the catalog. Then it pushes both together.
- The catalog names the repository that `origin` points to. Thus a fork lists itself.
- Machines install the plugin by name from the catalog, and not from a Git URL.

## Consequences

- Machines get new releases with no work by the person, unless a release asks for more access.
- A release must go through the script. A manual edit of the catalog can break updates.
- A change to the plugin's access makes every machine wait for a new approval.
- A machine that installed from a Git URL, or from a dev folder, does not update.

## Evidence

- Commit `c1e5bc9`, 2026-11-16: "Orca only auto-updates plugins installed from a catalog." Also: "pushes, so forks list themselves."
- (code: scripts/release.py release merge_catalog parse_remote)
- (see RUNBOOK.md, 5. Install the plugin)
