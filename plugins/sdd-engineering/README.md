# sdd-engineering

**Spec-Driven Development Engineering** — the SPEC → PLAN → implement → verify → retro
loop, packaged as installable Claude Code agents, a skill, and a command.

The idea: separate **WHAT** from **HOW**, write each down as an artifact, and treat each
artifact as immutable ground truth for the step that follows. This kills scope creep and
redundant design work, and makes every step reviewable on its own.

```
/plugin install sdd-engineering@dev-digest-ai-marketplace
```

Depends on three plugins from this marketplace (see [COMPATIBILITY.md](./COMPATIBILITY.md) for the
resolved graph):

- [`engineering-paved-path`](../engineering-paved-path)`@^1.0.0` — the standards skills the agents
  apply while working (referenced as `engineering-paved-path:<skill>`);
- [`research-tools`](../research-tools)`@^1.0.0` — `research-tools:researcher` / `:brainstorm`,
  which spec-creator and implementation-planner delegate to for grounding;
- [`architecture-review`](../architecture-review)`@^1.0.0` — `architecture-review:architecture-reviewer`,
  the qualitative gate the Run Plan skill runs.

## How it all works together

```
 sdd-engineering:spec-creator ──▶ sdd-engineering:implementation-planner ──▶ sdd-engineering:implementer ──▶ sdd-engineering:plan-verifier ──▶ architecture-review:architecture-reviewer
   SPEC-NN.md          PLAN.md                code+tests      VERIFICATION.md      findings report
  WHAT (never HOW)   HOW (never WHAT)                        mechanical gate     qualitative gate
        ▲                                        │  ▲              │                    │
        └───── research-tools:researcher ───────────────────┘  └──── Run Plan orchestrates ────────┘
                supports spec & plan decisions           sdd-engineering:implementer → verify → review

                              workflow-retro (Retro): append-only ledger, run at merge time
```

Each arrow is a **handoff**: the downstream step reads the upstream artifact as ground
truth and never rewrites it. `sdd-engineering:spec-creator` owns WHAT; `sdd-engineering:implementation-planner` owns HOW;
they never cross that line.

### The agents

| Agent | Reads | Produces | Role |
|-------|-------|----------|------|
| **sdd-engineering:spec-creator** | request, source, contracts | `SPEC-NN.md` | Define **WHAT**, never HOW. EARS acceptance criteria, goals/non-goals, diagrams, contracts. Surfaces ambiguity as `[NEEDS CLARIFICATION]` instead of guessing. |
| **sdd-engineering:implementation-planner** | `SPEC-NN.md` (or a direct request) | `PLAN.md` | Define **HOW**, never re-define WHAT. Phased tasks, execution mode (single- vs multi-agent). Never writes specs. |
| **sdd-engineering:implementer** | `PLAN.md` | code + tests | Execute one phase. Writes code and makes tests pass — nothing else. Runs in parallel, one per independent phase. |
| **sdd-engineering:plan-verifier** | `PLAN.md` + the code | `VERIFICATION.md` | Adversarial, mechanical gap detection: was every task actually delivered? Finds gaps, does not confirm success. |

The **architecture-review:architecture-reviewer** (qualitative gate) ships in the separate
[`architecture-review`](../architecture-review) plugin; the **research-tools:researcher** (grounding
before spec/plan) ships in [`research-tools`](../research-tools).

### The skill — Run Plan

`Run Plan` (`skills/run-plan`, and the equivalent `/implement` command) is the execution
half. Given an existing `PLAN.md`, it:

1. spawns **sdd-engineering:implementer**(s) — parallel by phase in multi-agent mode, sequential in
   single-agent mode;
2. runs **sdd-engineering:plan-verifier** as a cheap, fail-fast mechanical gate (max 3 fix iterations);
3. runs **architecture-review:architecture-reviewer** as a qualitative gate, only after a mechanical PASS
   (max 2 fix iterations);
4. stops and summarizes.

It **never commits** — the working tree is left for you to review — and it does not run
`test-writer`, `security-reviewer`, or `research-tools:doc-writer`; those are surfaced as manual
follow-ups.

### The skill — Engineering Insights

`engineering-insights` (`/engineering-insights`) captures verified session learnings into the
repository's own `INSIGHTS.md` file(s) so knowledge compounds between sessions. It **discovers**
where insights live in the current repo rather than assuming a fixed layout. Optional — include it
when the team wants to persist findings across runs.

### The workflow — Retro

`workflow-retro` (`/workflow-retro`) runs at merge or feature completion. It collects
git-diff statistics, runs tests only for the packages you touched, and appends **one** row
plus **one** prose section to a team ledger. The ledger is strictly **append-only** — it
never overwrites, reorders, or reformats existing entries — so it stays an immutable,
chronological record of shipped work.

## Typical loop

```
# 1. WHAT — write the spec (in its own chat)
@spec-creator  ...describe the feature...            →  SPEC-01.md

# 2. HOW — turn the spec into a plan
@implementation-planner SPEC-01.md                   →  PLAN-01.md

# 3. Build it through the gates
/run-plan PLAN-01.md          # or: /implement PLAN-01.md

# 4. At merge time
/workflow-retro
```

## Provenance

These agents, the command, and the Retro workflow are extracted from the
[DevDigest](https://github.com/VadimPoltoratskiy/dev-digest) project's `.claude/`
directory and put through an editorial pass: DevDigest-specific module names and paths were
removed, so the agents **discover** each repository's own structure (its components, architecture
docs, and `INSIGHTS.md`) instead of assuming a fixed layout. Shared skills and cross-agent
dispatches are referenced with an explicit `plugin:artifact` namespace.
