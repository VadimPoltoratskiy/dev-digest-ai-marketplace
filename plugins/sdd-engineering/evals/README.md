# Evals — sdd-engineering

How the SDD workflow is checked before release. Two layers: a fast **preload smoke eval** that
runs in CI, and **workflow evals** that exercise the loop end-to-end.

## Preload smoke eval (CI)

`scripts/preload-smoke.mjs` (repo root) is the release gate for this extraction. It verifies that
every **namespaced reference** the workflow relies on actually resolves:

- every agent `skills:` entry is `plugin:skill`, its plugin is a declared dependency, and the
  skill exists;
- every `subagent_type` dispatch of a `<plugin>:<agent>` is reachable and the agent exists;
- no `plugin:artifact` mention anywhere is dangling (typo / stale name).

Run it locally:

```
node scripts/preload-smoke.mjs
```

This is what "check preload with a separate smoke eval" means in practice: if a paved-path skill
is renamed or a dependency is dropped, this fails **before** an agent silently runs without the
rules it was tuned with. It runs as its own step in `.github/workflows/site-build.yml`.

## Workflow evals (manual / local)

The DevDigest source ships a stack-specific vitest+pnpm eval harness; it is **not** ported here —
it depends on DevDigest's own packages and fixtures. Instead, validate the workflow against the
behaviors each stage promises:

| Stage | What "good" looks like |
|-------|------------------------|
| `spec-creator` | Produces one `SPEC-NN.md` with EARS acceptance criteria, tagged input provenance, and a Traceability row per AC. Surfaces real ambiguity as `[NEEDS CLARIFICATION]` instead of guessing. No file paths or code in the spec. |
| `implementation-planner` | Turns the spec into a `PLAN.md` of file-level tasks with an execution mode; never redefines the spec's WHAT; asks single- vs multi-agent before finalizing. |
| Run Plan → `implementer` | Executes each phase; tests pass for every touched area; no files changed outside the phase's owned paths; no commit. |
| `plan-verifier` | Adversarially finds gaps with grep/ls evidence; a missing test is FLAGGED, a missing task is a FAIL. |
| `architecture-review:architecture-reviewer` | Reviews against the **target repo's own** documented rules; every finding has structural evidence; an empty finding list is a valid PASS. |
| `workflow-retro` | Appends exactly one ledger row + one prose section; never rewrites existing entries. |

To run a workflow eval, point the loop at a small sample repository, run
`spec-creator → implementation-planner → /run-plan`, and confirm each stage's promise above.
Record surprises via the `engineering-insights` skill.
