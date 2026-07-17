# Changelog

All notable changes to `sdd-engineering` are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/); versions follow [SemVer](https://semver.org/).

## [1.0.0] - 2026-07-17
Initial release. Four SDD agents (spec-creator, implementation-planner, implementer, plan-verifier), the Run Plan skill, the `/implement` command, the Retro workflow (workflow-retro), and the generalized engineering-insights skill. Extracted from DevDigest and put through an editorial pass: DevDigest-specific module names/paths removed (agents now discover the repo's own structure), shared skills and cross-agent dispatches referenced via `plugin:artifact` namespaces, and dependencies pinned to `engineering-paved-path@^1.0.0`, `research-tools@^1.0.0`, and `architecture-review@^1.0.0`. See COMPATIBILITY.md.
