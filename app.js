/* TruEKami hub: all page behaviour. Plain script, no build step.
   Data in:  projects.js (curated)  +  github-data.js (synced numbers). */
(function () {
  "use strict";

  const PROFILE = window.VVKAMI_PROFILE || {};
  const ARCS = window.VVKAMI_ARCS || [];
  const TRACES = window.VVKAMI_TRACES || { tiers: [], edges: [], notes: {} };
  const UPSTREAM = window.VVKAMI_UPSTREAM || [];
  const INTRO = window.VVKAMI_INTRO || [];
  const GH = window.VVKAMI_GITHUB || { repos: {} };

  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- storage (may be missing or blocked) ---------- */
  const store = {
    get(key) {
      try { return localStorage.getItem(key); } catch (e) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch (e) { /* private mode */ }
    },
  };

  /* ---------- data: curated + GitHub numbers ---------- */
  const arcOf = (path) => ARCS.find((a) => a.path === path) || { no: "00", label: "", short: "" };
  const projects = (window.VVKAMI_PROJECTS || []).map((p, i) => {
    const gh = GH.repos?.[p.name] || {};
    return {
      ...p,
      index: i + 1,
      arc: arcOf(p.path),
      stars: gh.stars ?? 0,
      pushedAt: gh.pushedAt || null,
      release: gh.release || null,
      language: p.language || gh.language || "",
      docsUrl: p.docsUrl || gh.homepage || null,
      commits: gh.commits || [],
    };
  });
  const byId = (id) => projects.find((p) => p.id === id);
  const upById = (id) => UPSTREAM.find((u) => u.id === id);
  const arcVar = (p) => `--arc: var(--arc-${Number(p.arc.no)}); --plate: var(--plate-${Number(p.arc.no)});`;

  /* ---------- state ---------- */
  const systemReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const state = {
    path: "all",
    selectedId: projects[0]?.id || null,
    view: store.get("vvkami-view") === "grid" ? "grid" : "databank",
    motion: store.get("vvkami-motion") || (systemReduced ? "reduced" : "on"),
    speed: store.get("vvkami-speed") || "normal",
  };
  const theme = () => (root.getAttribute("data-skin") === "paper" ? "paper" : "nocturne");
  const motionOn = () => state.motion === "on";
  /* The page's short effects (page-fx.js). Without that file the page does the same things, only still. */
  const stage = window.HubFx || new Proxy({}, { get: () => (go) => (typeof go === "function" ? go() : 0) });

  /* What happens on the page is told to secrets.js. It may answer true: then it has taken over. */
  const tell = (what, data) => Boolean(window.HubSecrets && window.HubSecrets.hear(what, data));

  /* ---------- dates ---------- */
  const dayMs = 86400000;
  function relDate(iso) {
    if (!iso) return "unknown";
    const then = new Date(iso);
    const days = Math.floor((Date.now() - then.getTime()) / dayMs);
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 14) return `${days} days ago`;
    return then.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }
  const shortDate = (iso) =>
    iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";

  /* ==========================================================================
     VN dialogue HUD
     ========================================================================== */
  const vnHud = $("vn-hud");
  const vnBox = vnHud.querySelector(".vn-box");
  const vnSpeaker = $("vn-speaker");
  const vnText = $("vn-text");
  const vnLive = $("vn-live");
  const vnReopen = $("vn-reopen");
  let typeTimer = 0;
  let fullLine = "";
  let introStep = 0;

  /* In a line, *a word between stars* is said with weight: it is set in italics and the stars are not shown. */
  const STARS = /\*([^*\s][^*]*)\*/g;
  const plain = (line) => line.replace(STARS, "$1");
  function write(where, line, n = Infinity) {
    if (!line.includes("*")) { where.textContent = line.slice(0, n); return; }
    const out = [];
    line.split(STARS).forEach((bit, i) => { // every second bit stood between stars
      const text = bit.slice(0, Math.max(0, n));
      n -= bit.length;
      if (!text) return;
      if (i % 2 === 0) { out.push(text); return; }
      const em = document.createElement("em");
      em.textContent = text;
      out.push(em);
    });
    where.replaceChildren(...out);
  }

  function finishTyping() {
    clearInterval(typeTimer);
    typeTimer = 0;
    write(vnText, fullLine);
    vnBox.classList.add("done");
  }

  /* `opts.announce === false` keeps a line out of the screen-reader live region.
     Hover and focus previews use it: otherwise every item passed over is read out. */
  function speak(speaker, line, opts = {}) {
    if (tell("speak", opts)) return;
    clearInterval(typeTimer);
    typeTimer = 0;
    fullLine = line;
    if (vnSpeaker.textContent !== speaker) stage.replay(vnSpeaker, "flip", 320);
    vnSpeaker.textContent = speaker;
    vnBox.dataset.voice = opts.voice || "";
    if (opts.announce !== false) vnLive.textContent = `${speaker}: ${plain(line)}`;
    const perTick = { normal: 1, fast: 3 }[state.speed];
    if (!motionOn() || !perTick || vnHud.hidden) {
      finishTyping();
      return;
    }
    vnBox.classList.remove("done");
    let shown = 0;
    const length = plain(line).length;
    vnText.textContent = "";
    typeTimer = setInterval(() => {
      shown = Math.min(length, shown + perTick);
      write(vnText, line, shown);
      if (shown >= length) finishTyping();
    }, 16);
  }

  const speakProject = (p, prefix = "TruEKami", opts) => p && speak(`${prefix} // ${p.name}`, p.vnLine, opts);
  /* A hover preview: silent to screen readers, and it never talks over AUTO. */
  const previewProject = (p, prefix) => {
    if (!autoTimer) speakProject(p, prefix, { announce: false });
  };

  /* AUTO: the narrator walks through every project in the current filter. */
  const autoBtn = $("btn-auto");
  let autoTimer = 0;
  function stopAuto() {
    if (!autoTimer) return;
    clearTimeout(autoTimer);
    autoTimer = 0;
    vnBox.classList.remove("reading");
    autoBtn.setAttribute("aria-pressed", "false");
  }
  /* The rule under the text fills while a record is up, so you can see when the next one comes. */
  function readingBar(ms) {
    vnBox.style.setProperty("--read", `${ms}ms`);
    vnBox.classList.remove("reading");
    void vnBox.offsetWidth;
    vnBox.classList.add("reading");
  }
  function autoStep(i) {
    const list = filtered();
    if (i >= list.length) {
      autoTimer = 0;
      vnBox.classList.remove("reading");
      autoBtn.setAttribute("aria-pressed", "false");
      if (tell("auto-end", state.path)) return;
      speak("TruEKami // Narrator", "That was every record in this route. Pick one, or choose another route.");
      return;
    }
    selectProject(list[i].id, { auto: true });
    const readTime = 2600 + list[i].vnLine.length * (motionOn() ? 34 : 22);
    autoTimer = setTimeout(() => autoStep(i + 1), readTime);
    readingBar(readTime);
  }
  autoBtn.addEventListener("click", () => {
    if (autoTimer) return stopAuto();
    autoBtn.setAttribute("aria-pressed", "true");
    goTo($("archive"), () => setView("databank"));
    autoTimer = setTimeout(() => autoStep(0), motionOn() ? 420 : 1);
  });

  $("vn-advance").addEventListener("click", () => {
    if (typeTimer) return finishTyping();
    if (tell("advance")) return;
    stopAuto();
    if (introStep < INTRO.length - 1) {
      introStep += 1;
      speak("TruEKami // Narrator", INTRO[introStep]);
    } else {
      speakProject(byId(state.selectedId));
    }
  });

  function setHudHidden(hidden, keep = true) {
    vnHud.hidden = hidden;
    vnReopen.hidden = !hidden;
    document.body.classList.toggle("hud-hidden", hidden);
    $("btn-hide").setAttribute("aria-expanded", String(!hidden));
    vnReopen.setAttribute("aria-expanded", String(!hidden));
    if (keep) store.set("vvkami-hud", hidden ? "hidden" : "shown");
    if (hidden) {
      finishTyping();
      stopAuto();
    }
  }
  $("btn-hide").addEventListener("click", () => {
    setHudHidden(true);
    vnReopen.focus();
  });
  vnReopen.addEventListener("click", () => {
    setHudHidden(false);
    $("btn-hide").focus();
  });
  /* Phones: the HUD starts as two lines of text; MENU opens the controls and the full line. */
  $("btn-menu").addEventListener("click", (e) => {
    const open = vnBox.classList.toggle("open");
    e.currentTarget.setAttribute("aria-expanded", String(open));
  });

  /* ==========================================================================
     Theme, layout, motion, text speed
     ========================================================================== */
  function syncControls() {
    const t = theme();
    $("theme-toggle").textContent = t === "paper" ? "THEME: PAPER" : "THEME: NOCTURNE";
    $("theme-toggle").setAttribute(
      "aria-label",
      t === "paper" ? "Theme: Paper. Switch to Nocturne." : "Theme: Nocturne. Switch to Paper."
    );
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "paper" ? "#f4f1ea" : "#080a12");
    root.setAttribute("data-motion", state.motion);
    const press = (sel, attr, value) =>
      document.querySelectorAll(sel).forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value)));
    press("[data-theme-set]", "data-theme-set", t);
    press("[data-view]", "data-view", state.view);
    press("[data-motion-set]", "data-motion-set", state.motion);
    press("[data-speed-set]", "data-speed-set", state.speed);
    $("databank-view").hidden = state.view === "grid";
    $("grid-view").hidden = state.view !== "grid";
  }

  function setTheme(next, announce = true, guise = "") {
    store.set("vvkami-theme", next);
    store.set("vvkami-guise", guise); // the colours a secret has left (secrets.css)
    const wear = () => {
      root.setAttribute("data-skin", next);
      if (guise) root.setAttribute("data-guise", guise);
      else root.removeAttribute("data-guise");
      syncControls();
      sky.refresh();
      drawEdges();
    };
    // the page of the new theme is cut in over the old one
    if (next === theme() && guise === (root.getAttribute("data-guise") || "")) wear();
    else stage.reskin(wear);
    tell("theme", guise);
    if (announce) {
      speak(
        "SYSTEM // THEME",
        next === "paper"
          ? "Paper. Black ink and a red seal."
          : "Nocturne. Gold stars on obsidian."
      );
    }
  }
  const toggleTheme = () => setTheme(theme() === "nocturne" ? "paper" : "nocturne");

  function setView(next) {
    state.view = next === "grid" ? "grid" : "databank";
    store.set("vvkami-view", state.view);
    syncControls();
  }

  function setMotion(next) {
    state.motion = next === "reduced" ? "reduced" : "on";
    store.set("vvkami-motion", state.motion);
    syncControls();
    sky.refresh();
    if (!motionOn()) {
      finishTyping();
      stage.hush();
    }
  }

  /* Go to a part of the page. A far one is cut in, a near one is scrolled to. `change` is what
     else changes on the way (it hears whether the page is being cut), and `then` runs once the
     page stands there. */
  let opening = true; // until the page has started: an address with a record in it opens there at once
  function goTo(target, change, then, cut = false) {
    const jump = (behavior, cutting) => {
      if (change) change(cutting);
      target.scrollIntoView({ behavior });
      if (then) then();
    };
    const top = target.getBoundingClientRect().top;
    if (opening || !motionOn()) jump("instant");
    else if (cut || Math.abs(top) > window.innerHeight * 0.45) stage.leap(() => jump("instant", true), target);
    else jump("smooth");
  }
  document.querySelectorAll('.hud-nav a[href^="#"]').forEach((a) =>
    a.addEventListener("click", (e) => {
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey && tell("nav", a.dataset.spy)) return e.preventDefault();
      const target = document.querySelector(a.getAttribute("href"));
      if (!motionOn() || e.ctrlKey || e.metaKey || e.shiftKey) return; // the browser's own jump
      e.preventDefault();
      // before the jump: the browser keeps the place you leave with the address you leave, for Back
      if (location.hash !== a.getAttribute("href")) {
        try { history.pushState(null, "", a.getAttribute("href")); } catch (err) { /* sandboxed */ }
      }
      goTo(target, null, () => {
        target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true }); // Tab goes on from here
        stage.replay(target.querySelector(".section-bar"), "arrive", 1400);
      });
    })
  );

  $("theme-toggle").addEventListener("click", toggleTheme);
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.themeSet) setTheme(b.dataset.themeSet);
    else if (b.dataset.view) setView(b.dataset.view);
    else if (b.dataset.motionSet) setMotion(b.dataset.motionSet);
    else if (b.dataset.speedSet) {
      state.speed = b.dataset.speedSet;
      store.set("vvkami-speed", state.speed);
      syncControls();
      speak("SYSTEM // TEXT SPEED", "This is how fast the commentary types now.");
    }
  });

  /* ==========================================================================
     Archive: filter, data bank, compact grid
     ========================================================================== */
  const listEl = $("project-list");
  const recordEl = $("record-card");
  const dossierEl = $("dossier-panel");
  const gridEl = $("grid-view");
  const pathBar = $("path-bar");

  const filtered = () => (state.path === "all" ? projects : projects.filter((p) => p.path === state.path));
  const countIn = (path) => projects.filter((p) => p.path === path).length;

  function metaLine(p) {
    const bits = [p.language, p.release || p.status, `✦ ${p.stars}`];
    return bits.filter(Boolean).map(esc).join(" · ");
  }

  function renderPathBar() {
    const tabs = [{ path: "all", label: "All routes", n: projects.length, arc: "", kanji: "" }].concat(
      ARCS.map((a) => ({
        path: a.path, label: a.label, n: countIn(a.path), arc: `--arc: var(--arc-${Number(a.no)})`, kanji: a.kanji || "",
      }))
    );
    pathBar.innerHTML = tabs
      .map(
        (t) => `<button class="path-tab${t.kanji ? " path-tab--route" : ""}" type="button" data-path="${esc(t.path)}" style="${t.arc}"
          aria-pressed="${t.path === state.path}">${
            t.kanji ? `<span class="tab-kanji" lang="ja" aria-hidden="true">${esc(t.kanji)}</span>` : ""
          }${esc(t.label)} <span class="n">${t.n}</span></button>`
      )
      .join("");
    // The hero choices print the same route names as the tabs, so the two can't drift apart.
    document.querySelectorAll(".vn-choice").forEach((c) => {
      const arc = arcOf(c.dataset.route);
      if (arc.label) c.querySelector(".choice-label").textContent = arc.label;
    });
    document.querySelectorAll("[data-count]").forEach((el) => {
      const n = countIn(el.dataset.count);
      el.textContent = `${n} project${n === 1 ? "" : "s"}`;
    });
  }
  pathBar.addEventListener("click", (e) => {
    const tab = e.target.closest(".path-tab");
    if (tab) setPath(tab.dataset.path);
  });

  /* Records that have been opened keep their route's kanji lit in the list. */
  const read = new Set((store.get("vvkami-read") || "").split(",").filter(byId));
  function markRead(id) {
    if (read.has(id)) return;
    read.add(id);
    store.set("vvkami-read", [...read].join(","));
    if (read.size === projects.length) setTimeout(() => stage.stamp("全話", `All ${projects.length} records read`), 700);
  }

  function renderRail() {
    const list = filtered();
    if (!list.some((p) => p.id === state.selectedId)) state.selectedId = list[0]?.id || null;
    listEl.innerHTML = list
      .map(
        (p) => `<li class="project-item">
        <button type="button"${read.has(p.id) ? ' class="read"' : ""} data-id="${esc(p.id)}" style="${arcVar(p)}" ${p.id === state.selectedId ? 'aria-current="true"' : ""}>
          <span class="item-title">${esc(p.name)}</span>
          <span class="item-meta">${metaLine(p)}${p.docsUrl ? ' · <span class="live-tag">LIVE</span>' : ""}</span>
          <span class="item-kanji" lang="ja" aria-hidden="true">${esc(p.arc.kanji || "")}</span>
        </button>
      </li>`
      )
      .join("");
    // On phones the rail is a sideways strip: keep the open record's item in view.
    const cur = listEl.querySelector('[aria-current="true"]');
    if (cur && listEl.scrollWidth > listEl.clientWidth + 4) {
      listEl.scrollLeft = Math.max(0, cur.parentElement.offsetLeft - listEl.offsetLeft - 9);
    }
  }

  function relations(p) {
    const out = [];
    TRACES.edges.forEach((e) => {
      const find = (id) => byId(id) || upById(id);
      if (e.from === p.id && find(e.to)) out.push({ other: find(e.to), verb: e.verb });
      else if (e.to === p.id && find(e.from)) out.push({ other: find(e.from), verb: e.verbBack });
    });
    return out;
  }

  function renderRecord() {
    const p = byId(state.selectedId);
    if (!p) {
      recordEl.innerHTML = "";
      dossierEl.innerHTML = "";
      return;
    }
    const total = String(projects.length).padStart(2, "0");
    const art = p.preview
      ? `<figure class="record-art" style="--ratio: ${esc(p.preview.ratio || "16 / 9")}"><img src="${esc(p.preview.src)}" alt="${esc(p.preview.alt)}"
           width="${Number(p.preview.width) || 1120}" height="${Number(p.preview.height) || 630}" decoding="async" /></figure>
         <p class="record-caption">${p.preview.spec ? `<span class="cap-spec">${esc(p.preview.spec)}</span>` : ""}<span>${esc(p.preview.caption)}</span></p>`
      : `<div class="record-art record-art--plate" role="img" aria-label="Title card for ${esc(p.name)}">
           <span>RECORD ${String(p.index).padStart(2, "0")} / ${total}</span>
           <span class="plate-big" lang="ja">${esc(p.plate)}${p.plateSub ? `<small lang="en">${esc(p.plateSub)}</small>` : ""}</span>
           <span class="plate-foot"><span>${esc(p.kicker)}</span><span>${esc(p.arc.short.toUpperCase())}</span></span>
         </div>`;

    recordEl.setAttribute("style", arcVar(p));
    recordEl.innerHTML = `
      <div class="record-kicker">
        <span><span lang="ja">${esc(p.plate)}</span> // ${esc(p.kicker)}</span>
        <span class="no">${String(p.index).padStart(2, "0")} / ${total}</span>
      </div>
      <h3>${esc(p.name)}</h3>
      <div class="badge-row">
        <span class="badge badge--accent">${esc(p.status)}</span>
        ${p.release ? `<span class="badge badge--release">${esc(p.release)}</span>` : ""}
        <span class="badge">${esc(p.language)}</span>
        ${p.platforms.map((x) => `<span class="badge">${esc(x)}</span>`).join("")}
      </div>
      ${art}
      <div class="record-footer">
        <span>✦ ${p.stars} ${p.stars === 1 ? "star" : "stars"}</span>
        <span>Last push: ${esc(relDate(p.pushedAt))}</span>
      </div>`;

    const rel = relations(p);
    dossierEl.setAttribute("style", arcVar(p));
    dossierEl.innerHTML = `
      <span class="dossier-arc"><span lang="ja" aria-hidden="true">${esc(p.arc.kanji || "")}</span>${esc(p.arc.label)}</span>
      <p class="dossier-summary">${esc(p.summary)}</p>
      <div class="badge-row">${p.tags.map((t) => `<span class="badge">#${esc(t)}</span>`).join("")}</div>
      ${
        rel.length
          ? `<div>
              <div class="dossier-label">Connected traces</div>
              <div class="trace-chips">
                ${rel
                  .map((r) =>
                    r.other.url
                      ? `<a class="trace-chip" href="${esc(r.other.url)}" target="_blank" rel="noopener">
                          <span class="verb">${esc(r.verb)}</span><strong>${esc(r.other.name)} ↗</strong></a>`
                      : `<button type="button" class="trace-chip" data-id="${esc(r.other.id)}">
                          <span class="verb">${esc(r.verb)}</span><strong>${esc(r.other.name)}</strong></button>`
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }
      ${
        p.commits && p.commits.length
          ? `<div class="dossier-log">
              <div class="dossier-label">Latest commits</div>
              <ol class="commit-list">
                ${p.commits
                  .slice(0, 4)
                  .map((c) => `<li><time datetime="${esc(c.date)}">${esc(shortDate(c.date))}</time><span>${esc(c.message)}</span></li>`)
                  .join("")}
              </ol>
            </div>`
          : ""
      }
      <div class="cta-stack">
        ${p.docsUrl ? `<a class="btn" href="${esc(p.docsUrl)}">OPEN THE LIVE SITE →</a>` : ""}
        <a class="btn ${p.docsUrl ? "btn--secondary" : ""}" href="${esc(p.repoUrl)}" target="_blank" rel="noopener">VIEW ON GITHUB ↗</a>
      </div>`;
    fitLog();
  }

  /* The commit list only takes the room the record card leaves beside it. If the first
     commit does not fit whole, the block goes: a heading over nothing helps nobody. */
  function fitLog() {
    const log = dossierEl.querySelector(".dossier-log");
    if (!log) return;
    log.hidden = false;
    const list = log.querySelector(".commit-list").getBoundingClientRect();
    const first = log.querySelector("li").getBoundingClientRect();
    log.hidden = first.bottom > list.bottom + 1 || first.left > list.right - 2;
  }
  let fitLogTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(fitLogTimer);
    fitLogTimer = setTimeout(fitLog, 150);
  });
  window.addEventListener("load", fitLog);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitLog);

  function renderGrid() {
    gridEl.innerHTML = filtered()
      .map(
        (p) => `<article class="grid-card" data-id="${esc(p.id)}" style="${arcVar(p)}">
        <div>
          <div class="item-meta"><span lang="ja">${esc(p.plate)}</span> // ${esc(p.kicker)} · ${metaLine(p)}</div>
          <h3><button type="button" data-id="${esc(p.id)}" title="Open the record">${esc(p.name)}</button></h3>
          <p>${esc(p.summary)}</p>
        </div>
        <div class="grid-links">
          ${p.docsUrl ? `<a href="${esc(p.docsUrl)}">Live site →</a>` : ""}
          <a href="${esc(p.repoUrl)}" target="_blank" rel="noopener">GitHub ↗</a>
        </div>
      </article>`
      )
      .join("");
  }

  function renderArchive() {
    renderRail();
    renderRecord();
    renderGrid();
    syncTraceState();
    tell("drawn");
  }

  function setPath(next) {
    stopAuto();
    state.path = next;
    pathBar.querySelectorAll(".path-tab").forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.path === next)));
    renderArchive();
    stage.replay($("databank-view"), "deal", 1100);
  }

  /* The record cuts in from the left when you move forward through the list, from the right when you go back.
     The one it replaces stays under it (stage.ghost) until the cut is through. */
  function cutRecord(dir) {
    if (!motionOn() || !dir) return;
    [recordEl, dossierEl].forEach((el) => {
      el.classList.remove("cut-fwd", "cut-back", "reveal", "in", "wipe");
      void el.offsetWidth; // restart the animation
      el.classList.add(dir === "back" ? "cut-back" : "cut-fwd");
    });
  }

  function selectProject(id, opts = {}) {
    const p = byId(id);
    if (!p) return;
    if (!opts.auto) stopAuto();
    markRead(p.id);
    const open = (cutting) => {
      if (state.path !== "all" && p.path !== state.path) setPath("all");
      const from = byId(state.selectedId);
      const dir = !from || from.id === p.id ? "" : p.index < from.index ? "back" : "fwd";
      if (dir && !cutting) stage.ghost(recordEl);
      state.selectedId = p.id;
      if (opts.openRecord) setView("databank");
      renderArchive();
      if (!cutting) cutRecord(dir); // one cut is enough
    };
    const landed = () => {
      if (opts.focus) listEl.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
      if (!opening) stage.fly(recordEl.querySelector("h3"), listEl.querySelector('[aria-current="true"]'));
      if (!opening && !opts.auto) tell("record", p);
    };
    if (opts.announce !== false) speakProject(p, opts.prefix);
    try { history.replaceState(null, "", "#" + p.id); } catch (e) { /* sandboxed */ }
    if (opts.scroll) return goTo($("archive"), open, landed, opts.openRecord && state.view === "grid");
    open();
    landed();
  }

  // Rail: click, hover commentary, arrow keys
  listEl.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]");
    if (b) selectProject(b.dataset.id, { focus: true });
  });
  listEl.addEventListener("mouseover", (e) => {
    const b = e.target.closest("button[data-id]");
    if (b && !b.contains(e.relatedTarget)) previewProject(byId(b.dataset.id));
  });
  listEl.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const list = filtered();
    const at = list.findIndex((p) => p.id === state.selectedId);
    const next = list[at + step];
    if (next) {
      e.preventDefault();
      selectProject(next.id, { focus: true });
    }
  });

  dossierEl.addEventListener("click", (e) => {
    const chip = e.target.closest("button.trace-chip");
    // the chip is redrawn: hand focus to the rail. On a phone the record is further up: go back to it.
    if (chip) selectProject(chip.dataset.id, { focus: true, scroll: recordEl.getBoundingClientRect().bottom < 160 });
  });

  gridEl.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]");
    if (b) selectProject(b.dataset.id, { openRecord: true, scroll: true, focus: true });
  });
  gridEl.addEventListener("mouseover", (e) => {
    const card = e.target.closest(".grid-card");
    if (card && !card.contains(e.relatedTarget)) previewProject(byId(card.dataset.id));
  });

  // AUTO is a carousel: it stops as soon as the visitor takes over the archive.
  $("archive").addEventListener("focusin", stopAuto);
  $("archive").addEventListener("pointerdown", stopAuto);

  // Hero route choices: a hard cut to a chapter title card, then the filtered archive
  const chapterCard = $("chapter-card");
  const cardTime = window.PageStage ? window.PageStage.card : 860;
  let chapterTimer = 0;
  let chapterOut = 0;
  document.querySelectorAll(".vn-choice").forEach((choice) => {
    choice.addEventListener("click", () => {
      const arc = arcOf(choice.dataset.route);
      const land = () => {
        setPath(arc.path);
        $("archive").scrollIntoView({ behavior: "instant" });
        const n = countIn(arc.path);
        speak("SYSTEM // ROUTE", `${arc.label} selected. ${n} record${n === 1 ? "" : "s"} on file.`);
      };
      if (!motionOn()) return land();
      $("chapter-kanji").textContent = arc.kanji || arc.no;
      $("chapter-no").textContent = `ROUTE ${arc.no}`;
      $("chapter-title").textContent = arc.card || arc.short;
      chapterCard.classList.remove("leaving");
      chapterCard.style.setProperty("--arc", `var(--plate-${Number(arc.no)})`);
      chapterCard.classList.add("active"); // a hard cut in
      clearTimeout(chapterTimer);
      clearTimeout(chapterOut);
      setTimeout(land, 90);
      chapterOut = setTimeout(() => {
        chapterCard.classList.add("leaving"); // a wipe out, and the records are dealt under it
        stage.replay($("databank-view"), "deal", 1100);
      }, cardTime);
      chapterTimer = setTimeout(() => chapterCard.classList.remove("active", "leaving"), cardTime + 360);
      stage.chapter(chapterCard); // last: the card leaves even if its effect fails
    });
  });

  /* ==========================================================================
     Hero side: live sites and numbers
     ========================================================================== */
  function renderHeroSide() {
    $("live-sites").innerHTML = projects
      .filter((p) => p.docsUrl)
      .map(
        (p) => `<li><a href="${esc(p.docsUrl)}" data-id="${esc(p.id)}">
          <strong>${esc(p.name)}</strong><span class="go" aria-hidden="true">→</span>
          <small>${esc(p.release || p.status)} · pushed ${esc(relDate(p.pushedAt))}</small>
        </a></li>`
      )
      .join("");
    $("stat-count").textContent = String(projects.length);
    $("stat-stars").textContent = String(projects.reduce((n, p) => n + p.stars, 0));
    const latest = projects.filter((p) => p.pushedAt).sort((a, b) => b.pushedAt.localeCompare(a.pushedAt))[0];
    $("stat-push").textContent = latest ? `${relDate(latest.pushedAt)} · ${latest.name}` : "unknown";
    if (GH.syncedAt) $("sync-note").textContent = ` GitHub numbers synced ${shortDate(GH.syncedAt)}.`;

    const next = projects.find((p) => p.nextEpisode);
    if (next) {
      $("next-episode").hidden = false;
      $("next-title").textContent = next.name;
      $("next-line").textContent = next.nextEpisode;
      $("next-repo").href = next.repoUrl;
      $("next-open").onclick = () => selectProject(next.id, { openRecord: true, scroll: true });
    }
  }
  $("live-sites").addEventListener("mouseover", (e) => {
    const a = e.target.closest("a[data-id]");
    if (a && !a.contains(e.relatedTarget)) previewProject(byId(a.dataset.id));
  });

  /* Title reel: every record's title card passes at one constant speed (50 px a second),
     however long the row is. Decorative, hidden from screen readers, still when motion is reduced. */
  function renderReel() {
    const track = $("title-reel");
    if (!track) return;
    const one = projects
      .map(
        (p) => `<span class="reel-item" style="${arcVar(p)}">${esc(p.plate)}${
          p.plateSub ? `<small lang="en">${esc(p.plateSub)}</small>` : ""
        }</span>`
      )
      .join("");
    track.innerHTML = one.repeat(4); // two identical halves, so the loop has no seam
    const setSpeed = () => track.style.setProperty("--reel-time", `${Math.max(10, track.scrollWidth / 2 / 50)}s`);
    setSpeed();
    document.fonts?.ready.then(setSpeed);
  }

  /* ==========================================================================
     Trace constellation
     ========================================================================== */
  const board = $("trace-board");
  const svg = $("trace-lines");
  const nodeEls = {};
  const SVG_NS = "http://www.w3.org/2000/svg";

  /* A long name folds between its words, not inside one: BaiserMusic|Player */
  const foldable = (name) => esc(name).replace(/([a-z])([A-Z])|-(?=\w)/g, (m, a, b) => (a ? `${a}<wbr>${b}` : "-<wbr>"));
  function renderTraces() {
    TRACES.tiers.forEach((tier) => {
      const wrap = document.createElement("div");
      wrap.className = "trace-tier";
      const [layer, ...name] = tier.label.split(" · ");
      wrap.innerHTML = `<span class="tier-label"><b>${esc(layer)}</b>${esc(name.join(" · "))}</span><div class="trace-nodes"></div>`;
      const row = wrap.querySelector(".trace-nodes");
      tier.nodes.forEach((id) => {
        const p = byId(id);
        const up = upById(id);
        if (!p && !up) return;
        const el = document.createElement(p ? "button" : "a");
        if (p) {
          el.type = "button";
          el.className = "trace-node" + (p.status === "Early stage" ? " trace-node--early" : "");
          el.setAttribute("style", arcVar(p));
        } else {
          el.className = "trace-node trace-node--upstream";
          el.href = up.url;
          el.target = "_blank";
          el.rel = "noopener";
        }
        el.dataset.node = id;
        el.innerHTML = `<span class="node-star" aria-hidden="true"></span><strong>${foldable((p || up).name)}</strong>
          <small>${esc(p ? TRACES.notes?.[id] || p.kicker : up.note)}</small>`;
        row.appendChild(el);
        nodeEls[id] = el;
      });
      board.appendChild(wrap);
    });
    // Records with no place on the chart are named under it, so the heading stays honest.
    const onChart = new Set(TRACES.tiers.flatMap((t) => t.nodes));
    const solo = projects.filter((p) => !onChart.has(p.id)).map((p) => p.name);
    if (solo.length) {
      const names = "ListFormat" in Intl ? new Intl.ListFormat("en", { type: "conjunction" }).format(solo) : solo.join(", ");
      $("trace-solo").textContent = `Not on this chart: ${names}. ${solo.length === 1 ? "It stands" : "They stand"} on ${solo.length === 1 ? "its" : "their"} own.`;
      $("trace-solo").hidden = false;
    }
  }

  const edgesOf = (id) => TRACES.edges.filter((e) => e.from === id || e.to === id);

  /** An SVG path through `pts` with rounded corners. */
  function roundedPath(pts, r) {
    const p = pts.filter((pt, i) => i === 0 || Math.hypot(pt[0] - pts[i - 1][0], pt[1] - pts[i - 1][1]) > 0.5);
    let d = `M${p[0][0]},${p[0][1]}`;
    for (let i = 1; i < p.length - 1; i++) {
      const [px, py] = p[i - 1], [x, y] = p[i], [nx, ny] = p[i + 1];
      const d1 = Math.hypot(x - px, y - py), d2 = Math.hypot(nx - x, ny - y);
      const rr = Math.min(r, d1 / 2, d2 / 2);
      d += ` L${x - ((x - px) / d1) * rr},${y - ((y - py) / d1) * rr} Q${x},${y} ${x + ((nx - x) / d2) * rr},${y + ((ny - y) / d2) * rr}`;
    }
    const last = p[p.length - 1];
    return `${d} L${last[0]},${last[1]}`;
  }

  /* Lines are measured from the laid-out nodes, so they follow any wrap.
       same row      straight across
       next row      a curve, bottom to top
       further away  around the outside in its own lane: straight from the sides when both
                     nodes sit on that edge of the board, otherwise through the gaps between rows.
     A line never runs behind a node. */
  function drawEdges() {
    if (!board.offsetParent) return;
    const br = board.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${br.width} ${br.height}`);
    const rects = {};
    Object.entries(nodeEls).forEach(([id, el]) => {
      const r = el.getBoundingClientRect();
      rects[id] = { id, l: r.left - br.left, t: r.top - br.top, r: r.right - br.left, b: r.bottom - br.top, w: r.width, h: r.height };
    });
    const all = Object.values(rects);
    const rowTops = [];
    all.map((r) => r.t).sort((x, y) => x - y).forEach((t) => {
      if (!rowTops.length || t - rowTops[rowTops.length - 1] > 8) rowTops.push(t);
    });
    const rowOf = (r) => rowTops.reduce((best, t, i) => (Math.abs(t - r.t) < Math.abs(rowTops[best] - r.t) ? i : best), 0);
    all.forEach((r) => (r.row = rowOf(r)));
    const minL = Math.min(...all.map((r) => r.l));
    const maxR = Math.max(...all.map((r) => r.r));
    const center = (minL + maxR) / 2;
    const outer = (r, side) => !all.some((o) => o.row === r.row && (side === "l" ? o.l < r.l - 1 : o.r > r.r + 1));

    const plan = TRACES.edges
      .filter((e) => nodeEls[e.from] && nodeEls[e.to])
      .map((e) => {
        let a = rects[e.from], b = rects[e.to];
        if (a.row > b.row) [a, b] = [b, a]; // a is the upper node
        const gap = b.row - a.row;
        const p = { e, a, b, mode: gap === 0 ? "row" : gap === 1 ? "curve" : "around", span: b.t - a.t };
        if (p.mode === "around") {
          const mid = (a.l + a.r + b.l + b.r) / 4;
          const near = Math.abs(mid - center) < 6 ? (e.kind === "base" ? "r" : "l") : mid < center ? "l" : "r";
          const far = near === "l" ? "r" : "l";
          const clean = (side) => outer(a, side) && outer(b, side);
          p.side = clean(near) ? near : clean(far) ? far : near;
          p.fromSides = clean(p.side);
        }
        return p;
      });

    // Lanes: one per line on each side, shorter lines nearer the nodes.
    const lanes = { l: [], r: [] };
    plan.filter((p) => p.mode === "around").sort((x, y) => x.span - y.span).forEach((p) => lanes[p.side].push(p));
    const step = Math.min(9, 44 / Math.max(1, lanes.l.length, lanes.r.length));
    const laneX = (p) => {
      const i = lanes[p.side].indexOf(p);
      return p.side === "l" ? minL - 11 - i * step : maxR + 11 + i * step;
    };

    // Ports: spread the lines that share one edge of a node.
    const ports = {};
    const usePort = (key, p, at) => (ports[key] = ports[key] || []).push({ p, at });
    plan.forEach((p) => {
      if (p.mode === "row") return;
      if (p.mode === "around" && p.fromSides) {
        usePort(`${p.a.id}:${p.side}`, p, p.b.t);
        usePort(`${p.b.id}:${p.side}`, p, p.a.t);
      } else {
        const pull = p.mode === "around" ? (p.side === "l" ? -1e5 : 1e5) : 0; // lane lines leave from the lane's side
        usePort(`${p.a.id}:b`, p, p.b.l + pull);
        usePort(`${p.b.id}:t`, p, p.a.l + pull);
      }
    });
    const slot = (key, p) => {
      const list = ports[key].slice().sort((x, y) => x.at - y.at);
      return (list.findIndex((x) => x.p === p) + 1) / (list.length + 1);
    };

    svg.textContent = "";
    plan.forEach((p) => {
      const { a, b, e } = p;
      let x1, y1, x2, y2, d;
      if (p.mode === "row") {
        const [left, right] = a.l < b.l ? [a, b] : [b, a];
        x1 = left.r; y1 = left.t + left.h / 2; x2 = right.l; y2 = right.t + right.h / 2;
        d = `M${x1},${y1} L${x2},${y2}`;
      } else if (p.mode === "curve") {
        x1 = a.l + a.w * slot(`${a.id}:b`, p); y1 = a.b;
        x2 = b.l + b.w * slot(`${b.id}:t`, p); y2 = b.t;
        const bend = Math.max(14, (y2 - y1) * 0.5);
        d = `M${x1},${y1} C${x1},${y1 + bend} ${x2},${y2 - bend} ${x2},${y2}`;
      } else if (p.fromSides) {
        const lx = laneX(p);
        x1 = p.side === "l" ? a.l : a.r; y1 = a.t + a.h * slot(`${a.id}:${p.side}`, p);
        x2 = p.side === "l" ? b.l : b.r; y2 = b.t + b.h * slot(`${b.id}:${p.side}`, p);
        d = roundedPath([[x1, y1], [lx, y1], [lx, y2], [x2, y2]], 7);
      } else {
        const lx = laneX(p);
        const off = 7 + (lanes[p.side].indexOf(p) % 3) * 4;
        x1 = a.l + a.w * slot(`${a.id}:b`, p); y1 = a.b;
        x2 = b.l + b.w * slot(`${b.id}:t`, p); y2 = b.t;
        d = roundedPath([[x1, y1], [x1, y1 + off], [lx, y1 + off], [lx, y2 - off], [x2, y2 - off], [x2, y2]], 6);
      }
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("class", `kind-${e.kind}`);
      path.dataset.from = e.from;
      path.dataset.to = e.to;
      path.dataset.start = p.mode === "row" && b.l < a.l ? b.id : a.id; // the star this line is drawn from
      svg.appendChild(path);
      [[x1, y1], [x2, y2]].forEach(([cx, cy]) => {
        const c = document.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", cx);
        c.setAttribute("cy", cy);
        c.setAttribute("r", e.kind === "base" ? 2.5 : 3);
        c.dataset.from = e.from;
        c.dataset.to = e.to;
        svg.appendChild(c);
      });
    });
    syncTraceState();
    tell("edges");
  }

  let hotId = null;
  function syncTraceState() {
    const focusId = hotId || (nodeEls[state.selectedId] ? state.selectedId : null);
    const linked = new Set(focusId ? [focusId] : []);
    if (focusId) edgesOf(focusId).forEach((e) => linked.add(e.from).add(e.to));
    Object.entries(nodeEls).forEach(([id, el]) => {
      el.classList.toggle("active", id === state.selectedId);
      el.classList.toggle("linked", linked.has(id));
    });
    svg.querySelectorAll("path, circle").forEach((el) => {
      el.classList.toggle("lit", Boolean(focusId) && (el.dataset.from === focusId || el.dataset.to === focusId));
    });
    board.classList.toggle("hot", Boolean(hotId));
  }

  function heat(id) {
    const other = id !== hotId;
    hotId = id;
    syncTraceState();
    if (other) {
      stage.lights(svg, id, nodeEls);
      tell("star", id);
    }
  }
  /* Hover and focus previews: kept out of the live region (the node's own name is already read). */
  function speakNode(id) {
    if (autoTimer) return;
    const up = upById(id);
    if (up) speak(`UPSTREAM // ${up.name}`, up.vnLine, { announce: false });
    else speakProject(byId(id), "TRACE", { announce: false });
  }
  board.addEventListener("mouseover", (e) => {
    const node = e.target.closest(".trace-node");
    if (node && !node.contains(e.relatedTarget)) {
      heat(node.dataset.node);
      speakNode(node.dataset.node);
    }
  });
  board.addEventListener("mouseout", (e) => {
    const node = e.target.closest(".trace-node");
    if (node && !node.contains(e.relatedTarget)) heat(null);
  });
  board.addEventListener("focusin", (e) => {
    const node = e.target.closest(".trace-node");
    if (node) {
      heat(node.dataset.node);
      speakNode(node.dataset.node);
    }
  });
  board.addEventListener("focusout", () => heat(null));
  /* A mouse has hover and a keyboard has focus to light the lines first. A finger has neither,
     so on touch the first tap lights a star's lines and the second tap opens it. */
  let lastPointer = "mouse";
  let armedId = null;
  board.addEventListener("pointerdown", (e) => {
    lastPointer = e.pointerType || "mouse";
  });
  board.addEventListener("click", (e) => {
    const node = e.target.closest(".trace-node");
    if (!node) return;
    const id = node.dataset.node;
    const byTouch = e.detail !== 0 && (lastPointer === "touch" || lastPointer === "pen");
    if (byTouch && armedId !== id) {
      e.preventDefault(); // an upstream star is a link: hold it for the second tap
      armedId = id;
      heat(id);
      if (byId(id)) selectProject(id, { prefix: "TRACE" });
      else speakNode(id);
      return;
    }
    armedId = null;
    if (byId(id)) selectProject(id, { openRecord: true, scroll: true, prefix: "TRACE" });
  });

  if ("ResizeObserver" in window) new ResizeObserver(drawEdges).observe(board);
  else window.addEventListener("resize", drawEdges);
  document.fonts?.ready.then(drawEdges);

  /* ==========================================================================
     Dialogs: LOG and CONFIG
     ========================================================================== */
  const logDialog = $("log-dialog");
  const configDialog = $("config-dialog");

  function renderBacklog() {
    const rows = [];
    projects.forEach((p) => p.commits.forEach((c) => rows.push({ p, ...c })));
    rows.sort((a, b) => b.date.localeCompare(a.date));
    $("backlog-list").innerHTML = rows.length
      ? rows
          .slice(0, 16)
          .map(
            (r) => `<li style="${arcVar(r.p)}">
            <div class="backlog-meta"><span>${esc(shortDate(r.date))}</span>
              <button type="button" data-id="${esc(r.p.id)}">${esc(r.p.name)}</button></div>
            <div>${esc(r.message)}</div>
          </li>`
          )
          .join("")
      : "<li>No commits on file yet. Run scripts/sync-github.mjs to fill the log.</li>";
  }
  $("backlog-list").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]");
    if (!b) return;
    logDialog.close();
    selectProject(b.dataset.id, { openRecord: true, scroll: true });
  });

  function openDialog(d) {
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
  }
  $("btn-log").addEventListener("click", () => openDialog(logDialog));
  $("btn-config").addEventListener("click", () => openDialog(configDialog));
  [logDialog, configDialog].forEach((d) => {
    d.addEventListener("click", (e) => {
      if (e.target === d || e.target.closest("[data-close]")) d.close();
    });
  });

  /* ==========================================================================
     Falling stars
     ========================================================================== */
  const sky = (function () {
    const canvas = $("starfield");
    const ctx = canvas.getContext("2d");
    let w = 0, h = 0, raf = 0, last = 0, nextMeteor = 0, showerUntil = 0;
    let fixed = [], motes = [], meteors = [];
    const rand = (a, b) => a + Math.random() * (b - a);
    const palette = () => {
      const own = window.HubGuise && window.HubGuise(); // a colour set brings its own (secrets.js)
      if (own) return { a: own.gold, b: own.hot };
      return theme() === "paper" ? { a: "#111114", b: "#c81d25" } : { a: "#e5c07b", b: "#8436ff" };
    };

    function seed() {
      const area = (w * h) / 1e6;
      fixed = Array.from({ length: Math.round(120 * area) + 40 }, () => ({
        x: Math.random() * w, y: Math.random() * h, r: rand(0.3, 1.1), phase: rand(0, 6.28), speed: rand(0.4, 1.4),
      }));
      motes = Array.from({ length: Math.round(34 * area) + 16 }, () => ({
        x: Math.random() * w, y: Math.random() * h, r: rand(0.6, 1.9), vy: rand(6, 20), second: Math.random() > 0.76,
      }));
    }

    /* A phone's address bar changes the height while you scroll. Only a new width reseeds the sky;
       a new height stretches the stars that are already there, so nothing jumps. */
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const oldW = w, oldH = h;
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (w !== oldW || !fixed.length) seed();
      else if (oldH && h !== oldH) {
        const k = h / oldH;
        fixed.forEach((s) => (s.y *= k));
        motes.forEach((m) => (m.y *= k));
      }
      refresh();
    }

    function meteor(fromShower) {
      const angle = fromShower ? rand(1.25, 1.75) : rand(0.55, 0.95); // radians from the x axis; shower falls near-vertical
      const speed = fromShower ? rand(700, 1300) : rand(520, 820);
      meteors.push({
        x: fromShower ? rand(-0.05, 1.05) * w : rand(0.1, 0.95) * w,
        y: fromShower ? rand(-0.3, 0) * h : rand(-0.1, 0.3) * h,
        vx: Math.cos(angle) * speed * (fromShower ? 0.25 : -1),
        vy: Math.sin(angle) * speed,
        len: fromShower ? rand(140, 320) : rand(110, 190),
        life: 0,
        max: fromShower ? rand(0.9, 1.6) : rand(0.7, 1.1),
        second: Math.random() > 0.7,
      });
    }

    function draw(t, dt) {
      const pal = palette();
      const paper = theme() === "paper";
      ctx.clearRect(0, 0, w, h);
      // depth: scrolling moves the near stars more than the far ones
      const past = motionOn() ? window.scrollY : 0;
      const deep = (y, by) => (((y - past * by) % (h || 1)) + h) % (h || 1);
      if (!paper) {
        for (const s of fixed) {
          ctx.globalAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(s.phase + t * s.speed));
          ctx.fillStyle = "#eef1f8";
          ctx.fillRect(s.x, deep(s.y, s.r * 0.05), s.r, s.r);
        }
        for (const m of motes) {
          m.y += m.vy * dt;
          if (m.y > h + 4) { m.y = -4; m.x = Math.random() * w; }
          const tail = m.vy * 0.9;
          const y = deep(m.y, m.r * 0.08);
          const g = ctx.createLinearGradient(m.x, y - tail, m.x, y);
          const col = m.second ? pal.b : pal.a;
          g.addColorStop(0, "transparent");
          g.addColorStop(1, col);
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = g;
          ctx.lineWidth = m.r * 0.8;
          ctx.beginPath();
          ctx.moveTo(m.x, y - tail);
          ctx.lineTo(m.x, y);
          ctx.stroke();
          ctx.globalAlpha = 0.8;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(m.x, y, m.r, 0, 6.2832);
          ctx.fill();
        }
      }
      for (const m of meteors) {
        m.life += dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const v = Math.hypot(m.vx, m.vy);
        const tx = m.x - (m.vx / v) * m.len;
        const ty = m.y - (m.vy / v) * m.len;
        const fade = Math.max(0, 1 - m.life / m.max);
        const col = m.second ? pal.b : pal.a;
        const g = ctx.createLinearGradient(tx, ty, m.x, m.y);
        g.addColorStop(0, "transparent");
        g.addColorStop(1, col);
        ctx.globalAlpha = fade;
        ctx.strokeStyle = g;
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(m.x, m.y);
        ctx.stroke();
        ctx.fillStyle = paper ? col : "#ffffff";
        ctx.beginPath();
        ctx.arc(m.x, m.y, 1.4, 0, 6.2832);
        ctx.fill();
      }
      meteors = meteors.filter((m) => m.life < m.max && m.y < h + 260);
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      const t = now / 1000;
      const dt = Math.min(0.05, last ? t - last : 0.016);
      last = t;
      const showering = now < showerUntil;
      if (showering && Math.random() < 0.55) meteor(true);
      if (!showering && theme() !== "paper" && now > nextMeteor) {
        meteor(false);
        nextMeteor = now + rand(3800, 9000);
      }
      draw(t, dt);
      const keep = motionOn() && !document.hidden && (theme() !== "paper" || showering || meteors.length);
      raf = keep ? requestAnimationFrame(frame) : 0;
    }

    function refresh() {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      // page-stage.js paints the sky of a colour set: this one stays empty then
      const deeper = window.PageStage && window.PageStage.sky(motionOn(), refresh);
      if (deeper) return ctx.clearRect(0, 0, w, h);
      if (motionOn() && !document.hidden) {
        nextMeteor = performance.now() + rand(1500, 4000);
        raf = requestAnimationFrame(frame);
      } else {
        meteors = [];
        draw(0, 0); // a still sky
      }
    }

    function shower() {
      if (!motionOn() || (window.PageStage && window.PageStage.shower())) return;
      showerUntil = performance.now() + 2600;
      if (!raf) raf = requestAnimationFrame(frame);
    }

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 120);
    });
    document.addEventListener("visibilitychange", refresh);
    return { resize, refresh, shower };
  })();

  /* ==========================================================================
     One, two, three, four
     ========================================================================== */
  const emblem = $("star-trigger");
  const quote = $("hero-quote");
  const flashEl = $("shaft-flash");
  const flashKanji = $("shaft-flash-kanji");
  const COUNT_WORDS = ["One.", "Two.", "Three.", "Four."];
  const heroIndex = document.querySelector(".hero-index");
  const heroKanji = heroIndex.querySelector(".kanji-block");
  /* 黒, black, turns 紫, Baiser's violet, on the hero's own card for as long as the stars fall; on paper it is 赤, red. */
  const fallKanji = () => (theme() === "paper" ? "赤" : "紫");
  function heroAka(on) {
    heroIndex.classList.toggle("aka", on);
    heroKanji.textContent = on ? fallKanji() : "黒";
  }
  let count = 0;
  let countTimer = 0;

  function setCount(n) {
    count = n;
    quote.querySelectorAll(".count").forEach((el) => el.classList.toggle("lit", Number(el.dataset.n) <= n));
  }

  function makeStarsFall() {
    tell("fall");
    const line = PROFILE.bio || "I'll make those stars... Fall~";
    if (!window.VVKAMI_COUNT && motionOn()) {
      sky.shower();
      return speak("TruEKami // Magia Baiser", line);
    }
    quote.classList.add("fallen");
    if (!motionOn()) {
      setTimeout(() => quote.classList.remove("fallen"), 4200);
      speak("TruEKami // Magia Baiser", line + " (Motion is reduced, so the sky stays still.)");
      return;
    }
    flashKanji.textContent = "黒";
    flashEl.classList.remove("red");
    flashEl.classList.add("active");
    setTimeout(() => {
      flashKanji.textContent = fallKanji();
      flashEl.classList.add("red");
    }, 170);
    setTimeout(() => {
      flashEl.classList.remove("active", "red");
      heroAka(true);
      const wait = stage.vow(sky.shower) || 0; // the vow on title cards the first time, then the stars
      setTimeout(() => heroAka(false), wait + 2800);
      setTimeout(() => quote.classList.remove("fallen"), wait + 3800);
      speak("TruEKami // Magia Baiser", line);
    }, 360);
  }

  const holdCount = (ms) => {
    clearTimeout(countTimer);
    countTimer = setTimeout(() => setCount(0), ms);
  };
  emblem.addEventListener("click", (e) => {
    const word = e.target.closest(".count");
    if (tell("word", word ? Number(word.dataset.n) : 0)) return;
    clearTimeout(countTimer);
    setCount(count + 1);
    if (window.VVKAMI_COUNT) stage.count(quote.querySelector(`.count[data-n="${Math.min(4, count)}"]`), count);
    if (count >= 4) {
      setTimeout(() => setCount(0), 600);
      makeStarsFall();
      return;
    }
    speak("TruEKami // …", COUNT_WORDS[count - 1]);
    holdCount(3200);
    tell("count", count);
  });

  /* Up, up, down, down, left, right, left, right, B, A: anywhere outside a text box. */
  const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
  let konamiAt = 0;
  window.addEventListener("keydown", (e) => {
    if (!window.VVKAMI_COUNT || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    konamiAt = key === KONAMI[konamiAt] ? konamiAt + 1 : key === KONAMI[0] ? 1 : 0;
    if (konamiAt < KONAMI.length) return;
    konamiAt = 0;
    makeStarsFall();
  });

  /* ==========================================================================
     Nav scrollspy, deep links, live refresh
     ========================================================================== */
  if ("IntersectionObserver" in window) {
    const pills = document.querySelectorAll("[data-spy]");
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) pills.forEach((p) => p.classList.toggle("active", p.dataset.spy === en.target.id));
        });
      },
      { rootMargin: "-35% 0px -55% 0px" }
    );
    document.querySelectorAll("#archive, #traces").forEach((s) => spy.observe(s));
  }

  function routeFromHash() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; } // a broken address, such as #%
    if (byId(id)) selectProject(id, { openRecord: true, scroll: true, announce: false });
  }
  window.addEventListener("hashchange", routeFromHash);

  /* Stars and push dates straight from GitHub, at most once every three hours per visitor.
     Fails quietly (offline, rate limit, sandbox): the synced snapshot stays on screen. */
  async function refreshFromGitHub() {
    const KEY = "vvkami-gh-live";
    const apply = (map) => {
      let changed = false;
      projects.forEach((p) => {
        const live = map[p.name];
        if (!live) return;
        if (live.stars !== p.stars || live.pushedAt !== p.pushedAt) changed = true;
        p.stars = live.stars;
        p.pushedAt = live.pushedAt;
      });
      if (changed) {
        // The lists are redrawn: put keyboard focus back on the same item afterwards.
        const active = document.activeElement;
        const holder = active?.closest?.("#live-sites, #project-list, #grid-view, #dossier-panel");
        const fid = active?.dataset?.id;
        renderHeroSide();
        renderArchive();
        if (holder && fid) holder.querySelector(`[data-id="${CSS.escape(fid)}"]`)?.focus({ preventScroll: true });
      }
    };
    try {
      const cached = JSON.parse(store.get(KEY) || "null");
      if (cached && Date.now() - cached.t < 3 * 3600 * 1000) return apply(cached.map);
      if (!/^https?:$/.test(location.protocol)) return;
      const res = await fetch(`https://api.github.com/users/${PROFILE.handle}/repos?per_page=100&sort=pushed`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) return;
      const map = {};
      (await res.json()).forEach((r) => (map[r.name] = { stars: r.stargazers_count, pushedAt: r.pushed_at }));
      store.set(KEY, JSON.stringify({ t: Date.now(), map }));
      apply(map);
    } catch (e) {
      /* keep the snapshot */
    }
  }

  /* Entrances: cards WIPE in, text RISEs, each once, as it first scrolls into view.
     Nothing is hidden unless this ran, and nothing at all when motion is reduced. */
  function setupReveals() {
    if (!("IntersectionObserver" in window) || !motionOn()) return;
    const marks = [
      [".title-hero:not(.dawn *)", "wipe"], [".title-reel", "rise"], [".section-bar", "rise"], [".path-bar", "rise"],
      [".section-note", "rise"], [".rail", "wipe"], [".record-card", "wipe"], [".dossier-panel", "wipe"],
      [".trace-board", "wipe"], [".next-card", "wipe"],
    ];
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          const el = en.target;
          io.unobserve(el);
          el.classList.add("in");
          stage.replay(el, "arrive", 2200); // what is inside comes in after it, piece by piece
          if (el === board) stage.ink(svg);
          const done = (ev) => {
            if (ev.target !== el) return;
            el.removeEventListener("animationend", done);
            el.classList.remove("reveal", "in", "wipe", "rise");
          };
          el.addEventListener("animationend", done);
        });
      },
      { rootMargin: "0px 0px -6% 0px" }
    );
    marks.forEach(([sel, kind]) =>
      document.querySelectorAll(sel).forEach((el) => {
        el.classList.add("reveal", kind);
        io.observe(el);
      })
    );
    root.classList.add("reveal-ready");
  }

  /* What secrets.js works with. */
  window.Hub = {
    plain, write,
    projects, state, store, speak, selectProject, setTheme, setView, setHudHidden, motionOn, holdCount, goTo, edges: TRACES.edges, stage,
    typing: () => Boolean(typeTimer), hudHidden: () => vnHud.hidden, setCount,
  };

  /* ---------- boot ---------- */
  syncControls();
  renderPathBar();
  renderHeroSide();
  renderReel();
  renderTraces();
  renderBacklog();
  renderArchive();
  sky.resize();
  drawEdges();
  setupReveals();
  stage.slider(document.querySelector(".rail"), listEl, '[aria-current="true"]');
  stage.slider(pathBar, pathBar, '[aria-pressed="true"]');
  stage.slider(document.querySelector(".section-actions .seg"), document.querySelector(".section-actions .seg"), '[aria-pressed="true"]');
  stage.idle(board, svg, nodeEls);
  if (store.get("vvkami-hud") === "hidden") setHudHidden(true);
  speak("TruEKami // Narrator", INTRO[0] || "Welcome.");
  routeFromHash();
  opening = false;
  root.classList.add("up");
  stage.dawn();
  if (state.selectedId) markRead(state.selectedId);
  refreshFromGitHub();
})();
