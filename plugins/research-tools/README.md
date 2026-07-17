# research-tools

Read-only **research** agents that gather grounded context *before* specs and plans are
written. They investigate, cite, and report — they never modify files.

```
/plugin install research-tools@dev-digest-ai-marketplace
```

Update later with `/plugin update research-tools@dev-digest-ai-marketplace`.

Depends on [`engineering-paved-path`](../engineering-paved-path) (e.g. `mermaid-diagram`
for diagrams in reports).

## Agents

| Agent | Invocation | Role |
|-------|------------|------|
| **research-tools:researcher** | `@researcher` | Understand how something is implemented in the codebase, locate patterns/files, or gather information from the web before a decision. Returns a structured report with **cited sources**. Does not write files. |
| **research-tools:brainstorm** | `@brainstorm` | Generate multiple genuinely different solution options for an ambiguous change, score their trade-offs against the project's constraints, and recommend one. Feeds `sdd-engineering:implementation-planner`. |
| **research-tools:doc-writer** | `@doc-writer` | Turn existing code, a `PLAN.md`, or any input into structured documentation with Mermaid diagrams and file citations. |

## Where it fits in SDD

The **research-tools:researcher** supports the WHAT/HOW steps of the
[`sdd-engineering`](../sdd-engineering) loop: `sdd-engineering:spec-creator` and
`sdd-engineering:implementation-planner` lean on it to ground decisions in real code and real sources
rather than assumptions.

## Provenance

Extracted from the [DevDigest](https://github.com/VadimPoltoratskiy/dev-digest) project's
`.claude/agents/`.
