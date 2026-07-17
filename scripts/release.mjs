#!/usr/bin/env node
// Release-state CLI for the marketplace: channels, blue-green promote, and rollback.
//
// The source of truth for release state is `.claude-plugin/channels.json` (the "ledger"):
//
//   stable: { live: "green|blue", green: {plugin: version}, blue: {plugin: version} }
//   canary: { plugin: version }   // sparse — only plugins currently in pre-release
//
// A plugin "version" here is really a git tag ({plugin}--v{version}); users get the plugin
// directory contents at the marketplace source's ref. So promote/rollback reconcile BOTH the
// version numbers in the manifests AND (on rollback) the plugin content restored from its tag.
//
//   node scripts/release.mjs status                         print the ledger + any drift
//   node scripts/release.mjs --check                        validate ledger <-> manifests, exit non-zero on drift
//   node scripts/release.mjs bump <plugin> <version>        set a plugin's stable version (green advances, blue keeps
//                                        [--notes-file <f>]  the prior known-good); used by release-on-main auto-patch
//   node scripts/release.mjs canary <plugin> <version>      set a plugin to a pre-release version (for the canary branch)
//   node scripts/release.mjs promote <plugin>               blue-green flip: take the candidate version to stable
//   node scripts/release.mjs rollback <plugin> [version]    revert a plugin to a known-good version (default: blue)
//                                             [--delete-tag] also delete the bad local tag
//
// Operations write files and stage git changes; they never commit or push — CI or the
// maintainer does that, which keeps every command safe to dry-run locally. Zero runtime
// dependencies — Node built-ins only.

import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MK_PATH = join(ROOT, ".claude-plugin", "marketplace.json");
const CH_PATH = join(ROOT, ".claude-plugin", "channels.json");
const COLORS = ["green", "blue"];

// ---------- tiny helpers ----------
const read = (p) => readFileSync(p, "utf8");
const readJSON = (p) => JSON.parse(read(p));
const writeJSON = (p, obj) => writeFileSync(p, JSON.stringify(obj, null, 2) + "\n");
const today = () => new Date().toISOString().slice(0, 10);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const die = (msg) => { console.error(`release: ${msg}`); process.exit(1); };
const tagFor = (plugin, version) => `${plugin}--v${version}`;

function git(args, opts = {}) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts }).trim();
}
function tagExists(tag) {
  try { git(["rev-parse", "-q", "--verify", `refs/tags/${tag}`]); return true; }
  catch { return false; }
}

// Plugin directory for a declared plugin (from the marketplace source path).
function pluginDir(mk, name) {
  const entry = (mk.plugins || []).find((p) => p.name === name);
  if (!entry) return null;
  return join(ROOT, entry.source.replace(/^\.\//, ""));
}
function pluginManifestPath(mk, name) {
  const dir = pluginDir(mk, name);
  return dir ? join(dir, ".claude-plugin", "plugin.json") : null;
}

// Surgical version rewrite: keep all other formatting untouched.
// plugin.json has one top-level "version"; replace the first occurrence.
function setPluginJsonVersion(path, version) {
  const before = read(path);
  const re = /("version":\s*")[^"]*(")/;
  if (!re.test(before)) die(`could not find "version" in ${path}`); // absent != already-at-target
  writeFileSync(path, before.replace(re, `$1${version}$2`));
}
// marketplace.json: replace the version belonging to the named entry (name precedes version).
function setMarketplaceVersion(name, version) {
  const before = read(MK_PATH);
  const re = new RegExp(`("name":\\s*"${escapeRe(name)}"[\\s\\S]*?"version":\\s*")[^"]*(")`);
  if (!re.test(before)) die(`could not find version for "${name}" in marketplace.json`);
  writeFileSync(MK_PATH, before.replace(re, `$1${version}$2`));
}

// Prepend a new dated section to a plugin CHANGELOG, after the intro, before the first entry.
function prependChangelog(changelogPath, version, body) {
  const section = `## [${version}] - ${today()}\n${body}\n\n`;
  if (!existsSync(changelogPath)) {
    writeFileSync(changelogPath, `# Changelog\n\n${section}`);
    return;
  }
  const text = read(changelogPath);
  const m = /\n## \[/.exec(text);
  if (m) {
    const at = m.index + 1; // insert before the "## [" line
    writeFileSync(changelogPath, text.slice(0, at) + section + text.slice(at));
  } else {
    writeFileSync(changelogPath, text.replace(/\s*$/, "\n\n") + section);
  }
}

// Add a note under an existing `## [version]` section (used by rollback, which reverts to a
// version that already has a heading — avoids a duplicate heading). Falls back to a new section.
function noteUnderVersion(changelogPath, version, note) {
  if (existsSync(changelogPath)) {
    const text = read(changelogPath);
    const re = new RegExp(`^(## \\[${escapeRe(version)}\\][^\\n]*\\n)`, "m");
    const m = re.exec(text);
    if (m) {
      const at = m.index + m[0].length;
      writeFileSync(changelogPath, text.slice(0, at) + note + "\n" + text.slice(at));
      return;
    }
  }
  prependChangelog(changelogPath, version, note);
}

function gitAdd(paths) {
  const existing = paths.filter((p) => existsSync(p));
  if (existing.length) { try { git(["add", "--", ...existing]); } catch { /* not fatal in a dry-run */ } }
}

// ---------- load state ----------
function load() {
  if (!existsSync(MK_PATH)) die("missing .claude-plugin/marketplace.json");
  if (!existsSync(CH_PATH)) die("missing .claude-plugin/channels.json");
  const mk = readJSON(MK_PATH);
  const ch = readJSON(CH_PATH);
  return { mk, ch, names: (mk.plugins || []).map((p) => p.name) };
}

// ---------- validation ----------
function checkConsistency({ mk, ch, names }) {
  const problems = [];
  const stable = ch.stable || {};
  const live = stable.live;
  if (!COLORS.includes(live)) problems.push(`stable.live must be "green" or "blue" (got ${JSON.stringify(live)})`);
  for (const c of COLORS) if (!stable[c] || typeof stable[c] !== "object") problems.push(`stable.${c} pin set is missing`);

  const livePins = (live && stable[live]) || {};
  // Every declared plugin has a live pin, and it matches both manifests.
  for (const name of names) {
    const entry = mk.plugins.find((p) => p.name === name);
    const mfPath = pluginManifestPath(mk, name);
    const pluginVersion = mfPath && existsSync(mfPath) ? readJSON(mfPath).version : null;
    const pin = livePins[name];
    if (!pin) { problems.push(`channels.stable.${live} has no pin for "${name}"`); continue; }
    if (entry.version !== pin) problems.push(`"${name}": marketplace.json version ${entry.version} != live pin ${pin}`);
    if (pluginVersion && pluginVersion !== pin) problems.push(`"${name}": plugin.json version ${pluginVersion} != live pin ${pin}`);
  }
  // Pins must reference declared plugins only.
  for (const c of COLORS) for (const name of Object.keys(stable[c] || {}))
    if (!names.includes(name)) problems.push(`channels.stable.${c} references unknown plugin "${name}"`);
  for (const name of Object.keys(ch.canary || {}))
    if (!names.includes(name)) problems.push(`channels.canary references unknown plugin "${name}"`);
  return problems;
}

// ---------- commands ----------
function cmdCheck(state) {
  const problems = checkConsistency(state);
  if (problems.length) {
    console.error(`release --check: ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  const { ch, names } = state;
  console.log(`release --check OK: ${names.length} plugins, live=${ch.stable.live}, ${Object.keys(ch.canary || {}).length} in canary`);
}

function cmdStatus(state) {
  const { ch } = state;
  const stable = ch.stable || {};
  const live = stable.live;
  const idle = live === "green" ? "blue" : "green";
  console.log("Channel: stable");
  console.log(`  live  = ${live}`);
  const plugins = Object.keys(stable[live] || {});
  for (const name of plugins) {
    const g = (stable.green || {})[name];
    const b = (stable.blue || {})[name];
    const mark = g === b ? "" : "  (blue != green)";
    console.log(`    ${name.padEnd(24)} green ${String(g).padEnd(12)} blue ${String(b).padEnd(12)}${mark}`);
  }
  console.log(`  idle  = ${idle} (rollback target)`);
  const canary = ch.canary || {};
  console.log("\nChannel: canary");
  if (!Object.keys(canary).length) console.log("  (empty)");
  else for (const [name, v] of Object.entries(canary)) console.log(`    ${name.padEnd(24)} ${v}`);
  const problems = checkConsistency(state);
  if (problems.length) { console.log("\nDrift:"); for (const p of problems) console.log(`  - ${p}`); }
  else console.log("\nNo drift: ledger and manifests are consistent.");
}

function cmdBump(state, plugin, version, notesFile) {
  const { mk, ch, names } = state;
  if (!names.includes(plugin)) die(`unknown plugin "${plugin}"`);
  if (!version) die("usage: release bump <plugin> <version> [--notes-file <path>]");

  // Advance stable green to the new version; keep the outgoing green as blue (rollback target).
  // Per-plugin (unlike promote, which snapshots all of green) so other plugins' rollback pins stand.
  const stable = ch.stable;
  stable.green = stable.green || {};
  stable.blue = stable.blue || {};
  const oldGreen = stable.green[plugin];
  if (oldGreen !== undefined) stable.blue[plugin] = oldGreen;
  stable.green[plugin] = version;
  stable.live = "green";
  writeJSON(CH_PATH, ch);

  setPluginJsonVersion(pluginManifestPath(mk, plugin), version);
  setMarketplaceVersion(plugin, version);

  const body = notesFile && existsSync(notesFile)
    ? read(notesFile).trim()
    : `Release ${version}.`;
  const dir = pluginDir(mk, plugin);
  prependChangelog(join(dir, "CHANGELOG.md"), version, body);
  gitAdd([CH_PATH, MK_PATH, pluginManifestPath(mk, plugin), join(dir, "CHANGELOG.md")]);

  const tag = tagFor(plugin, version);
  console.log(`bump: ${plugin} set to ${version} (green); previous known-good kept as blue.`);
  console.log(`Next: commit, then tag the release:`);
  console.log(`  git tag ${tag} && git push origin ${tag}${tagExists(tag) ? "   (tag already exists)" : ""}`);
}

function cmdCanary(state, plugin, version) {
  const { mk, ch, names } = state;
  if (!names.includes(plugin)) die(`unknown plugin "${plugin}"`);
  if (!version) die("usage: release canary <plugin> <version>");
  ch.canary = ch.canary || {};
  ch.canary[plugin] = version;
  writeJSON(CH_PATH, ch);
  setPluginJsonVersion(pluginManifestPath(mk, plugin), version);
  setMarketplaceVersion(plugin, version);
  const dir = pluginDir(mk, plugin);
  prependChangelog(join(dir, "CHANGELOG.md"), version, `Canary pre-release for testing on the \`canary\` channel.`);
  gitAdd([CH_PATH, MK_PATH, pluginManifestPath(mk, plugin), join(dir, "CHANGELOG.md")]);
  console.log(`canary: ${plugin} set to ${version}. Commit and push to the \`canary\` branch to publish.`);
}

function cmdPromote(state, plugin) {
  const { mk, ch, names } = state;
  if (!names.includes(plugin)) die(`unknown plugin "${plugin}"`);
  const version = (ch.canary || {})[plugin];
  if (!version) die(`no canary version recorded for "${plugin}" — run \`release canary ${plugin} <version>\` first`);

  const stable = ch.stable;
  const oldGreen = { ...(stable.green || {}) };
  stable.blue = oldGreen;            // preserve the outgoing known-good as the rollback target
  stable.green = { ...oldGreen, [plugin]: version };
  stable.live = "green";
  delete ch.canary[plugin];
  writeJSON(CH_PATH, ch);

  setPluginJsonVersion(pluginManifestPath(mk, plugin), version);
  setMarketplaceVersion(plugin, version);
  gitAdd([CH_PATH, MK_PATH, pluginManifestPath(mk, plugin)]);

  const tag = tagFor(plugin, version);
  console.log(`promote: ${plugin} ${version} is now stable (green). Previous known-good saved as blue.`);
  console.log(`Next: commit, then tag the release:`);
  console.log(`  git tag ${tag} && git push origin ${tag}${tagExists(tag) ? "   (tag already exists)" : ""}`);
}

function cmdRollback(state, plugin, version, deleteTag) {
  const { mk, ch, names } = state;
  if (!names.includes(plugin)) die(`unknown plugin "${plugin}"`);
  const stable = ch.stable;
  const bad = (stable[stable.live] || {})[plugin];
  const target = version || (stable.blue || {})[plugin];
  if (!target) die(`no rollback target for "${plugin}" — pass an explicit version`);
  if (target === bad) die(`"${plugin}" is already at ${target}; nothing to roll back`);

  const targetTag = tagFor(plugin, target);
  if (!tagExists(targetTag)) die(`cannot roll back: tag ${targetTag} does not exist (no known-good content to restore)`);

  // Restore the plugin's content from the target tag (behavior, not just the number).
  const dir = pluginDir(mk, plugin);
  const relDir = dir.slice(ROOT.length + 1);
  git(["checkout", targetTag, "--", relDir]);

  // Reconcile version numbers and the ledger to the target, and flip live to blue if that's the target.
  setPluginJsonVersion(pluginManifestPath(mk, plugin), target);
  setMarketplaceVersion(plugin, target);
  if (!version && (stable.blue || {})[plugin] === target) {
    stable.live = "blue";
  } else {
    // Explicit target: make green reflect it and stay live.
    stable.green = { ...(stable.green || {}), [plugin]: target };
    stable.live = "green";
  }
  writeJSON(CH_PATH, ch);
  noteUnderVersion(join(dir, "CHANGELOG.md"), target,
    `**Rollback ${today()}.** Yanked ${bad}; reverted \`${plugin}\` to the known-good ${target} (content restored from ${targetTag}).`);
  gitAdd([CH_PATH, MK_PATH, pluginManifestPath(mk, plugin), join(dir, "CHANGELOG.md"), dir]);

  console.log(`rollback: ${plugin} reverted ${bad} -> ${target} (content restored from ${targetTag}).`);
  const badTag = tagFor(plugin, bad);
  if (deleteTag && tagExists(badTag)) {
    git(["tag", "-d", badTag]);
    console.log(`Deleted local tag ${badTag}. To remove it from the remote:`);
    console.log(`  git push origin :refs/tags/${badTag}`);
  } else if (tagExists(badTag)) {
    console.log(`The bad tag ${badTag} still exists. Delete it with --delete-tag, or manually:`);
    console.log(`  git tag -d ${badTag} && git push origin :refs/tags/${badTag}`);
  }
  console.log(`Then commit the working-tree changes to publish the rollback.`);
}

// ---------- dispatch ----------
const argv = process.argv.slice(2);
// Pull the value-taking option out first, then split remaining flags from positionals.
let notesFile = null;
const rest = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--notes-file") { notesFile = argv[++i]; continue; }
  rest.push(argv[i]);
}
const flags = new Set(rest.filter((a) => a.startsWith("--")));
const args = rest.filter((a) => !a.startsWith("--"));
const cmd = flags.has("--check") ? "check" : args[0];
const state = load();

switch (cmd) {
  case "check": cmdCheck(state); break;
  case "status": cmdStatus(state); break;
  case "bump": cmdBump(state, args[1], args[2], notesFile); break;
  case "canary": cmdCanary(state, args[1], args[2]); break;
  case "promote": cmdPromote(state, args[1]); break;
  case "rollback": cmdRollback(state, args[1], args[2], flags.has("--delete-tag")); break;
  default:
    console.error("usage: release.mjs <status|--check|bump|canary|promote|rollback> [args]");
    process.exit(2);
}
