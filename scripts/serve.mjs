#!/usr/bin/env node
// Local dev server for the catalog site. Builds site/index.json, then serves site/ over HTTP
// so the SPA (which fetches ./index.json) works — opening the file directly does not.
//
//   node scripts/serve.mjs                 build the index once, serve on http://localhost:8000
//   node scripts/serve.mjs --port 3000     serve on a specific port (or set PORT=3000)
//   node scripts/serve.mjs --watch         rebuild index.json whenever plugins/manifests change
//   node scripts/serve.mjs --no-build      skip the initial build (serve whatever index.json exists)
//
// Zero runtime dependencies — Node built-ins only. Ctrl-C to stop.

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { watch } from "node:fs";
import { join, dirname, normalize, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(ROOT, "site");

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const WATCH = flag("--watch");
const NO_BUILD = flag("--no-build");
let port = Number(opt("--port") || opt("-p") || process.env.PORT || 8000);

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8",
};

// ---------- build ----------
function buildIndex(label = "build") {
  try {
    execFileSync("node", [join(ROOT, "scripts", "build-index.mjs")], { cwd: ROOT, stdio: "inherit" });
  } catch {
    // build-index exits non-zero on manifest/channel problems; keep serving the old index.
    console.error(`serve: ${label} failed — see the errors above; serving the previous index.json.`);
  }
}
if (!NO_BUILD) buildIndex();

// ---------- static handler ----------
async function serveFile(req, res) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname); }
  catch { res.writeHead(400).end("Bad request"); return; }
  if (pathname === "/") pathname = "/index.html";

  // Resolve inside SITE only (no path traversal).
  const filePath = normalize(join(SITE, pathname));
  if (filePath !== SITE && !filePath.startsWith(SITE + "/")) { res.writeHead(403).end("Forbidden"); return; }

  try {
    const s = await stat(filePath);
    if (s.isDirectory()) { res.writeHead(403).end("Forbidden"); return; }
    const body = await readFile(filePath);
    res.writeHead(200, { "content-type": MIME[extname(filePath)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  } catch {
    // Unknown path with no extension → fall back to the SPA shell.
    if (!extname(pathname)) { try { res.writeHead(200, { "content-type": MIME[".html"] }).end(await readFile(join(SITE, "index.html"))); return; } catch {} }
    res.writeHead(404, { "content-type": "text/plain" }).end("404 Not Found");
  }
}

// ---------- watch (optional) ----------
if (WATCH) {
  let timer = null;
  const rebuild = () => { clearTimeout(timer); timer = setTimeout(() => buildIndex("rebuild"), 150); };
  // Watch sources only — NOT site/ (build-index writes site/index.json, which would loop).
  for (const dir of [".claude-plugin", "plugins", "scripts"]) {
    try { watch(join(ROOT, dir), { recursive: true }, rebuild); } catch { /* recursive watch may be unsupported */ }
  }
  console.log("serve: watching .claude-plugin/, plugins/, scripts/ — index.json rebuilds on change.");
}

// ---------- listen (retry a busy port a few times) ----------
function listen(p, triesLeft) {
  const server = createServer(serveFile);
  server.on("error", (e) => {
    if (e.code === "EADDRINUSE" && triesLeft > 0) {
      console.error(`serve: port ${p} in use, trying ${p + 1}…`);
      listen(p + 1, triesLeft - 1);
    } else {
      console.error(`serve: ${e.message}`);
      process.exit(1);
    }
  });
  server.listen(p, () => {
    console.log(`\n  dev-digest-ai-marketplace catalog → http://localhost:${p}\n  serving ${SITE}\n  Ctrl-C to stop.\n`);
  });
}
listen(port, 10);
