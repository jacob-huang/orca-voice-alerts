# Release and update

Level 3, technical. This page tells how a new version gets from this repository to each machine.

## The release script

`scripts/release.py` makes a release. For the command and its options, see [README.md, Release](../../../README.md#release).

```mermaid
sequenceDiagram
  participant R as release.py
  participant G as Git
  participant O as Orca CLI
  participant H as origin and GitHub

  R->>G: check the tree, the version, the tag and the branch
  R->>O: plugin validate, plugin test
  R->>G: set the version, commit "Release vX.Y.Z"
  R->>G: make the tag vX.Y.Z
  R->>O: plugin release-entry
  R->>R: add the entry to orca-catalog.json
  R->>O: plugin validate orca-catalog.json
  R->>G: commit "List vX.Y.Z in orca-catalog.json"
  R->>H: push the branch and the tag together
  R->>H: gh release create, if origin is on GitHub
```

The steps in order (code: scripts/release.py release):

1. **Check.** The tree must be clean, and the version must be newer. The tag must not exist here or on `origin`. The branch must not be behind `origin`. With `--no-push`, the script skips the checks against `origin`. (code: scripts/release.py check_ready)
2. **Test.** Validate the plugin, and run its tests.
3. **Release commit.** Write the version to `orca-plugin.json`, commit it, and make an annotated tag.
4. **Catalog entry.** Ask Orca for the release entry of the commit. Check that it names the new version and `HEAD`.
5. **Catalog commit.** Add the entry to `orca-catalog.json`, validate the catalog, and commit it.
6. **Push.** Push the branch and the tag to `origin` in one atomic push. With `--no-push`, the script stops before this step. Thus the catalog never names a tag that `origin` does not have.
7. **GitHub release.** Make a GitHub release with notes, if `origin` is on GitHub and `gh` is installed. A failure here gives only a warning.

If a step before the push fails, the script deletes the tag and resets the branch to where it started. (code: scripts/release.py release)

## The catalog

`orca-catalog.json` lists each release, newest first. Each entry has the version, the commit and the content hash. It also has the access and the oldest Orca it needs. (code: orca-catalog.json)

`merge_catalog` applies these rules (code: scripts/release.py merge_catalog):

- The new release goes first.
- Older releases stay, so an older Orca can still install one that it supports.
- A release with the same version is replaced.
- A release whose commit is not in this repository is dropped.
- The list keeps at most 32 releases. (code: scripts/release.py MAX_RELEASES)
- Other plugins in the catalog stay as they are.

The catalog names the repository that `origin` points to. Thus a fork lists itself. (see README.md, Forks and copies)

## How a machine gets a release

```mermaid
flowchart LR
  repo["GitHub repository<br/>orca-catalog.json"] -->|"Orca checks the catalog"| orca["Orca on a machine"]
  orca --> access{"Does the release ask<br/>for more access?"}
  access -->|No| install["Install it, keep the approval"]
  access -->|Yes| hold["Hold it for the person to review"]
```

Orca reads the catalog, not the GitHub releases. The GitHub release is for people only. (code: scripts/release.py release)

For when Orca checks and installs, see [RUNBOOK.md, Updates](../../../RUNBOOK.md#updates). This page does not repeat those times, because Orca controls them.

## Release rules for developers

- Release only from `main`, the branch that the catalog names.
- Do not edit `orca-catalog.json` by hand. The script writes it.
- A change to access, commands or the status bar item makes the update wait for approval on every machine. Plan such changes with care.

Next: [Testing](07-testing.md)
