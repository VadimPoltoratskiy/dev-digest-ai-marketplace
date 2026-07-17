# Plugin Guidelines

Rules a plugin in this marketplace must follow. A pull request that violates any
**MUST** is blocked; the `site-build` workflow enforces the machine-checkable ones via
`node scripts/build-index.mjs --check`.

## Naming

- Plugin directory name = `plugin.json` `name` = the `name` in
  [`.claude-plugin/marketplace.json`](../.claude-plugin/marketplace.json). All three
  **MUST** match.
- Names are lowercase kebab-case: `sdd-engineering`, `research-tools`. No spaces, no
  uppercase, no version suffix.
- Agent, command, and skill names are lowercase kebab-case too, and unique within a
  plugin.

## Mandatory plugin structure

```
plugins/<name>/
├── .claude-plugin/plugin.json     # MUST
├── README.md                      # MUST — what it is, how to use, how parts fit
├── CHANGELOG.md                   # MUST — Keep a Changelog format (see RELEASES.md)
├── agents/*.md                    # optional — one subagent per file
├── commands/*.md                  # optional — one slash command per file
├── skills/<skill>/SKILL.md        # optional — one folder per skill (+ examples.md, references.md)
└── hooks/hooks.json               # optional — event hooks
```

A plugin with **no** agents/commands/skills/hooks is rejected — it must ship at least one
artifact.

## `plugin.json` fields

| Field | Required | Notes |
|-------|----------|-------|
| `name` | ✅ | kebab-case, matches dir + marketplace |
| `version` | ✅ | SemVer `MAJOR.MINOR.PATCH` (see [RELEASES.md](./RELEASES.md)) |
| `description` | ✅ | one sentence, no trailing version |
| `author` | ▲ | `{ "name", "url" }` |
| `keywords` | ▲ | lowercase; drive site facets and search |
| `compatibility` | ▲ | e.g. `"Claude Code >= 2.0"` |
| `dependencies` | ▲ | array of plugin names (or `plugin:artifact`) in **this** marketplace |
| `license`, `homepage` | ◦ | recommended |

✅ required · ▲ strongly recommended · ◦ optional

## Frontmatter for artifacts

- **Agents** (`agents/*.md`): `name`, `description`, `model`, `tools` (comma list or YAML
  list). Optional `skills:` list referencing skills from a dependency.
- **Commands** (`commands/*.md`): `name`, `description`, `argument-hint`, `allowed-tools`.
- **Skills** (`skills/<name>/SKILL.md`): `name`, `description`. Optional
  `allowed-tools`, `user-invocable`.

The build index reads this frontmatter — keep it valid YAML between the opening and
closing `---`.

## Dependency declaration

- Reusable skills live **only** in [`engineering-paved-path`](../plugins/engineering-paved-path).
  Do not copy a shared skill into your plugin — depend on it.
- Declare every cross-plugin need in `plugin.json` `dependencies`, **with a version constraint**:
  `"engineering-paved-path@^1.0.0"`. Every entry **MUST** resolve to a plugin in this marketplace
  (checked by `--check`).
- **Namespace every shared reference** as `plugin:artifact`. In agent frontmatter, skills are
  `engineering-paved-path:<skill>` (never a bare `react-best-practices`); cross-agent dispatches
  are `research-tools:researcher`, `architecture-review:architecture-reviewer`,
  `sdd-engineering:implementer`, etc. A referenced plugin must be the artifact's own plugin or a
  declared dependency. `node scripts/preload-smoke.mjs` enforces this — run it before opening a PR.
- Depend on the smallest thing you need; a plugin-level dependency (`engineering-paved-path@^1.0.0`)
  makes all of that plugin's skills available to reference.

## Prohibited

- **No secrets.** No API keys, tokens, private keys, connection strings. The `--check`
  secret scan blocks common patterns; do not work around it.
- **No absolute paths.** No `/Users/...`, `/home/...`, or `C:\...`. Use paths relative to
  the user's project. (`--check` flags these.)
- No network calls or code that runs on install. Skills provide context; agents/commands
  act only when invoked.

## Before you open the PR — required checks

1. `node scripts/build-index.mjs --check` passes (schema, unique names, deps, secrets).
   `node scripts/preload-smoke.mjs` passes (every namespaced skill/agent reference resolves).
2. `node scripts/build-index.mjs` builds and you spot-checked the plugin locally in the
   [site](./SITE-SPEC.md).
3. Evals / manual test: install the plugin into an existing project and exercise each new
   agent/command/skill at least once.
4. Update test: bump the version and confirm `/plugin update` picks up the change.
5. `CHANGELOG.md` has an entry for the new version.

## PR checklist

Copy this into the PR description:

```
- [ ] What changed (plugins/artifacts added or modified)
- [ ] Why this is NOT a breaking change (or: it is — MAJOR bump + migration notes)
- [ ] Permissions added (tools / allowed-tools per artifact)
- [ ] Dependencies added (and why)
- [ ] `build-index.mjs --check` passes
- [ ] CHANGELOG.md updated
```

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full proposal→PR flow and
[SECURITY.md](./SECURITY.md) for the permissions and secrets policy.
