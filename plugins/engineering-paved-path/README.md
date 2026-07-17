# engineering-paved-path

The team's **paved path** — a library of reusable engineering skills that other plugins
depend on as a single source of truth. Skills provide *context* (rules, conventions,
decision trees); they do not perform actions. Claude loads them **on demand** when a task
is relevant, so they add no cost until they are needed.

```
/plugin install engineering-paved-path@dev-digest-ai-marketplace
```

This plugin ships **no agents and no commands** — only skills. Other plugins in this
marketplace (`sdd-engineering`, `research-tools`, `architecture-review`) declare it as a
dependency and reuse these skills instead of duplicating them.

## Skills

Organized by the source project's categories:

| Category | Skills |
|----------|--------|
| **Shared** | `mermaid-diagram` |
| **Workflow** | `pr-self-review`, `dependency-checker` |
| **Full-stack** | `security`, `zod`, `typescript-expert` |
| **Backend** | `fastify-best-practices`, `drizzle-orm-patterns`, `postgresql-table-design`, `onion-architecture` |
| **Frontend** | `next-best-practices`, `react-best-practices`, `react-testing-library`, `ui-architecture` |

Each skill is a folder with a `SKILL.md` (required) and optional `examples.md` /
`references.md` / `rules/` supporting files.

## How skills are reused

Agents in the other plugins reference these skills by name (for example,
`architecture-review:architecture-reviewer` applies `onion-architecture`, `ui-architecture`, and `security`).
Keeping them in one plugin means one source of truth: fix a rule once and every consumer
gets it. Declare the dependency in your plugin's `plugin.json`:

```json
{ "dependencies": ["engineering-paved-path"] }
```

## Provenance

Extracted from the [DevDigest](https://github.com/VadimPoltoratskiy/dev-digest) project's
`.claude/skills/`. Some skills reference DevDigest's stack and structure — treat them as
worked reference examples and adapt to your project.
