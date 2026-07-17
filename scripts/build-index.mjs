#!/usr/bin/env node
// Scans plugins/ and emits site/index.json — the client-side search index the
// catalog SPA consumes. Entry/plugin/release shapes mirror docs/design/Catalog.dc.html.
//
//   node scripts/build-index.mjs           build and write site/index.json
//   node scripts/build-index.mjs --check   validate only, exit non-zero on problems
//
// Zero runtime dependencies — Node built-ins only.

import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = "https://github.com/VadimPoltoratskiy/dev-digest-ai-marketplace";
const MARKETPLACE = "dev-digest-ai-marketplace";
const CHECK = process.argv.includes("--check");

const problems = [];
const fail = (msg) => problems.push(msg);

// ---------- tiny helpers ----------
const read = (p) => readFileSync(p, "utf8");
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const listDirs = (p) => (isDir(p) ? readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : []);
const listFiles = (p, ext) => (isDir(p) ? readdirSync(p).filter((f) => f.endsWith(ext)) : []);

const titleCase = (slug) =>
  slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const clean = (s) => (s || "").replace(/\s+/g, " ").trim();

// Minimal frontmatter parser: `key: value`, folded `key: >`, and list `- item`.
function parseFrontmatter(text) {
  const m = /^---\s*\n([\s\S]*?)\n---\s*\n?/.exec(text);
  if (!m) return { data: {}, body: text };
  const body = text.slice(m[0].length);
  const data = {};
  const lines = m[1].split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2];
    if (val === ">" || val === "|" || val === ">-" || val === "|-") {
      const buf = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) buf.push(lines[++i].trim());
      data[key] = buf.join(" ");
    } else if (val === "") {
      // maybe a YAML list on following indented `- item` lines
      const items = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) {
        items.push(lines[++i].replace(/^\s*-\s+/, "").trim().replace(/^["']|["']$/g, ""));
      }
      data[key] = items.length ? items : "";
    } else {
      data[key] = val.replace(/^["']|["']$/g, "");
    }
  }
  return { data, body };
}

// Split a value that may be an array or a comma-separated inline string.
const toList = (v) =>
  Array.isArray(v) ? v : typeof v === "string" && v.trim() ? v.split(",").map((s) => s.trim()) : [];

// Turn a markdown body into display paragraphs + a flat search string.
function bodyParts(md, cap = 6) {
  const blocks = md.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const prose = [];
  let inFence = false;
  for (const b of blocks) {
    if (b.startsWith("```")) { inFence = !inFence; continue; }
    if (inFence) continue;
    if (/^(#|\||>|-|\*|\d+\.|```)/.test(b)) continue; // skip headings/tables/lists/quotes
    prose.push(clean(b));
    if (prose.length >= cap) break;
  }
  const bodyText = clean(md.replace(/```[\s\S]*?```/g, " ")).slice(0, 4000);
  return { body: prose, bodyText };
}

// Parse a Keep-a-Changelog file into [{version, date, summary}].
function parseChangelog(md) {
  const out = [];
  const re = /^##\s+\[?v?([0-9][0-9A-Za-z.\-]*)\]?\s*(?:[-–]\s*([0-9]{4}-[0-9]{2}-[0-9]{2}))?\s*$/gm;
  let m;
  const heads = [];
  while ((m = re.exec(md))) heads.push({ version: m[1], date: m[2] || "", idx: m.index, end: re.lastIndex });
  for (let i = 0; i < heads.length; i++) {
    const h = heads[i];
    const next = i + 1 < heads.length ? heads[i + 1].idx : md.length;
    out.push({ version: h.version, date: h.date, summary: clean(md.slice(h.end, next)) });
  }
  return out;
}

// ---------- load marketplace ----------
const mkPath = join(ROOT, ".claude-plugin", "marketplace.json");
if (!existsSync(mkPath)) { fail("missing .claude-plugin/marketplace.json"); done(); }
let marketplace;
try { marketplace = JSON.parse(read(mkPath)); }
catch (e) { fail(`marketplace.json is not valid JSON: ${e.message}`); done(); }

const declaredNames = new Set((marketplace.plugins || []).map((p) => p.name));

// ---------- load channel ledger ----------
// .claude-plugin/channels.json records release state: the live blue-green color, the
// green/blue version pins, and any canary (pre-release) pins. scripts/release.mjs owns it.
const chPath = join(ROOT, ".claude-plugin", "channels.json");
let channels = { stable: { live: "green", green: {}, blue: {} }, canary: {} };
if (existsSync(chPath)) {
  try { channels = JSON.parse(read(chPath)); }
  catch (e) { fail(`channels.json is not valid JSON: ${e.message}`); }
}
const stable = channels.stable || {};
const liveColor = stable.live;
if (!["green", "blue"].includes(liveColor)) fail(`channels.json: stable.live must be "green" or "blue"`);
const livePins = (liveColor && stable[liveColor]) || {};
const canaryPins = channels.canary || {};
for (const name of Object.keys(canaryPins))
  if (!declaredNames.has(name)) fail(`channels.json: canary references unknown plugin "${name}"`);

// ---------- secret / path scanners ----------
const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key id"],
  [/\bghp_[A-Za-z0-9]{36}\b/, "GitHub token"],
  [/\bsk-[A-Za-z0-9]{20,}\b/, "API secret key"],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, "Slack token"],
];
const scanText = (text, where) => {
  for (const [re, label] of SECRET_PATTERNS) if (re.test(text)) fail(`possible ${label} in ${where}`);
  const abs = /(?:^|\s|["'`(])(\/Users\/|\/home\/|[A-Za-z]:\\\\)/.exec(text);
  if (abs) fail(`absolute path in ${where} (near "${abs[1]}")`);
};

// ---------- artifact loaders ----------
const KINDS = ["skill", "agent", "command", "hook", "mcp"];

function loadArtifacts(pluginDir, pluginName) {
  const arts = [];
  const push = (kind, name, file, data, body) => {
    const { body: paras, bodyText } = bodyParts(body || "");
    const invocation = kind === "command" ? `/${name}` : kind === "agent" ? `@${name}` : "";
    const tools = toList(data.tools).concat(toList(data["allowed-tools"]));
    arts.push({
      kind, name,
      displayName: clean(data.display || titleCase(name)),
      description: clean(data.description),
      invocation, tools,
      body: paras, bodyText,
      githubUrl: `${REPO}/tree/main/plugins/${pluginName}/${relative(pluginDir, file)}`,
    });
    scanText((body || "") + " " + JSON.stringify(data), `${pluginName}/${relative(pluginDir, file)}`);
  };

  // agents/*.md
  for (const f of listFiles(join(pluginDir, "agents"), ".md")) {
    if (f.toLowerCase() === "readme.md") continue;
    const file = join(pluginDir, "agents", f);
    const { data, body } = parseFrontmatter(read(file));
    push("agent", data.name || f.replace(/\.md$/, ""), file, data, body);
  }
  // commands/*.md
  for (const f of listFiles(join(pluginDir, "commands"), ".md")) {
    if (f.toLowerCase() === "readme.md") continue;
    const file = join(pluginDir, "commands", f);
    const { data, body } = parseFrontmatter(read(file));
    push("command", data.name || f.replace(/\.md$/, ""), file, data, body);
  }
  // skills/*/SKILL.md
  for (const d of listDirs(join(pluginDir, "skills"))) {
    const file = join(pluginDir, "skills", d, "SKILL.md");
    if (!existsSync(file)) continue;
    const { data, body } = parseFrontmatter(read(file));
    push("skill", data.name || d, file, data, body);
  }
  // hooks/hooks.json  -> one entry per hook definition (best-effort)
  const hooksJson = join(pluginDir, "hooks", "hooks.json");
  if (existsSync(hooksJson)) {
    try {
      const hooks = JSON.parse(read(hooksJson));
      for (const evt of Object.keys(hooks.hooks || hooks || {})) {
        push("hook", evt.toLowerCase(), hooksJson, { description: `Hook on ${evt}` }, "");
      }
    } catch (e) { fail(`${pluginName}/hooks/hooks.json is not valid JSON: ${e.message}`); }
  }
  return arts;
}

// ---------- build ----------
const entries = [];
const plugins = {};
const releases = [];
const seenIds = new Set();

for (const entry of marketplace.plugins || []) {
  const pluginName = entry.name;
  const pluginDir = join(ROOT, entry.source.replace(/^\.\//, ""));
  const manifestPath = join(pluginDir, ".claude-plugin", "plugin.json");

  if (!isDir(pluginDir)) { fail(`plugin source not found: ${entry.source}`); continue; }
  if (!existsSync(manifestPath)) { fail(`${pluginName}: missing .claude-plugin/plugin.json`); continue; }

  let mf;
  try { mf = JSON.parse(read(manifestPath)); }
  catch (e) { fail(`${pluginName}: plugin.json is not valid JSON: ${e.message}`); continue; }

  for (const req of ["name", "version", "description"])
    if (!mf[req]) fail(`${pluginName}: plugin.json missing required field "${req}"`);
  if (mf.name && mf.name !== pluginName)
    fail(`${pluginName}: plugin.json name "${mf.name}" != marketplace name "${pluginName}"`);

  // A dependency ref is "<plugin>[:<artifact>][@<version-range>]" — resolve the plugin name.
  const depPluginName = (dep) => String(dep).split("@")[0].split(":")[0];
  for (const dep of mf.dependencies || [])
    if (!declaredNames.has(depPluginName(dep)))
      fail(`${pluginName}: dependency "${dep}" is not a plugin in this marketplace`);

  // Channel-ledger consistency: the live pin must match both manifests.
  const livePin = livePins[pluginName];
  if (liveColor) {
    if (!livePin) fail(`${pluginName}: no pin in channels.stable.${liveColor}`);
    else {
      if (mf.version !== livePin) fail(`${pluginName}: plugin.json version ${mf.version} != live pin ${livePin}`);
      if (entry.version && entry.version !== livePin) fail(`${pluginName}: marketplace.json version ${entry.version} != live pin ${livePin}`);
    }
  }

  const author = (mf.author && mf.author.name) || (marketplace.owner && marketplace.owner.name) || "";
  const keywords = mf.keywords || entry.keywords || [];

  // readme + changelog
  const readmePath = join(pluginDir, "README.md");
  const readme = existsSync(readmePath) ? bodyParts(read(readmePath), 5).body : [];
  const clPath = join(pluginDir, "CHANGELOG.md");
  const changelog = existsSync(clPath) ? parseChangelog(read(clPath)) : [];
  const updated = changelog.find((c) => c.date)?.date || new Date().toISOString().slice(0, 10);

  const arts = loadArtifacts(pluginDir, pluginName);
  const counts = { skill: 0, agent: 0, command: 0, hook: 0, mcp: 0 };
  for (const a of arts) counts[a.kind] = (counts[a.kind] || 0) + 1;

  const pluginEntry = {
    id: `plugin:${pluginName}`, kind: "plugin", name: pluginName, displayName: clean(mf.displayName || titleCase(pluginName)),
    description: clean(mf.description), plugin: pluginName, keywords, author,
    version: `v${mf.version}`, rawVersion: mf.version, updated,
    compatibility: mf.compatibility || "", installText: `/plugin install ${pluginName}@${MARKETPLACE}`,
    githubUrl: `${REPO}/tree/main/plugins/${pluginName}`,
    channel: "stable", canaryVersion: canaryPins[pluginName] || "",
    bodyText: readme.join(" "), readme, changelog, deps: mf.dependencies || [], counts, invocation: "",
  };
  plugins[pluginName] = pluginEntry;
  entries.push(pluginEntry);

  for (const a of arts) {
    const id = `${a.kind}:${pluginName}/${a.name}`;
    if (seenIds.has(id)) fail(`duplicate artifact id: ${id}`);
    seenIds.add(id);
    entries.push({
      id, kind: a.kind, name: a.name, displayName: a.displayName, description: a.description,
      plugin: pluginName, keywords, author, version: `v${mf.version}`, rawVersion: mf.version, updated,
      installText: `/plugin install ${pluginName}@${MARKETPLACE}`, githubUrl: a.githubUrl,
      bodyText: a.bodyText, body: a.body, invocation: a.invocation, tools: a.tools,
    });
  }

  for (const c of changelog)
    releases.push({ displayName: pluginEntry.displayName, version: c.version, date: c.date, summary: c.summary, plugin: pluginName });
}

releases.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

const index = {
  marketplace: { name: MARKETPLACE, repo: REPO, generatedAt: new Date().toISOString() },
  channels: { live: liveColor, canary: canaryPins },
  entries, plugins, releases,
};

function done() {
  if (problems.length) {
    console.error(`build-index: ${problems.length} problem(s) found:`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  if (CHECK) {
    console.log(`build-index --check OK: ${Object.keys(plugins).length} plugins, ${entries.length} entries, ${releases.length} releases`);
    process.exit(0);
  }
  const out = join(ROOT, "site", "index.json");
  writeFileSync(out, JSON.stringify(index, null, 2) + "\n");
  console.log(`wrote ${relative(ROOT, out)}: ${Object.keys(plugins).length} plugins, ${entries.length} entries, ${releases.length} releases`);
  process.exit(0);
}

done();
