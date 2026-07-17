# Site Specification

The catalog site ([`site/`](../site)) is a static, client-side single-page app that lets
anyone search the marketplace and copy an install command. No backend — the entire index
is assembled in CI and the search runs in the browser.

**Design source of truth:** [`docs/design/Catalog.dc.html`](./design/Catalog.dc.html) — a
design-tool mockup. `site/` is a faithful port of it: the CSS theme system, the six
screens, and the search/facet/release logic are reproduced; the proprietary design runtime
is replaced by plain React (CDN), Ukrainian placeholder strings by English, and the sample
data by a `fetch('./index.json')`.

## Build

`scripts/build-index.mjs` scans `plugins/` and writes `site/index.json`:

- reads each `plugin.json`, `README.md`, `CHANGELOG.md`;
- reads artifact frontmatter/body from `agents/`, `commands/`, `skills/*/SKILL.md`,
  `hooks/hooks.json`;
- emits `{ marketplace, entries[], plugins{}, releases[] }`.

`index.json` is **generated** (git-ignored) — never edit it by hand. Regenerate with
`node scripts/build-index.mjs`.

## Index model (the contract between build script and site)

```jsonc
{
  "marketplace": { "name", "repo", "generatedAt" },
  "entries": [ /* one per plugin + one per artifact */ ],
  "plugins":  { "<name>": { /* the plugin entry, keyed */ } },
  "releases": [ { "displayName", "version", "date", "summary", "plugin" } ]
}
```

**Plugin entry:** `id:"plugin:<name>"`, `kind:"plugin"`, `name`, `displayName`,
`description`, `plugin`, `keywords[]`, `author`, `version`, `rawVersion`, `updated`,
`compatibility`, `installText`, `githubUrl`, `bodyText`, `readme[]`, `changelog[]`,
`deps[]`, `counts{skill,agent,command,hook,mcp}`, `invocation:""`.

**Artifact entry:** `id:"<kind>:<plugin>/<name>"`, `kind`, `name`, `displayName`,
`description`, `plugin`, `keywords[]`, `author`, `version`, `rawVersion`, `updated`,
`installText`, `githubUrl`, `bodyText`, `body[]`, `invocation` (`/name` for commands,
`@name` for agents, `""` for skills/hooks), `tools[]`.

`releases[]` is derived from every plugin's `CHANGELOG.md`, newest first.

## Screens

| Screen | Shows |
|--------|-------|
| **Home** | Hero + search, keyword chips, stat tiles per kind, "What's new" (latest 4 releases), "Browse by type" |
| **Search** | Query box, facet sidebar (Type / Keywords / Author), sort (relevance / name / updated), result cards |
| **Plugin detail** | Header + install copy, "Plugin contents" grouped by kind, Dependencies, README, Changelog |
| **Artifact detail** | Kind + invocation, Tools/permissions, install copy, Documentation (body) |
| **What's new** | Full release feed, newest first |
| **Getting started** | 3-step connect guide (`marketplace add` → `plugin install` → `marketplace update`) |
| **⌘K palette** | Fuzzy jump-to-artifact; **Toast** confirms clipboard copies |

## Search behavior

Per-token scoring (every token must match somewhere): name ×5, name-prefix ×3, keywords
×3, description ×2, body ×1. Facets filter by kind, keyword (any-of), and author. Sort by
relevance, name, or last-updated. All in-browser over `entries[]`.

## Theming

Ported from the mockup: OKLCH design tokens, dark default with a light theme
(`[data-theme="light"]`), per-kind accent colors, IBM Plex Sans/Mono. Theme toggles in the
header; responsive down to a single column on narrow viewports.

## Local preview

```
node scripts/build-index.mjs      # writes site/index.json
cd site && python3 -m http.server 8000
# open http://localhost:8000
```
