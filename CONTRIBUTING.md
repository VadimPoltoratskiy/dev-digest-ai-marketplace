# Contributing

This repo is designed so a new author can prepare a pull request **without verbal
explanations** — the rules are written down. Start here, then follow
[docs/PLUGIN-GUIDELINES.md](./docs/PLUGIN-GUIDELINES.md).

## From proposal to pull request

1. **Propose.** Open an issue describing the plugin or change: what it does, which
   agents/commands/skills it adds, and what it depends on. For a small fix to an existing
   plugin, skip straight to a PR.
2. **Build it** under `plugins/<name>/` following the mandatory structure and naming in
   [PLUGIN-GUIDELINES.md](./docs/PLUGIN-GUIDELINES.md). Reuse skills from
   [`engineering-paved-path`](./plugins/engineering-paved-path) via `dependencies` instead
   of copying them.
3. **Register** the plugin in [`.claude-plugin/marketplace.json`](./.claude-plugin/marketplace.json).
4. **Document.** Write the plugin's `README.md` (what it is, how the parts fit) and add a
   `CHANGELOG.md` entry (see [RELEASES.md](./docs/RELEASES.md)).
5. **Verify locally** (see below).
6. **Open the PR** with the checklist filled in.

## Verify before you push (required)

```
node scripts/build-index.mjs --check     # manifests, unique names, deps, secrets/paths
node scripts/build-index.mjs             # build the index
cd site && python3 -m http.server 8000   # spot-check your plugin in the catalog
```

Also: install the plugin into a real project and exercise each new artifact once, and
confirm `/plugin update` picks up a version bump.

## Naming & structure (short version)

- Directory name = `plugin.json` name = marketplace name — all lowercase kebab-case.
- Every plugin ships `.claude-plugin/plugin.json`, `README.md`, `CHANGELOG.md`, and at
  least one artifact.
- No secrets. No absolute paths. Declare minimal tool permissions.

Full rules, `plugin.json` fields, and frontmatter requirements:
[docs/PLUGIN-GUIDELINES.md](./docs/PLUGIN-GUIDELINES.md).

## PR checklist

```
- [ ] What changed (plugins/artifacts added or modified)
- [ ] Why this is NOT a breaking change (or: it is — MAJOR bump + migration notes)
- [ ] Permissions added (tools / allowed-tools per artifact)
- [ ] Dependencies added (and why)
- [ ] `node scripts/build-index.mjs --check` passes
- [ ] CHANGELOG.md updated
```

A code owner ([CODEOWNERS](./CODEOWNERS)) reviews and, once green, merges and tags the
release. See the [security policy](./docs/SECURITY.md) for permissions and secrets rules.
