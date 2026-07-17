# Compatibility

What `sdd-engineering` needs to run as tested, and how it degrades when those pieces are missing.

## Runtime

- **Claude Code ≥ 2.0** (plugin marketplaces, subagents, and skills).

## Dependency plugins

`sdd-engineering` declares these in `plugin.json`; the installer resolves them from the same
marketplace. The graph the installer should show before install:

```
sdd-engineering@1.0.0
├── engineering-paved-path@^1.0.0
├── research-tools@^1.0.0
└── architecture-review@^1.0.0
    └── engineering-paved-path@^1.0.0   # one shared installation
```

| Dependency | Range | Why it's needed |
|------------|-------|-----------------|
| `engineering-paved-path` | `^1.0.0` | The standards skills the agents apply while working (namespaced as `engineering-paved-path:<skill>` in agent frontmatter). |
| `research-tools` | `^1.0.0` | `sdd-engineering:spec-creator` and `:implementation-planner` delegate to `research-tools:researcher` / `:brainstorm` for grounding. |
| `architecture-review` | `^1.0.0` | The Run Plan skill runs `architecture-review:architecture-reviewer` as the qualitative gate. |

Because all three resolve `engineering-paved-path@^1.0.0`, it is installed **once** and shared.

## Models

The agents are pinned to the models they were tested with — do not assume substitutes behave
identically:

| Agent | Model |
|-------|-------|
| `spec-creator` | `claude-opus-4-8` |
| `architecture-reviewer` (in `architecture-review`) | `claude-opus-4-8` |
| `implementation-planner`, `implementer`, `plan-verifier` | `claude-sonnet-4-6` |

## Degradation — what happens when pieces are missing

- **A dependency plugin is not installed** → the workflow step that dispatches its agent (a
  research delegation, or the architecture-review gate) cannot run. Install the full graph above,
  or expect that stage to be skipped.
- **A paved-path skill is missing** (e.g. a partial install of `engineering-paved-path`) → the
  runtime **skips the missing skill with a warning** and the agent proceeds without those rules.
  Its output will differ from what was validated in DevDigest — the skill rules are how the agents
  were tuned. Keep `engineering-paved-path` complete.
- **The target repository documents no architecture rules** → `architecture-reviewer` falls back
  to the general rule sets from the paved-path skills and says so in its verdict; it is then
  reviewing against best-practice defaults, not project-specific law.

Run `node scripts/preload-smoke.mjs` (see `evals/`) to confirm every namespaced skill/agent
reference resolves before you rely on the workflow.
