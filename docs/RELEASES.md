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

Releases are tagged per plugin: `<plugin-name>--v<version>` (a **double dash** before `v`), e.g.
`sdd-engineering--v1.1.0`. This is the convention the `release` workflow and `scripts/release.mjs`
both rely on — the tag is the immutable pointer to the exact commit users install, and rollback
restores content *from* it. Tag the commit that bumps the version and updates the CHANGELOG.

```
git tag sdd-engineering--v1.1.0
git push origin sdd-engineering--v1.1.0
```

## Automatic releases on merge to `main`

The **`release-on-main`** workflow closes the loop so a merge publishes a release without a
manual tag push:

- **Auto-patch** — if a plugin's files changed since its last tag but its version was *not*
  bumped in the PR, the workflow bumps the **PATCH** (`x.y.Z` → `x.y.Z+1`) via
  `node scripts/release.mjs bump`, commits the updated `plugin.json` / `marketplace.json` /
  `channels.json` / `CHANGELOG.md` back to `main` (a `github-actions[bot]` commit whose notes
  are the plugin's commit subjects), then tags and publishes the Release.
- **Release-as-is** — if a version *was* bumped in the PR (a manual edit, or `canary` → `promote`)
  so its `<plugin>--v<version>` tag doesn't exist yet, the workflow just tags and releases that
  version — no extra bump.
- **Skip** — plugins whose content is unchanged and already tagged are left alone, so an
  infra-only merge (nothing under `plugins/`) releases nothing.

MINOR and MAJOR bumps stay deliberate: set the target version in the PR (edit the manifests via
`scripts/release.mjs`, or use `canary` → `promote`) and the workflow releases exactly that. The
bot's own commit is skipped by the workflow's author guard, so it never loops; `pages` and
`site-build` still run on it to rebuild and validate the index.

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

## Release channels, canary, and blue-green

Release state is recorded in **`.claude-plugin/channels.json`** — the *ledger* — and every change
to it goes through **`scripts/release.mjs`** (never edit versions by hand). The ledger tracks:

```jsonc
{
  "stable": {
    "live": "green",                         // which color the stable channel serves
    "green": { "sdd-engineering": "1.1.0", … },  // currently promoted pins
    "blue":  { "sdd-engineering": "1.0.0", … }   // previous known-good — the rollback target
  },
  "canary": { "sdd-engineering": "1.2.0-rc.1" }  // sparse: only plugins in pre-release
}
```

CI enforces the invariant `stable[live]` pin == `plugin.json` version == `marketplace.json` version
for every plugin (`node scripts/release.mjs --check`, wired into `site-build`). Inspect state with
`node scripts/release.mjs status`.

### Canary (opt-in pre-releases)

Canary versions live on a dedicated **`canary` git branch**, published by the `canary` workflow
(`node scripts/release.mjs canary <plugin> <version>`, e.g. `1.2.0-rc.1`). Users opt in by adding
the marketplace at that branch — **stable installs are untouched**:

```
/plugin marketplace add VadimPoltoratskiy/dev-digest-ai-marketplace@canary
```

They then get the pre-release on the next `/plugin update`. The catalog site badges any plugin with
a live canary.

### Blue-green promote (and instant rollback)

Promoting a soaked candidate to stable is a **blue-green flip**:

```
node scripts/release.mjs promote sdd-engineering   # green→blue (save known-good), candidate→green, live=green
```

The outgoing known-good pins are preserved as **blue**, so a rollback is just re-pointing to blue —
no scramble to reconstruct the last good state. Commit the change, then tag the release
(`git tag sdd-engineering--v1.1.0 && git push origin sdd-engineering--v1.1.0`).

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

Rollback is scripted and CI-triggerable (see
[SECURITY.md](./SECURITY.md#response-to-a-dangerous-release)). Because a version here is a git tag,
rollback restores the plugin's **content** from the known-good tag — not just the version number.

**Push-button (preferred):** run the **`rollback`** workflow (Actions → *rollback* →
*Run workflow*) with the plugin name, an optional target version (blank = the blue pin), and whether
to delete the bad tag. It runs the CLI, regenerates the index, and opens a PR to review and merge.

**Local / manual:**

```
node scripts/release.mjs rollback sdd-engineering            # revert to the blue (previous) pin
node scripts/release.mjs rollback sdd-engineering 1.0.3      # revert to an explicit known-good version
node scripts/release.mjs rollback sdd-engineering --delete-tag   # …and delete the bad local tag
```

This restores `plugins/<plugin>` from the `<plugin>--v<target>` tag, reconciles the version in
`plugin.json`/`marketplace.json`/the ledger, and prepends a "Yanked … reverted to …" CHANGELOG note.
Then commit and push; for a tag already on the remote, delete it with
`git push origin :refs/tags/<plugin>--v<bad>`. Never re-publish a version number with different
content — roll back to a good version or land a superseding PATCH. Announce in the plugin
`CHANGELOG.md` and tell users to `/plugin update <name>@dev-digest-ai-marketplace`.

## Who can release

Only the maintainers listed in [`../CODEOWNERS`](../CODEOWNERS) may approve and tag a
release. Contributors open PRs; a code owner reviews, merges, and tags.
