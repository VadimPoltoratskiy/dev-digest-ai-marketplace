# Releases

How versions, tags, updates, and rollbacks work in this marketplace.

## Versioning (SemVer)

Every plugin is versioned independently with `MAJOR.MINOR.PATCH` in its `plugin.json` and
mirrored in the marketplace manifest.

| Bump | When |
|------|------|
| **MAJOR** | Breaking change: an agent/command/skill is removed or renamed, an invocation or argument contract changes, or a new required permission/dependency is added. |
| **MINOR** | Backwards-compatible addition: a new agent/command/skill, or new optional behavior. |
| **PATCH** | Backwards-compatible fix: wording, bug fixes, prompt tweaks — no interface change. |

Pre-1.0 (`0.x`) plugins may break on MINOR; say so in the plugin README.

## CHANGELOG

Each plugin keeps a `CHANGELOG.md` in [Keep a Changelog](https://keepachangelog.com/)
style. `scripts/build-index.mjs` parses these headings to build the site's "What's new"
feed, so the format matters:

```markdown
## [1.1.0] - 2026-08-01
Added the `plan-lint` skill; researcher now cites line ranges.
```

The heading pattern is `## [<version>] - <YYYY-MM-DD>`. The date is what the site shows as
"updated".

## Tags

Releases are tagged per plugin: `<plugin-name>-v<version>`, e.g.
`sdd-engineering-v1.1.0`. Tag the commit that bumps the version and updates the CHANGELOG.

```
git tag sdd-engineering-v1.1.0
git push origin sdd-engineering-v1.1.0
```

## Dependencies & version constraints

Plugins declare dependencies on each other with a **version range** in `plugin.json`, e.g.
`"engineering-paved-path@^1.0.0"`. The installer resolves the graph and installs each shared
dependency once:

```
sdd-engineering@1.0.0
├── engineering-paved-path@^1.0.0
├── research-tools@^1.0.0
└── architecture-review@^1.0.0
    └── engineering-paved-path@^1.0.0   # one shared installation
```

Because dependents pin a **`^`** range, a compatible MINOR/PATCH release of a dependency is picked
up on update; a MAJOR release of a dependency (a breaking change) requires bumping the dependents'
ranges in the same release. Shared skills and cross-agent dispatches are referenced with a
`plugin:artifact` namespace; `node scripts/preload-smoke.mjs` verifies every such reference
resolves against the declared dependencies before release.

## `marketplace update` vs `plugin update`

These are different operations — know which one you need:

- **`/plugin marketplace update`** refreshes the *list of sources* — it re-reads
  `marketplace.json` so newly added or removed plugins appear. It does **not** upgrade
  installed plugin code.
- **`/plugin update <name>@dev-digest-ai-marketplace`** upgrades the *code* of one
  installed plugin to the latest version from its source.

Typical flow after a release: run `marketplace update` (to pick up catalog/version
changes), then `plugin update <name>` for each plugin you use.

## Yank / rollback

To pull a bad version (see [SECURITY.md](./SECURITY.md#response-to-a-dangerous-release)):

1. Revert the plugin's `version` in `plugin.json` and `marketplace.json` to the last
   known-good number, or land a superseding PATCH — never re-publish a version number with
   different content.
2. Delete the bad tag if one was pushed: `git push origin :refs/tags/<plugin>-v<bad>`.
3. Announce in the plugin `CHANGELOG.md` and tell users to
   `/plugin update <name>@dev-digest-ai-marketplace` (or pin to the good version).

## Who can release

Only the maintainers listed in [`../CODEOWNERS`](../CODEOWNERS) may approve and tag a
release. Contributors open PRs; a code owner reviews, merges, and tags.
