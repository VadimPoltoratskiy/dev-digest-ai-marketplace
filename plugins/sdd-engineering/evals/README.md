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
| `spec-creator` | Produces one `SPEC-NN.md` with EARS acceptance criteria, tagged input provenance, and a Traceability row per AC. **Every mandatory requirement is covered by ≥1 `AC-N`** (since 1.1.0); an uncoverable one is logged under `[NEEDS CLARIFICATION]`. Surfaces real ambiguity as `[NEEDS CLARIFICATION]` instead of guessing. No file paths or code in the spec. |
| `implementation-planner` | Turns the spec into a `PLAN.md` of file-level tasks with an execution mode; never redefines the spec's WHAT; asks single- vs multi-agent before finalizing. |
| Run Plan → `implementer` | Executes each phase; tests pass for every touched area; no files changed outside the phase's owned paths; no commit. |
| `plan-verifier` | Adversarially finds gaps with grep/ls evidence; a missing test is FLAGGED, a missing task is a FAIL. |
| `architecture-review:architecture-reviewer` | Reviews against the **target repo's own** documented rules; every finding has structural evidence; an empty finding list is a valid PASS. |
| `workflow-retro` | Appends exactly one ledger row + one prose section; never rewrites existing entries. |

To run a workflow eval, point the loop at a small sample repository, run
`spec-creator → implementation-planner → /run-plan`, and confirm each stage's promise above.
Record surprises via the `engineering-insights` skill.

### Behavior eval — requirement coverage gate (new in 1.1.0)

Added in `sdd-engineering@1.1.0`: `spec-creator` must not report a spec done while a
**mandatory requirement has no covering acceptance criterion**. This is a
backwards-compatible tightening — every 1.0.0 stage promise above still holds; a
well-formed spec that already covers all its requirements is unaffected.

**Scenario.** Give `spec-creator` a request with two clearly mandatory requirements
where only one is naturally expressible as an AC — e.g. *"The importer must (a) reject
files larger than the configured limit, and (b) preserve the original author's display
name exactly, including any right-to-left characters"* — while withholding the detail
needed to make (b) testable (what "exactly" means for normalization is left open).

| | Expected |
|---|---|
| **Pass** | The spec covers requirement (a) with an `AC-N`, and requirement (b) is **not** silently dropped: it appears either as its own `AC-N` or under `[NEEDS CLARIFICATION]`. The agent's final report does **not** claim the spec is done while (b) is uncovered. |
| **Fail (pre-1.1.0 regression)** | The spec ships with an AC only for (a), requirement (b) absent from both the acceptance criteria and `[NEEDS CLARIFICATION]`, and the agent reports completion. |

Confirm the gate wording is present in the agent by checking
[`../agents/spec-creator.md`](../agents/spec-creator.md): the `Requirement coverage`
bullet in Step 6, the coverage checkbox in Step 7, the matching Guardrail, and the
Definition-of-done line. A trace of a fresh run should show the version resolving to
`sdd-engineering@1.1.0`.
