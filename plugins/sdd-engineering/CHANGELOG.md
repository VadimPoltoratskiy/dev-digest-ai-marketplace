# Changelog

All notable changes to `sdd-engineering` are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/); versions follow [SemVer](https://semver.org/).

## [1.1.0] - 2026-07-17
Minor, backwards-compatible: `spec-creator` now enforces a requirement-coverage gate — it does not report a spec done while any mandatory requirement lacks a covering acceptance criterion (`AC-N`); an uncoverable requirement is surfaced under `[NEEDS CLARIFICATION]` instead of being dropped. Added the gate to Step 6 (gap-analysis), Step 7 (self-check), Guardrails, and the Definition of done, plus a matching 1.1.0 behavior eval. All 1.0.0 stage promises are unchanged.

## [1.0.0] - 2026-07-17
Initial release. Four SDD agents (spec-creator, implementation-planner, implementer, plan-verifier), the Run Plan skill, the `/implement` command, the Retro workflow (workflow-retro), and the generalized engineering-insights skill. Extracted from DevDigest and put through an editorial pass: DevDigest-specific module names/paths removed (agents now discover the repo's own structure), shared skills and cross-agent dispatches referenced via `plugin:artifact` namespaces, and dependencies pinned to `engineering-paved-path@^1.0.0`, `research-tools@^1.0.0`, and `architecture-review@^1.0.0`. See COMPATIBILITY.md.
