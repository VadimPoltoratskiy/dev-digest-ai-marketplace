/* dev-digest catalog SPA — ported from docs/design/Catalog.dc.html.
   Same screens, styling, and search/facet/release logic as the design mockup,
   re-implemented as a plain React app that reads ./index.json (built by
   scripts/build-index.mjs). English UI. No backend. */
(function () {
  "use strict";
  const { useState, useEffect, useMemo, useCallback, useRef, createElement } = React;
  const html = htm.bind(createElement);

  const KIND_LABEL = { plugin: "plugins", skill: "skills", agent: "agents", command: "commands", hook: "hooks", mcp: "MCP" };
  const KINDS = ["plugin", "skill", "agent", "command", "hook", "mcp"];
  const kindColor = (k) => ({ background: `var(--kind-${k})` });
  const kindTagStyle = (k) => ({ color: `var(--kind-${k})`, background: `color-mix(in oklab, var(--kind-${k}) 15%, transparent)` });

  // ---- search (verbatim scoring from the mockup) ----
  function score(e, q) {
    if (!q) return 1;
    const toks = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let s = 0;
    const name = (e.name + " " + e.displayName).toLowerCase();
    const kw = (e.keywords || []).join(" ").toLowerCase();
    const desc = (e.description || "").toLowerCase();
    const body = (e.bodyText || "").toLowerCase();
    for (const t of toks) {
      let hit = 0;
      if (name.includes(t)) hit += 5;
      if (name.startsWith(t)) hit += 3;
      if (kw.includes(t)) hit += 3;
      if (desc.includes(t)) hit += 2;
      if (body.includes(t)) hit += 1;
      if (hit === 0) return 0;
      s += hit;
    }
    return s;
  }
  function filtered(entries, q, facets, sort) {
    let list = entries.map((e) => ({ e, s: score(e, q) })).filter((x) => x.s > 0);
    if (facets) {
      const { kinds, keywords, author } = facets;
      if (kinds.length) list = list.filter((x) => kinds.includes(x.e.kind));
      if (keywords.length) list = list.filter((x) => keywords.some((k) => (x.e.keywords || []).includes(k)));
      if (author) list = list.filter((x) => x.e.author === author);
    }
    list.sort((a, b) => {
      if (sort === "name") return a.e.displayName.localeCompare(b.e.displayName);
      if (sort === "updated") return (b.e.updated || "").localeCompare(a.e.updated || "");
      return b.s - a.s || a.e.displayName.localeCompare(b.e.displayName);
    });
    return list.map((x) => x.e);
  }

  function useCopy() {
    const [copied, setCopied] = useState(null);
    const [toast, setToast] = useState(false);
    const timers = useRef([]);
    const copy = useCallback((text, id) => {
      const done = () => {
        setCopied(id); setToast(true);
        timers.current.forEach(clearTimeout);
        timers.current = [setTimeout(() => setCopied(null), 2000), setTimeout(() => setToast(false), 1800)];
      };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, () => { fallback(text); done(); });
        } else { fallback(text); done(); }
      } catch (_) { fallback(text); done(); }
    }, []);
    return { copied, toast, copy };
  }
  function fallback(text) {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (_) {}
    document.body.removeChild(ta);
  }

  function App() {
    const [data, setData] = useState(null);
    const [err, setErr] = useState(null);
    const [theme, setTheme] = useState("dark");
    const [nav, setNav] = useState({ screen: "home", pluginName: null, artifactId: null });
    const [query, setQuery] = useState("");
    const [facetKinds, setFacetKinds] = useState([]);
    const [facetKeywords, setFacetKeywords] = useState([]);
    const [facetAuthor, setFacetAuthor] = useState(null);
    const [sort, setSort] = useState("relevance");
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [paletteQuery, setPaletteQuery] = useState("");
    const { copied, toast, copy } = useCopy();

    useEffect(() => {
      fetch("./index.json").then((r) => { if (!r.ok) throw new Error("index.json " + r.status); return r.json(); })
        .then(setData).catch((e) => setErr(String(e)));
    }, []);

    useEffect(() => {
      const onKey = (e) => {
        const k = (e.key || "").toLowerCase();
        if ((e.metaKey || e.ctrlKey) && k === "k") { e.preventDefault(); setPaletteOpen((v) => !v); setPaletteQuery(""); }
        else if (e.key === "Escape") setPaletteOpen(false);
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, []);

    const go = useCallback((patch) => {
      setPaletteOpen(false);
      setNav((n) => ({ ...n, ...patch }));
      window.scrollTo(0, 0);
    }, []);
    const openEntry = useCallback((e) => {
      if (e.kind === "plugin") go({ screen: "plugin", pluginName: e.name });
      else go({ screen: "artifact", artifactId: e.id });
    }, [go]);
    const clearFacets = () => { setFacetKinds([]); setFacetKeywords([]); setFacetAuthor(null); setQuery(""); };

    const entries = (data && data.entries) || [];
    const plugins = (data && data.plugins) || {};
    const repo = (data && data.marketplace && data.marketplace.repo) || "https://github.com/VadimPoltoratskiy/dev-digest-ai-marketplace";
    const hasCatalog = entries.length > 0;

    const countBy = (k) => entries.filter((e) => e.kind === k).length;
    const kwCount = useMemo(() => {
      const m = {}; entries.forEach((e) => (e.keywords || []).forEach((k) => (m[k] = (m[k] || 0) + 1))); return m;
    }, [data]);
    const authors = useMemo(() => [...new Set(entries.map((e) => e.author).filter(Boolean))], [data]);
    const releases = (data && data.releases) || [];

    // Palette results — declared here (before any early return) so hook order is stable.
    const paletteResults = useMemo(() => {
      if (!paletteOpen) return [];
      const list = paletteQuery ? filtered(entries, paletteQuery, null, "relevance") : entries.slice();
      return list.slice(0, 8);
    }, [paletteOpen, paletteQuery, data]);

    // ---- render helpers ----
    const Card = (e) => {
      const isPlugin = e.kind === "plugin";
      const cid = "c:" + e.id;
      return html`<div class="card card-hover result" key=${e.id}>
        <div class="body">
          <div style=${{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "9px" }}>
            <span class="kind-tag" style=${kindTagStyle(e.kind)}>${e.kind}</span>
            <span style=${{ display: "flex", alignItems: "center", gap: "6px" }}>
              ${e.canaryVersion ? html`<span class="kind-tag" style=${kindTagStyle("command")}>canary ${e.canaryVersion}</span>` : null}
              <span class="mono faint" style=${{ fontSize: "12px" }}>${e.version}</span>
            </span>
          </div>
          <div class="title" onClick=${() => openEntry(e)}>${e.displayName}</div>
          <p class="desc">${e.description}</p>
          <div style=${{ display: "flex", flexWrap: "wrap", gap: "5px", marginTop: "11px" }}>
            ${(e.keywords || []).slice(0, 3).map((kw) => html`<span class="mono faint" key=${kw} style=${{ fontSize: "11px" }}>#${kw}</span>`)}
          </div>
        </div>
        <div class="foot">
          <span class="faint" style=${{ fontSize: "12px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            ${isPlugin ? e.author : e.plugin + " · " + e.author}</span>
          <div style=${{ display: "flex", gap: "6px", flexShrink: 0 }}>
            <button class="btn btn-sm" style=${{ color: copied === cid ? "var(--kind-skill)" : "var(--text)" }}
              onClick=${() => copy(e.installText, cid)}>${copied === cid ? "Copied ✓" : "Copy install"}</button>
            <button class="btn-primary btn-sm" onClick=${() => openEntry(e)}>Open</button>
          </div>
        </div>
      </div>`;
    };

    if (err) return html`<div class="app" data-theme=${theme}><main><h1>Failed to load catalog</h1><p class="muted">${err}</p>
      <p class="muted">Run <code>node scripts/build-index.mjs</code> to generate <code>site/index.json</code>, then serve this folder.</p></main></div>`;
    if (!data) return html`<div class="app" data-theme=${theme}><main><p class="muted">Loading catalog…</p></main></div>`;

    // ---- header ----
    const header = html`<header class="hdr">
      <div class="brand" onClick=${() => go({ screen: "home" })}>
        <div class="brand-badge mono">◆</div>
        <span style=${{ fontWeight: 600, letterSpacing: "-.01em" }}>Catalog</span>
        <span class="pill">dev-digest</span>
      </div>
      <div class="searchbox">
        <span class="ico">⌕</span>
        <input value=${query} placeholder="Search the catalog…"
          onInput=${(ev) => { setQuery(ev.target.value); go({ screen: "search" }); }}
          onKeyDown=${(ev) => { if (ev.key === "Enter") go({ screen: "search" }); }} />
      </div>
      <button class="icon-btn mono" onClick=${() => { setPaletteOpen(true); setPaletteQuery(""); }}>⌘K</button>
      <button class="icon-btn" onClick=${() => setTheme((t) => (t === "dark" ? "light" : "dark"))}>${theme === "dark" ? "☾" : "☀"}</button>
      <a href=${repo} target="_blank" rel="noreferrer" class="muted" style=${{ fontSize: "12px", padding: "0 4px" }}>GitHub ↗</a>
    </header>`;

    // ---- screens ----
    let screen;
    if (nav.screen === "home") screen = renderHome();
    else if (nav.screen === "search") screen = renderSearch();
    else if (nav.screen === "plugin") screen = renderPlugin();
    else if (nav.screen === "artifact") screen = renderArtifact();
    else if (nav.screen === "whats-new") screen = renderWhatsNew();
    else if (nav.screen === "getting-started") screen = renderGettingStarted();

    function renderHome() {
      const topKw = Object.keys(kwCount).sort((a, b) => kwCount[b] - kwCount[a]).slice(0, 7);
      const stats = [
        ["plugin", "plugins"], ["skill", "skills"], ["agent", "agents"], ["command", "commands"], ["mcp", "MCP"],
      ];
      return html`<main>
        <section class="hero">
          <div class="eyebrow">Marketplace of plugins · skills · agents</div>
          <h1>Find the artifact you need<br/>and install it with one copy-paste</h1>
          <p>Client-side fuzzy search over descriptions, frontmatter, and markdown bodies. No backend — all static, assembled in CI.</p>
          <div class="hero-search">
            <span class="ico">⌕</span>
            <input value=${query} placeholder='Describe what you need — e.g. "spec-driven planning agent"'
              onInput=${(ev) => { setQuery(ev.target.value); go({ screen: "search" }); }}
              onKeyDown=${(ev) => { if (ev.key === "Enter") go({ screen: "search" }); }} />
          </div>
          <div style=${{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "center", marginTop: "16px" }}>
            ${topKw.map((k) => html`<button class="chip" key=${k}
              onClick=${() => { clearFacets(); setFacetKeywords([k]); go({ screen: "search" }); }}>#${k}</button>`)}
          </div>
        </section>

        ${!hasCatalog ? html`<section class="empty">
          <div style=${{ fontSize: "34px", marginBottom: "10px" }}>📦</div>
          <h2 style=${{ margin: "0 0 8px" }}>The catalog is empty</h2>
          <p class="muted" style=${{ margin: "0 auto 20px", maxWidth: "420px" }}>No plugins yet. Add the first one and it appears here after the index build in CI.</p>
          <a class="btn-primary btn" href=${repo + "/blob/main/CONTRIBUTING.md"} target="_blank" rel="noreferrer">How to contribute</a>
        </section>` : html`<div>
          <section class="stats">
            ${stats.map(([k, l]) => html`<button class="card card-hover stat" key=${k}
              onClick=${() => { clearFacets(); setFacetKinds([k]); go({ screen: "search" }); }}>
              <div class="n">${countBy(k)}</div><div class="l">${l}</div></button>`)}
          </section>

          <section style=${{ marginBottom: "44px" }}>
            <div style=${{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "14px" }}>
              <h2 class="h2">What's new</h2>
              <a class="muted" style=${{ cursor: "pointer", fontSize: "12px" }} onClick=${() => go({ screen: "whats-new" })}>Full feed →</a>
            </div>
            <div style=${{ display: "flex", flexDirection: "column", gap: "8px" }}>
              ${releases.slice(0, 4).map((r, i) => html`<div class="card card-hover row-link" key=${i}
                onClick=${() => go({ screen: "plugin", pluginName: r.plugin })}>
                <span class="kind-tag" style=${kindTagStyle("plugin")}>v${r.version}</span>
                <div style=${{ flex: 1, minWidth: 0 }}>
                  <div style=${{ fontWeight: 600 }}>${r.displayName}</div>
                  <div class="muted" style=${{ fontSize: "13px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>${r.summary}</div>
                </div>
                <span class="mono faint" style=${{ fontSize: "12px", flexShrink: 0 }}>${r.date}</span>
              </div>`)}
            </div>
          </section>

          <section>
            <h2 class="h2" style=${{ marginBottom: "14px" }}>Browse by type</h2>
            <div class="browse">
              ${KINDS.map((k) => html`<button class="card card-hover b" key=${k}
                onClick=${() => { clearFacets(); setFacetKinds([k]); go({ screen: "search" }); }}>
                <span class="kind-dot" style=${kindColor(k)}></span>
                <span style=${{ fontWeight: 500, textTransform: "capitalize" }}>${KIND_LABEL[k]}</span>
                <span class="mono faint" style=${{ fontSize: "12px" }}>${countBy(k)}</span></button>`)}
            </div>
          </section>
        </div>`}
      </main>`;
    }

    function renderSearch() {
      const facets = { kinds: facetKinds, keywords: facetKeywords, author: facetAuthor };
      const results = filtered(entries, query, facets, sort);
      const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
      return html`<main class="search-grid">
        <aside class="facets">
          <div style=${{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
            <span style=${{ fontSize: "12px", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em", color: "var(--text-faint)" }}>Filters</span>
            <button style=${{ fontSize: "11px", color: "var(--accent)", background: "none", border: "none", cursor: "pointer" }} onClick=${clearFacets}>Reset</button>
          </div>
          <div class="facet-h">Type</div>
          <div style=${{ display: "flex", flexDirection: "column", gap: "2px", marginBottom: "20px" }}>
            ${KINDS.map((k) => html`<button class="facet-btn" key=${k}
              style=${{ background: facetKinds.includes(k) ? "color-mix(in oklab, var(--accent) 14%, transparent)" : "transparent" }}
              onClick=${() => toggle(facetKinds, setFacetKinds, k)}>
              <span class="kind-dot" style=${{ ...kindColor(k), width: "8px", height: "8px" }}></span>
              <span style=${{ flex: 1, textTransform: "capitalize" }}>${KIND_LABEL[k]}</span>
              <span class="mono faint" style=${{ fontSize: "11px" }}>${countBy(k)}</span></button>`)}
          </div>
          <div class="facet-h">Keywords</div>
          <div style=${{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "20px" }}>
            ${Object.keys(kwCount).sort().map((k) => html`<button key=${k}
              class=${"kw" + (facetKeywords.includes(k) ? " on" : "")}
              onClick=${() => toggle(facetKeywords, setFacetKeywords, k)}>${k}</button>`)}
          </div>
          <div class="facet-h">Author</div>
          <div style=${{ display: "flex", flexDirection: "column", gap: "2px" }}>
            ${authors.map((a) => html`<button class="facet-btn" key=${a}
              style=${{ background: facetAuthor === a ? "color-mix(in oklab, var(--accent) 14%, transparent)" : "transparent" }}
              onClick=${() => setFacetAuthor(facetAuthor === a ? null : a)}>
              <span style=${{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>${a}</span>
              <span class="mono faint" style=${{ fontSize: "11px", flexShrink: 0 }}>${entries.filter((e) => e.author === a).length}</span></button>`)}
          </div>
        </aside>

        <section>
          <div style=${{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "18px", flexWrap: "wrap", gap: "12px" }}>
            <div>
              <h1 style=${{ fontSize: "20px", fontWeight: 600, margin: "0 0 3px" }}>${query ? `Results: “${query}”` : "Catalog overview"}</h1>
              <div class="muted" style=${{ fontSize: "13px" }}>${results.length} ${results.length === 1 ? "artifact" : "artifacts"}</div>
            </div>
            <label class="muted" style=${{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px" }}>Sort
              <select class="select" value=${sort} onChange=${(ev) => setSort(ev.target.value)}>
                <option value="relevance">By relevance</option>
                <option value="name">By name</option>
                <option value="updated">Recently updated</option>
              </select>
            </label>
          </div>
          ${results.length ? html`<div class="results">${results.map(Card)}</div>`
            : html`<div style=${{ textAlign: "center", padding: "70px 20px", border: "1px dashed var(--border-strong)", borderRadius: "14px" }}>
              <div style=${{ fontSize: "30px", marginBottom: "8px" }}>🔍</div>
              <h3 style=${{ margin: "0 0 6px" }}>Nothing found</h3>
              <p class="muted" style=${{ margin: "0 0 16px" }}>Try resetting the filters or changing the query.</p>
              <button class="btn" onClick=${clearFacets}>Reset filters</button></div>`}
        </section>
      </main>`;
    }

    function renderPlugin() {
      const p = plugins[nav.pluginName];
      if (!p) return html`<main><p class="muted">Plugin not found.</p></main>`;
      const order = ["skill", "agent", "command", "hook", "mcp"];
      const comps = order.map((k) => {
        const items = entries.filter((e) => e.plugin === p.name && e.kind === k);
        return items.length ? { kind: k, label: KIND_LABEL[k], items } : null;
      }).filter(Boolean);
      const pid = "p:" + p.name;
      return html`<main class="detail">
        <button style=${{ background: "none", border: "none", color: "var(--text-dim)", cursor: "pointer", fontSize: "13px", padding: 0, marginBottom: "20px" }}
          onClick=${() => go({ screen: query ? "search" : "home" })}>← Back</button>
        <div style=${{ display: "flex", alignItems: "flex-start", gap: "16px", marginBottom: "8px" }}>
          <div style=${{ width: "52px", height: "52px", borderRadius: "13px", background: "color-mix(in oklab, var(--kind-plugin) 16%, var(--bg-elev))", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "22px", flexShrink: 0 }}>◆</div>
          <div style=${{ flex: 1 }}>
            <div style=${{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <h1 style=${{ fontSize: "26px", fontWeight: 700, margin: 0, letterSpacing: "-.02em" }}>${p.displayName}</h1>
              <span class="kind-tag" style=${kindTagStyle("plugin")}>v${p.rawVersion}</span>
              <span class="kind-tag" style=${kindTagStyle("skill")}>${p.channel || "stable"}</span>
              ${p.canaryVersion ? html`<span class="kind-tag" style=${kindTagStyle("command")}>canary ${p.canaryVersion}</span>` : null}
              ${p.compatibility ? html`<span class="kind-tag" style=${kindTagStyle("skill")}>✓ ${p.compatibility}</span>` : null}
            </div>
            <p class="muted" style=${{ margin: "8px 0 0", maxWidth: "600px" }}>${p.description}</p>
            <div class="mono faint" style=${{ fontSize: "12px", marginTop: "8px" }}>${p.author} · updated ${p.updated}</div>
          </div>
        </div>

        <div class="install">
          <div class="cmd"><span class="faint">$</span><span class="t">${p.installText}</span></div>
          <button class="btn-primary btn" onClick=${() => copy(p.installText, pid)}>${copied === pid ? "Copied ✓" : "Copy install"}</button>
          <a class="btn" href=${p.githubUrl} target="_blank" rel="noreferrer">View on GitHub ↗</a>
        </div>

        <section style=${{ marginBottom: "30px" }}>
          <h2 class="h2" style=${{ fontSize: "15px", marginBottom: "12px" }}>Plugin contents</h2>
          <div style=${{ display: "flex", flexDirection: "column", gap: "16px" }}>
            ${comps.map((g) => html`<div key=${g.kind}>
              <div style=${{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                <span class="kind-dot" style=${{ ...kindColor(g.kind), width: "8px", height: "8px" }}></span>
                <span style=${{ fontSize: "12px", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--text-dim)" }}>${g.label}</span>
                <span class="mono faint" style=${{ fontSize: "11px" }}>${g.items.length}</span>
              </div>
              <div style=${{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: "8px" }}>
                ${g.items.map((it) => html`<button class="card card-hover comp-item" key=${it.id} onClick=${() => openEntry(it)}>
                  <div style=${{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                    <span style=${{ fontWeight: 600, fontSize: "13px" }}>${it.displayName}</span>
                    <span class="mono" style=${{ fontSize: "11px", color: "var(--accent)" }}>${it.invocation}</span>
                  </div>
                  <div class="muted" style=${{ fontSize: "12px", marginTop: "3px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>${it.description}</div>
                </button>`)}
              </div>
            </div>`)}
          </div>
        </section>

        ${(p.deps || []).length ? html`<section style=${{ marginBottom: "30px" }}>
          <h2 class="h2" style=${{ fontSize: "15px", marginBottom: "12px" }}>Dependencies</h2>
          <div style=${{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            ${p.deps.map((d) => { const pn = String(d).split("@")[0].split(":")[0]; return html`<button class="card dep" key=${d}
              onClick=${() => plugins[pn] && go({ screen: "plugin", pluginName: pn })}>${d} ↗</button>`; })}
          </div>
        </section>` : null}

        ${(p.readme || []).length ? html`<section style=${{ marginBottom: "30px" }}>
          <h2 class="h2" style=${{ fontSize: "15px", marginBottom: "12px" }}>README</h2>
          <div class="card prose">${p.readme.map((para, i) => html`<p key=${i}>${para}</p>`)}</div>
        </section>` : null}

        ${(p.changelog || []).length ? html`<section>
          <h2 class="h2" style=${{ fontSize: "15px", marginBottom: "12px" }}>Changelog</h2>
          <div style=${{ display: "flex", flexDirection: "column", gap: "6px" }}>
            ${p.changelog.map((c, i) => html`<div class="card" key=${i} style=${{ padding: "13px 16px" }}>
              <div style=${{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span class="mono" style=${{ fontSize: "12px", fontWeight: 600, color: "var(--kind-plugin)" }}>v${c.version}</span>
                <span class="faint" style=${{ fontSize: "12px" }}>${c.date}</span>
              </div>
              <div class="muted" style=${{ fontSize: "13px", marginTop: "5px" }}>${c.summary}</div>
            </div>`)}
          </div>
        </section>` : null}
      </main>`;
    }

    function renderArtifact() {
      const e = entries.find((x) => x.id === nav.artifactId);
      if (!e) return html`<main><p class="muted">Artifact not found.</p></main>`;
      const parent = plugins[e.plugin];
      const aid = "a:" + e.id;
      return html`<main class="detail" style=${{ maxWidth: "820px" }}>
        <div class="muted" style=${{ fontSize: "13px", marginBottom: "18px" }}>
          <a style=${{ cursor: "pointer" }} onClick=${() => go({ screen: query ? "search" : "home" })}>Catalog</a>
          <span class="faint"> / </span>
          <a style=${{ cursor: "pointer" }} onClick=${() => go({ screen: "plugin", pluginName: e.plugin })}>${parent ? parent.displayName : e.plugin}</a>
          <span class="faint"> / ${e.name}</span>
        </div>
        <div style=${{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "6px" }}>
          <span class="kind-tag" style=${kindTagStyle(e.kind)}>${e.kind}</span>
          <h1 style=${{ fontSize: "24px", fontWeight: 700, margin: 0, letterSpacing: "-.02em" }}>${e.displayName}</h1>
          ${e.invocation ? html`<span class="mono" style=${{ fontSize: "13px", color: "var(--accent)", background: "color-mix(in oklab, var(--accent) 12%, transparent)", padding: "3px 9px", borderRadius: "6px" }}>${e.invocation}</span>` : null}
        </div>
        <p class="muted" style=${{ margin: "8px 0 0", maxWidth: "600px" }}>${e.description}</p>

        ${(e.tools || []).length ? html`<div style=${{ marginTop: "16px" }}>
          <div style=${{ fontSize: "11px", fontWeight: 600, color: "var(--text-faint)", textTransform: "uppercase", letterSpacing: ".05em", marginBottom: "8px" }}>Tools / permissions</div>
          <div style=${{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            ${e.tools.map((t) => html`<span class="mono muted" key=${t} style=${{ fontSize: "12px", padding: "4px 10px", borderRadius: "7px", background: "var(--bg-elev)", border: "1px solid var(--border)" }}>${t}</span>`)}
          </div>
        </div>` : null}

        <div class="install">
          <div class="cmd"><span class="faint">$</span><span class="t">${e.installText}</span></div>
          <button class="btn-primary btn" onClick=${() => copy(e.installText, aid)}>${copied === aid ? "Copied ✓" : "Copy install"}</button>
        </div>

        ${(e.body || []).length ? html`<section>
          <h2 class="h2" style=${{ fontSize: "15px", marginBottom: "12px" }}>Documentation</h2>
          <div class="card prose">${e.body.map((para, i) => html`<p key=${i}>${para}</p>`)}</div>
        </section>` : null}
      </main>`;
    }

    function renderWhatsNew() {
      return html`<main style=${{ maxWidth: "760px" }}>
        <button style=${{ background: "none", border: "none", color: "var(--text-dim)", cursor: "pointer", fontSize: "13px", padding: 0, marginBottom: "18px" }}
          onClick=${() => go({ screen: "home" })}>← Home</button>
        <div style=${{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "22px" }}>
          <h1 style=${{ fontSize: "26px", fontWeight: 700, margin: 0, letterSpacing: "-.02em" }}>What's new</h1>
          <a href=${repo + "/releases"} target="_blank" rel="noreferrer" class="mono muted" style=${{ fontSize: "12px", padding: "6px 12px", border: "1px solid var(--border)", borderRadius: "8px" }}>Releases ↗</a>
        </div>
        <div style=${{ display: "flex", flexDirection: "column", gap: "10px" }}>
          ${releases.map((r, i) => html`<div class="card card-hover" key=${i} style=${{ display: "flex", gap: "16px", padding: "16px 18px", cursor: "pointer" }}
            onClick=${() => go({ screen: "plugin", pluginName: r.plugin })}>
            <div style=${{ flexShrink: 0, textAlign: "right", width: "74px" }}>
              <div class="mono" style=${{ fontSize: "13px", fontWeight: 600, color: "var(--kind-plugin)" }}>v${r.version}</div>
              <div class="mono faint" style=${{ fontSize: "11px" }}>${r.date}</div>
            </div>
            <div style=${{ flex: 1 }}>
              <div style=${{ fontWeight: 600 }}>${r.displayName}</div>
              <div class="muted" style=${{ fontSize: "13px", marginTop: "2px" }}>${r.summary}</div>
            </div>
          </div>`)}
        </div>
      </main>`;
    }

    function renderGettingStarted() {
      const mk = data.marketplace.name;
      const steps = [
        ["1", "Add the marketplace as a source", "Register the catalog repository in your Claude Code.", `/plugin marketplace add VadimPoltoratskiy/${mk}`],
        ["2", "Install a plugin", "Install a specific plugin by name from this marketplace.", `/plugin install sdd-engineering@${mk}`],
        ["3", "Keep it updated", "Periodically refresh the source list and the plugins.", `/plugin marketplace update`],
        ["4", "Opt into canary (optional)", "Track the canary branch to get pre-release versions early. Stable installs are unaffected.", `/plugin marketplace add VadimPoltoratskiy/${mk}@canary`],
      ];
      return html`<main style=${{ maxWidth: "720px" }}>
        <button style=${{ background: "none", border: "none", color: "var(--text-dim)", cursor: "pointer", fontSize: "13px", padding: 0, marginBottom: "18px" }}
          onClick=${() => go({ screen: "home" })}>← Home</button>
        <h1 style=${{ fontSize: "28px", fontWeight: 700, margin: "0 0 8px", letterSpacing: "-.02em" }}>How to connect the marketplace</h1>
        <p class="muted" style=${{ margin: "0 0 32px", maxWidth: "560px" }}>Three steps. First add the marketplace as a source, then install individual plugins.</p>
        <div style=${{ display: "flex", flexDirection: "column", gap: "16px" }}>
          ${steps.map(([n, title, desc, cmd], i) => html`<div style=${{ display: "flex", gap: "16px" }} key=${i}>
            <div class="mono" style=${{ flexShrink: 0, width: "30px", height: "30px", borderRadius: "50%", background: "color-mix(in oklab, var(--accent) 16%, var(--bg-elev))", color: "var(--accent)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>${n}</div>
            <div style=${{ flex: 1 }}>
              <h3 style=${{ fontSize: "15px", fontWeight: 600, margin: "4px 0" }}>${title}</h3>
              <p class="muted" style=${{ fontSize: "13px", margin: "0 0 10px" }}>${desc}</p>
              <div class="cmd" style=${{ display: "flex", alignItems: "center", gap: "10px", borderRadius: "10px", padding: "11px 14px" }}>
                <span class="faint">$</span><span class="t mono" style=${{ flex: 1, fontSize: "13px", color: "#cfe", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>${cmd}</span>
                <button style=${{ background: "none", border: "none", color: copied === "s:" + i ? "var(--kind-skill)" : "var(--accent)", cursor: "pointer", fontSize: "12px", flexShrink: 0 }}
                  onClick=${() => copy(cmd, "s:" + i)}>${copied === "s:" + i ? "✓" : "Copy"}</button>
              </div>
            </div>
          </div>`)}
        </div>
        <div class="card" style=${{ marginTop: "30px", padding: "16px 18px", fontSize: "13px" }}>
          <strong>marketplace update vs plugin update.</strong> <span class="muted">The first refreshes the list of sources (where to fetch plugins from); the second updates the code of a specific installed plugin.</span>
        </div>
      </main>`;
    }

    // ---- palette ----
    const palette = paletteOpen ? html`<div class="palette-bg" onClick=${() => setPaletteOpen(false)}>
      <div class="palette" onClick=${(ev) => ev.stopPropagation()}>
        <div style=${{ display: "flex", alignItems: "center", gap: "10px", padding: "14px 16px", borderBottom: "1px solid var(--border)" }}>
          <span class="faint">⌕</span>
          <input autoFocus value=${paletteQuery} placeholder="Jump to an artifact…" onInput=${(ev) => setPaletteQuery(ev.target.value)} />
          <span class="pill">ESC</span>
        </div>
        <div style=${{ maxHeight: "52vh", overflow: "auto", padding: "6px" }}>
          ${paletteResults.length ? paletteResults.map((e) => html`<button class="palette-item" key=${e.id} onClick=${() => openEntry(e)}>
            <span class="kind-dot" style=${{ ...kindColor(e.kind), flexShrink: 0, width: "8px", height: "8px" }}></span>
            <span style=${{ flex: 1, minWidth: 0 }}><span style=${{ fontWeight: 500 }}>${e.displayName}</span> <span class="faint" style=${{ fontSize: "12px" }}>· ${e.kind === "plugin" ? "plugin" : e.plugin}</span></span>
            <span class="mono faint" style=${{ fontSize: "11px", textTransform: "capitalize" }}>${e.kind}</span>
          </button>`) : html`<div style=${{ padding: "26px", textAlign: "center", color: "var(--text-faint)", fontSize: "13px" }}>Nothing found</div>`}
        </div>
      </div>
    </div>` : null;

    const toastEl = toast ? html`<div class="toast"><span style=${{ color: "var(--kind-skill)" }}>✓</span> Copied to clipboard</div>` : null;

    return html`<div class="app" data-theme=${theme}>${header}${screen}${palette}${toastEl}</div>`;
  }

  ReactDOM.createRoot(document.getElementById("root")).render(html`<${App} />`);
})();
