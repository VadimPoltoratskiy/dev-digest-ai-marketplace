#!/usr/bin/env node
// Preload smoke eval for the marketplace's namespaced references.
//
// Verifies that every `plugin:artifact` reference resolves — so an agent never asks the
// runtime to preload a skill, or dispatch a subagent, that isn't actually reachable:
//
//   1. Preload (reachability + existence): every agent frontmatter `skills:` entry, and every
//      `subagent_type: "..."` dispatch, must be namespaced `plugin:artifact`, its plugin must be
//      the agent's own plugin or one of its declared dependencies, and the artifact must exist.
//   2. Reference integrity (existence only): every `plugin:artifact` mention anywhere in the
//      plugins' markdown must point to a real artifact — catches typos and stale names.
//
// Exit non-zero on any failure. Zero runtime dependencies.

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(p, "utf8");
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const errors = [];

const marketplace = JSON.parse(read(join(ROOT, ".claude-plugin", "marketplace.json")));
const PLUGIN_NAMES = marketplace.plugins.map((p) => p.name);
const depPlugin = (ref) => String(ref).split("@")[0].split(":")[0];

// Inventory every plugin's artifacts + declared dependencies.
const plugins = {};
for (const entry of marketplace.plugins) {
  const dir = join(ROOT, entry.source.replace(/^\.\//, ""));
  const mf = JSON.parse(read(join(dir, ".claude-plugin", "plugin.json")));
  const listMd = (sub) =>
    isDir(join(dir, sub))
      ? readdirSync(join(dir, sub)).filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md").map((f) => f.replace(/\.md$/, ""))
      : [];
  const skills = isDir(join(dir, "skills"))
    ? readdirSync(join(dir, "skills")).filter((d) => existsSync(join(dir, "skills", d, "SKILL.md")))
    : [];
  plugins[entry.name] = {
    dir,
    deps: new Set((mf.dependencies || []).map(depPlugin)),
    artifacts: new Set([...skills, ...listMd("agents"), ...listMd("commands")]),
    skills: new Set(skills),
    agents: new Set(listMd("agents")),
  };
}

const reachableFrom = (owner, target) => target === owner || plugins[owner].deps.has(target);
const artifactExists = (plugin, name) => plugins[plugin] && plugins[plugin].artifacts.has(name);

// Minimal frontmatter reader: returns the raw block and the `skills:` list.
function frontmatterSkills(text) {
  const m = /^---\s*\n([\s\S]*?)\n---/.exec(text);
  if (!m) return [];
  const lines = m[1].split("\n");
  const out = [];
  let inSkills = false;
  for (const line of lines) {
    if (/^skills:\s*$/.test(line)) { inSkills = true; continue; }
    if (inSkills && /^\s*-\s+/.test(line)) { out.push(line.replace(/^\s*-\s+/, "").trim()); continue; }
    if (inSkills && /^\S/.test(line)) inSkills = false;
  }
  return out;
}

// ---- Check 1: preload (reachability + existence) ----
for (const [owner, p] of Object.entries(plugins)) {
  const agentsDir = join(p.dir, "agents");
  if (!isDir(agentsDir)) continue;
  for (const f of readdirSync(agentsDir).filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")) {
    const rel = relative(ROOT, join(agentsDir, f));
    for (const skill of frontmatterSkills(read(join(agentsDir, f)))) {
      const mm = /^([\w-]+):([\w-]+)$/.exec(skill);
      if (!mm) { errors.push(`${rel}: skill "${skill}" is not namespaced as plugin:skill`); continue; }
      const [, plug, name] = mm;
      if (!PLUGIN_NAMES.includes(plug)) errors.push(`${rel}: skill "${skill}" -> unknown plugin "${plug}"`);
      else if (!reachableFrom(owner, plug)) errors.push(`${rel}: skill "${skill}" -> "${plug}" is not a dependency of "${owner}"`);
      else if (!plugins[plug].skills.has(name)) errors.push(`${rel}: skill "${skill}" -> no skill "${name}" in "${plug}"`);
    }
  }
}

// ---- Check 1b: subagent_type dispatches (reachability + existence) ----
const walk = (dir) => (isDir(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)])) : []);
for (const [owner, p] of Object.entries(plugins)) {
  for (const file of walk(p.dir).filter((f) => f.endsWith(".md"))) {
    const rel = relative(ROOT, file);
    const text = read(file);
    for (const mm of text.matchAll(/subagent_type:\s*"([\w-]+):([\w-]+)"/g)) {
      const [, plug, name] = mm;
      if (!reachableFrom(owner, plug)) errors.push(`${rel}: subagent "${plug}:${name}" is not reachable from "${owner}"`);
      else if (!plugins[plug]?.agents.has(name)) errors.push(`${rel}: subagent "${plug}:${name}" -> no agent "${name}" in "${plug}"`);
    }
  }
}

// ---- Check 2: reference integrity (existence only) ----
const nameAlt = PLUGIN_NAMES.join("|");
const refRe = new RegExp(`(?<![\\w:@-])(${nameAlt}):([a-z][\\w-]*)`, "g");
for (const p of Object.values(plugins)) {
  for (const file of walk(p.dir).filter((f) => f.endsWith(".md"))) {
    const rel = relative(ROOT, file);
    for (const mm of read(file).matchAll(refRe)) {
      const [, plug, name] = mm;
      if (!artifactExists(plug, name)) errors.push(`${rel}: dangling reference "${plug}:${name}" (no such artifact in "${plug}")`);
    }
  }
}

if (errors.length) {
  console.error(`preload-smoke: ${errors.length} problem(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`preload-smoke OK: all namespaced skill/agent references across ${PLUGIN_NAMES.length} plugins resolve`);
