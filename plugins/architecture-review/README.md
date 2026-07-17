# architecture-review

A read-only **Architecture Reviewer** agent that checks a code change against the
project's architectural rules and returns a structured finding report. It **never writes
or modifies files**.

```
/plugin install architecture-review@dev-digest-ai-marketplace
```

Depends on [`engineering-paved-path`](../engineering-paved-path) for the rules it applies:
`onion-architecture`, `ui-architecture`, `next-best-practices`, and `security`.

## Agent

| Agent | Invocation | Role |
|-------|------------|------|
| **architecture-review:architecture-reviewer** | `@architecture-reviewer` | Checks a change against onion-architecture layer boundaries (routes → service → repository → adapters), frontend placement rules, RSC boundaries, and security patterns. Returns findings by severity (CRITICAL / WARNING / SUGGESTION) with a merge verdict. Read-only. |

## Where it fits in SDD

This is the **qualitative gate** of the [`sdd-engineering`](../sdd-engineering) loop. The
`Run Plan` skill runs it *after* the mechanical `sdd-engineering:plan-verifier` gate passes, scoped to the
change's diff, and loops CRITICAL/WARNING findings back to the sdd-engineering:implementer (capped at 2
iterations).

## Provenance

Extracted from the [DevDigest](https://github.com/VadimPoltoratskiy/dev-digest) project's
`.claude/agents/architecture-reviewer.md`.
