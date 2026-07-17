# Security Policy

Plugins run inside a developer's Claude Code session with real tool access. This document
covers the permissions model, the secrets policy, and what happens when a dangerous release
is found.

## Permissions model

- Every agent and command declares the tools it may use (`tools` / `allowed-tools` in
  frontmatter). Declare the **minimum** needed. A read-only reviewer (e.g.
  `architecture-reviewer`, `researcher`) declares no write tools.
- Skills provide **context only** — they never carry tool grants or execute actions.
- Hooks (`hooks/hooks.json`) run automatically on events. They receive the highest scrutiny
  in review: a hook that runs shell commands must be obviously safe, scoped, and reversible.
- Reviewers check that the declared permissions match what the artifact actually does.
  Over-broad grants (e.g. `Bash` on a skill that only reads) are sent back.

## Secrets policy

- **Never** commit secrets: API keys, tokens, private keys, passwords, or connection
  strings — in code, frontmatter, examples, or fixtures.
- `node scripts/build-index.mjs --check` scans every artifact and README for common secret
  patterns (private keys, AWS keys, GitHub/Slack/API tokens) and for absolute filesystem
  paths, and fails CI on a match. Do not obfuscate to bypass it.
- Use placeholders in examples: `DATABASE_URL=postgres://user:pass@host/db`,
  `API_KEY=<your-key>`.

## Reporting a vulnerability

- Do **not** open a public issue for an exploitable problem in a plugin.
- Email the marketplace owner (see [`../CODEOWNERS`](../CODEOWNERS)) with the plugin, the
  version, and reproduction steps. Expect an acknowledgement within a few business days.

## Response to a dangerous release

When a released plugin version is found to be unsafe (leaks data, runs destructive
commands, ships a secret, or grants unexpected access):

1. **Contain.** A maintainer (see CODEOWNERS) opens a `SECURITY` issue and immediately
   yanks the bad version by running the **`rollback` workflow** (Actions → *rollback*), or
   `node scripts/release.mjs rollback <plugin> --delete-tag` locally — see the yank/rollback
   procedure in [RELEASES.md](./RELEASES.md#yank--rollback). Rollback restores the last known-good
   content from its tag; the blue pin makes the target unambiguous.
2. **Fix forward.** Land the fix and publish a new **PATCH** (or **MAJOR** if the fix is
   breaking). Never re-publish the same version number with different content.
3. **Disclose.** Add a `CHANGELOG.md` entry describing the issue, affected versions, and
   the fixed version. Note it in [RELEASES.md](./RELEASES.md) if users must take action.
4. **Follow up.** If a secret was exposed, treat it as compromised and rotate it — removing
   it from git history is not enough.
