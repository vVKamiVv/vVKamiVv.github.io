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

  function finishTyping() {
    clearInterval(typeTimer);
    typeTimer = 0;
    vnText.textContent = fullLine;
    vnBox.classList.add("done");
  }

  /* `opts.announce === false` keeps a line out of the screen-reader live region.
     Hover and focus previews use it: otherwise every item passed over is read out. */
  function speak(speaker, line, opts = {}) {
    clearInterval(typeTimer);
    typeTimer = 0;
    fullLine = line;
    if (vnSpeaker.textContent !== speaker) stage.replay(vnSpeaker, "flip", 320);
    vnSpeaker.textContent = speaker;
    if (opts.announce !== false) vnLive.textContent = `${speaker}: ${line}`;
    const perTick = { normal: 1, fast: 3 }[state.speed];
    if (!motionOn() || !perTick || vnHud.hidden) {
      finishTyping();
      return;
    }
    vnBox.classList.remove("done");
    let shown = 0;
    vnText.textContent = "";
    typeTimer = setInterval(() => {
      shown = Math.min(line.length, shown + perTick);
      vnText.textContent = line.slice(0, shown);
      if (shown >= line.length) finishTyping();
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
    stopAuto();
    if (introStep < INTRO.length - 1) {
      introStep += 1;
      speak("TruEKami // Narrator", INTRO[introStep]);
    } else {
      speakProject(byId(state.selectedId));
    }
  });

  function setHudHidden(hidden) {
    vnHud.hidden = hidden;
    vnReopen.hidden = !hidden;
    document.body.classList.toggle("hud-hidden", hidden);
    $("btn-hide").setAttribute("aria-expanded", String(!hidden));
    vnReopen.setAttribute("aria-expanded", String(!hidden));
    store.set("vvkami-hud", hidden ? "hidden" : "shown");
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

  function setTheme(next, announce = true) {
    store.set("vvkami-theme", next);
    const wear = () => {
      root.setAttribute("data-skin", next);
      syncControls();
      sky.refresh();
      drawEdges();
    };
    // the page of the new theme is cut in over the old one
    if (next === theme()) wear();
    else stage.reskin(wear);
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
      stage.chapter(chapterCard);
      clearTimeout(chapterTimer);
      clearTimeout(chapterOut);
      setTimeout(land, 90);
      chapterOut = setTimeout(() => {
        chapterCard.classList.add("leaving"); // a wipe out, and the records are dealt under it
        stage.replay($("databank-view"), "deal", 1100);
      }, 860);
      chapterTimer = setTimeout(() => chapterCard.classList.remove("active", "leaving"), 1220);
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
    if (other) stage.lights(svg, id, nodeEls);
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
    const palette = () =>
      theme() === "paper" ? { a: "#111114", b: "#c81d25" } : { a: "#e5c07b", b: "#d92b6b" };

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
      if (motionOn() && !document.hidden) {
        nextMeteor = performance.now() + rand(1500, 4000);
        raf = requestAnimationFrame(frame);
      } else {
        meteors = [];
        draw(0, 0); // a still sky
      }
    }

    function shower() {
      if (!motionOn()) return;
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
  /* 黒 turns 赤 on the hero's own card for as long as the stars fall. */
  function heroAka(on) {
    heroIndex.classList.toggle("aka", on);
    heroKanji.textContent = on ? "赤" : "黒";
  }
  let count = 0;
  let countTimer = 0;

  function setCount(n) {
    count = n;
    quote.querySelectorAll(".count").forEach((el) => el.classList.toggle("lit", Number(el.dataset.n) <= n));
  }

  let showers = 0;
  function makeStarsFall() {
    showers += 1;
    // with the terminal open the stars come down inside it, and nobody is sent back to the page
    if (!sosTerm.hidden) return starsInside();
    quote.classList.add("fallen");
    const line = PROFILE.bio || "I'll make those stars... Fall~";
    if (!motionOn()) {
      setTimeout(() => quote.classList.remove("fallen"), 4200);
      speak("TruEKami // Magia Baiser", line + " (Motion is reduced, so the sky stays still.)");
      return;
    }
    flashKanji.textContent = "黒";
    flashEl.classList.remove("red");
    flashEl.classList.add("active");
    setTimeout(() => {
      flashKanji.textContent = "赤";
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

  emblem.addEventListener("click", () => {
    clearTimeout(countTimer);
    setCount(count + 1);
    stage.count(quote.querySelector(`.count[data-n="${Math.min(4, count)}"]`), count);
    if (count >= 4) {
      setTimeout(() => setCount(0), 600);
      makeStarsFall();
      return;
    }
    speak("TruEKami // …", COUNT_WORDS[count - 1]);
    countTimer = setTimeout(() => setCount(0), 3200);
  });

  /* ==========================================================================
     SOS terminal
     ========================================================================== */
  const sosTerm = $("sos-terminal");
  const sosLog = $("sos-log");
  const sosInput = $("sos-input");
  const sosToggle = $("sos-toggle");
  const sosPrompt = $("sos-prompt");
  const cmdHistory = [];
  let historyAt = 0;
  let booted = false;
  const pageOpened = Date.now();

  function print(text, cls) {
    const row = document.createElement("div");
    if (cls) row.className = cls;
    row.textContent = text;
    sosLog.appendChild(row);
    sosLog.scrollTop = sosLog.scrollHeight;
    if (printed) printed.push(row);
    return row;
  }

  /* ---------- Terminal animations ----------
     Decoration over lines that are already printed in full: a layer of motes flown over
     the terminal, and a few ways to play a line in. None of it runs with motion reduced
     or with the terminal shut, and what is left then is the finished text. */
  let fxLayer = null;
  let printed = null; // the rows the running secret has printed, handed to its animation
  let playing = 0;
  const fxOn = () => motionOn() && !sosTerm.hidden;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const later = (ms, fn) => setTimeout(fn, ms);
  const kf = (x, y, o = 1, more = "") => ({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${more}`, opacity: o });
  /* Where an element sits inside the terminal. The prompt, unless told otherwise. */
  function spot(el = sosPrompt) {
    const box = sosTerm.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, left: r.left - box.left, top: r.top - box.top, w: box.width, h: box.height };
  }
  /* One mote: a glyph or a shape, flown along keyframes and removed when it lands.
     Motes are invisible unless a keyframe says otherwise, so a delay shows nothing. */
  function mote(cls, text, keyframes, opts) {
    if (!fxLayer) {
      fxLayer = document.createElement("div");
      fxLayer.className = "sos-fx";
      fxLayer.setAttribute("aria-hidden", "true");
      sosTerm.appendChild(fxLayer);
    }
    const el = document.createElement("span");
    el.className = `fx-mote ${cls}`;
    if (text) el.textContent = text;
    // a hammered Enter key must not pile motes up without end: past the cap, new ones are not drawn
    if (fxLayer.childElementCount > 700) return el;
    fxLayer.appendChild(el);
    el.animate(keyframes, opts).onfinish = () => el.remove();
    return el;
  }
  const oneOf = (v) => (Array.isArray(v) ? v[Math.floor(Math.random() * v.length)] : v);
  /* The effects were first drawn for a strip 330px tall. `big()` says how much more room
     the screen gives, so counts, reach and travel time keep up with it. */
  const big = () => Math.max(1, Math.min(2.6, sosTerm.clientHeight / 330));
  /* The whole screen lit in one colour for a moment: a flash, a dusk, a glow from one side. */
  function wash(cls, { peak = 0.35, duration = 1200, delay = 0, hold = 0.3, at = null } = {}) {
    const el = mote(`fx-wash ${cls}`, "", [{ opacity: 0 }, { opacity: peak, offset: 0.15 }, { opacity: peak, offset: 0.15 + hold }, { opacity: 0 }], { duration, delay, easing: "ease-out" });
    if (at) {
      el.style.setProperty("--at-x", `${at[0]}%`);
      el.style.setProperty("--at-y", `${at[1]}%`);
    }
  }
  /* The page's star fall, played inside the terminal: the two-frame flash, the real sky
     showering behind the glass, and stars of its own coming down through the log. */
  function starsInside() {
    const line = PROFILE.bio || "I'll make those stars... Fall~";
    const say = () => {
      print(`TruEKami> ${line}`, "gold");
      if (!motionOn()) print("(Reduced motion is on, so the stars hold their breath.)", "dim");
    };
    if (!fxOn()) return say();
    shaftFlash("黒", "赤");
    later(360, () => {
      if (sosTerm.hidden) return;
      sky.shower();
      const s = spot();
      const k = big();
      const n = Math.round(22 * Math.min(2.2, k));
      wash("fx-red", { peak: 0.2, duration: 2600, hold: 0.45, at: [50, 0] });
      for (let i = 0; i < n; i++) {
        // near-vertical, leaning the way the sky's own shower leans
        const lean = rnd(0.12, 0.3) * s.h;
        const x = rnd(-lean, s.w);
        const tilt = (Math.atan2(s.h + 60, lean) * 180) / Math.PI;
        const duration = rnd(620, 1250) * Math.sqrt(k);
        const delay = rnd(0, 1700);
        const cls = Math.random() < 0.3 ? "fx-white" : "fx-gold";
        mote(`fx-streak ${cls}`, "", [kf(x - 90, -70, 0, `rotate(${tilt}deg)`), kf(x - 60, -40, 0.9, `rotate(${tilt}deg)`), kf(x + lean - 90, s.h - 10, 0, `rotate(${tilt}deg)`)], { duration, delay, easing: "ease-in" });
        mote(`${cls} fx-big`, "✦", [kf(x, -30, 1, "rotate(0deg) scale(0.8)"), kf(x + lean, s.h + 30, 1, `rotate(${rnd(180, 420)}deg) scale(1.3)`)], { duration, delay, easing: "ease-in" });
      }
      // the four that were counted land last, side by side
      [0, 1, 2, 3].forEach((i) => {
        const x = s.w / 2 + (i - 1.5) * Math.min(90, s.w / 6);
        mote("fx-gold fx-big", "✦", [kf(x - 60, -40, 1, "rotate(0deg) scale(1.4)"), kf(x, s.h + 30, 1, "rotate(300deg) scale(2.4)")], { duration: 900, delay: 1900 + i * 140, easing: "ease-in" });
      });
      later(2850, () => {
        if (sosTerm.hidden) return;
        shake(6);
        wash("fx-gold", { peak: 0.28, duration: 1100, at: [50, 100] });
        burst("fx-white", ["✦", "✧", "·"], 18, s.w / 2, s.h - 30, { reach: 300, duration: 1100 });
      });
      say();
    });
  }
  /* Depth: a quarter of a crowd is far off (small, soft, slow), a few pass close by. */
  const depth = () => {
    const d = Math.random();
    return d < 0.26 ? [" fx-far", 1.35, 0.7] : d > 0.88 ? [" fx-near", 0.8, 1] : ["", 1, 1];
  };
  /* Things that fall through the terminal: confetti, rain, coins, embers. `trail` leaves
     that many fading copies behind each one. */
  function fall(cls, glyphs, n, { fast = 900, slow = 1900, wait = 500, spin = 0, lean = 0, trail = 0 } = {}) {
    const s = spot();
    const k = big();
    const slower = Math.sqrt(k);
    n = Math.round(n * Math.min(2, k));
    for (let i = 0; i < n; i++) {
      const x = rnd(0, s.w);
      const [far, slow2, dim] = depth();
      const frames = [kf(x, -14, dim, "rotate(0deg)"), kf(x + (lean + rnd(-30, 30)) * k, s.h + 14, dim, `rotate(${spin ? rnd(-spin, spin) : 0}deg)`)];
      const opts = { duration: rnd(fast, slow) * slower * slow2, delay: rnd(0, wait), easing: "ease-in" };
      const c = oneOf(cls);
      const g = oneOf(glyphs);
      mote(c + far, g, frames, opts);
      for (let t = 1; t <= trail; t++) mote(c + far, g, frames.map((f) => ({ ...f, opacity: f.opacity * (0.42 / t) })), { ...opts, delay: opts.delay + t * 38 });
    }
  }
  /* Things that rise: bubbles, notes, steam, sparks. From a point, or from the floor. */
  function rise(cls, glyphs, n, { from = null, spread = 0, lift = 0, fast = 1400, slow = 2600, wait = 600 } = {}) {
    const s = spot();
    const k = from ? 1 : big(); // from the floor it has the whole screen to cross
    const slower = Math.sqrt(k);
    n = Math.round(n * Math.min(2, k));
    for (let i = 0; i < n; i++) {
      const x = from ? from.x + rnd(-spread, spread) : rnd(0, s.w);
      const y = from ? from.y : s.h + 10;
      const top = y - (lift || s.h + 30);
      const sway = rnd(8, 22) * (Math.random() < 0.5 ? -1 : 1);
      const [far, slow2, dim] = from ? ["", 1, 1] : depth();
      mote(oneOf(cls) + far, oneOf(glyphs), [kf(x, y, 0), kf(x + sway, y - (y - top) * 0.3, dim), kf(x - sway, y - (y - top) * 0.7, 0.9 * dim), kf(x, top, 0)], {
        duration: rnd(fast, slow) * slower * slow2,
        delay: rnd(0, wait),
        easing: "ease-out",
      });
    }
  }
  /* Something that crosses the terminal: a train, a bird, a crab. Two frames make it flap. */
  function fly(cls, frames, { y, duration = 2200, back = false, wave = 0, climb = 0, delay = 0, pad = 260 } = {}) {
    const s = spot();
    const path = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      return kf(back ? s.w + 20 - t * (s.w + pad + 20) : -pad + t * (s.w + pad + 20), y + Math.sin(t * Math.PI * 4) * wave - climb * t, 1);
    });
    const el = mote(cls, frames[0], path, { duration, delay, easing: "linear" });
    if (frames.length < 2) return;
    let i = 0;
    const timer = setInterval(() => {
      if (!el.isConnected) return clearInterval(timer);
      i += 1;
      el.textContent = frames[i % frames.length];
    }, 150);
  }
  /* Things thrown outward from a point. They fly out fast, then gravity has them. */
  function burst(cls, glyphs, n, x, y, { reach = 120, duration = 800, gravity = 0.3 } = {}) {
    const k = Math.min(1.8, big());
    reach *= k;
    duration *= Math.sqrt(k);
    n = Math.round(n * Math.min(1.5, k));
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const d = rnd(reach * 0.4, reach);
      const dx = Math.cos(a) * d;
      const dy = Math.sin(a) * d * 0.6;
      const turn = rnd(-300, 300);
      mote(oneOf(cls), oneOf(glyphs), [
        { ...kf(x, y, 1, "rotate(0deg) scale(1.25)"), easing: "cubic-bezier(0.1, 0.7, 0.3, 1)" },
        { ...kf(x + dx * 0.82, y + dy * 0.82, 0.95, `rotate(${turn * 0.7}deg) scale(1)`), offset: 0.55, easing: "ease-in" },
        kf(x + dx, y + dy + reach * gravity, 0, `rotate(${turn}deg) scale(0.7)`),
      ], { duration: rnd(duration * 0.6, duration) });
    }
  }
  /* A ring that opens out from a point (or closes in on it), `size` pixels across. */
  function ring(cls, x, y, { size = 160, duration = 900, delay = 0, inward = false } = {}) {
    size *= Math.min(1.8, big());
    const frames = [kf(x, y, 0.9, "scale(0.03)"), kf(x, y, 0, `scale(${(size / 400).toFixed(3)})`)];
    mote(`fx-ring ${cls}`, "", inward ? frames.reverse() : frames, { duration, delay, easing: inward ? "ease-in" : "ease-out" });
    // a fainter echo follows the first ring out
    if (!inward && size >= 120) mote(`fx-ring ${cls}`, "", [kf(x, y, 0.4, "scale(0.03)"), kf(x, y, 0, `scale(${(size / 520).toFixed(3)})`)], { duration: duration * 1.15, delay: delay + 110, easing: "ease-out" });
  }
  /* A cut across the terminal. */
  function slash(cls, y, angle, delay = 0) {
    const t = `translate(-20px, ${y.toFixed(1)}px) rotate(${angle}deg)`;
    mote(`fx-bar fx-slash ${cls}`, "", [
      { transform: `${t} scaleX(0)`, opacity: 1 },
      { transform: `${t} scaleX(1.1)`, opacity: 1, offset: 0.2 },
      { transform: `${t} scaleX(1.1)`, opacity: 1, offset: 0.6 },
      { transform: `${t} scaleX(1.1)`, opacity: 0 },
    ], { duration: 800, delay, easing: "ease-out" });
  }
  /* The terminal itself: a jolt, a colour held for a moment, a stutter. */
  const shake = (strength = 5) => {
    // a jolt that dies away: sideways, a little up and down, a little twist
    const frames = Array.from({ length: 10 }, (_, i) => {
      const left = (1 - i / 9) ** 1.5 * strength * (i % 2 ? 1 : -1);
      return { transform: i === 9 ? "none" : `translate(${left.toFixed(1)}px, ${(-left * 0.4).toFixed(1)}px) rotate(${(left * 0.04).toFixed(2)}deg)` };
    });
    [sosLog, sosLog.nextElementSibling].forEach((el) => el.animate(frames, { duration: 300 + strength * 26, easing: "linear" }));
    if (strength >= 7) chroma(160 + strength * 12);
  };
  const tint = (filter, duration = 900) =>
    [...sosTerm.children].forEach((el) => {
      if (el !== fxLayer) el.animate([{ filter: "none" }, { filter, offset: 0.2 }, { filter, offset: 0.7 }, { filter: "none" }], { duration });
    });
  const glitch = (duration = 600) => {
    chroma(duration);
    mote("fx-static", "", [{ opacity: 0 }, { opacity: 0.5, offset: 0.2 }, { opacity: 0.15, offset: 0.5 }, { opacity: 0.45, offset: 0.7 }, { opacity: 0 }], { duration, easing: "steps(6, jump-none)" });
    sosLog.animate([
      { transform: "none", filter: "none" },
      { transform: "translateX(-6px) skewX(8deg)", filter: "hue-rotate(90deg)" },
      { transform: "translateX(5px) skewX(-6deg)", filter: "none" },
      { transform: "translateX(-2px) skewX(3deg)", filter: "hue-rotate(-60deg)" },
      { transform: "none", filter: "none" },
    ], { duration, easing: "steps(8, jump-none)" });
  };
  /* One line: stamped down, hopping, or coming in after the ones before it. */
  const stamp = (row, from = 1.9, delay = 0) => {
    row.style.transformOrigin = "0 60%";
    row.animate([{ transform: `scale(${from})`, opacity: 0 }, { transform: "scale(0.96)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], {
      duration: 260,
      delay,
      fill: "backwards",
      easing: "ease-in",
    });
  };
  const hop = (row, height = 5) => row.animate([0, -1, 0, -0.5, 0].map((k) => ({ transform: `translateY(${k * height}px)` })), { duration: 520, easing: "ease-out" });
  const stagger = (rows, start = 0, step = 120) =>
    rows.forEach((row, i) =>
      row.animate([{ opacity: 0, transform: "translateX(-8px)" }, { opacity: 1, transform: "none" }], { duration: 200, delay: start + i * step, fill: "backwards", easing: "ease-out" })
    );
  /* A line that only exists for the animation: a dial, a reel, a glass on the bar. */
  function deco(text, cls, after) {
    const row = document.createElement("div");
    row.className = cls;
    row.setAttribute("aria-hidden", "true");
    row.textContent = text;
    after.after(row);
    sosLog.scrollTop = sosLog.scrollHeight;
    return row;
  }
  /* Play frames in a line, ending on the last one. The log is marked busy meanwhile, so
     a screen reader waits for the finished line instead of reading every frame. */
  function play(row, frames, ms, done) {
    playing += 1;
    sosLog.setAttribute("aria-busy", "true");
    let i = 0;
    row.textContent = frames[0];
    const timer = setInterval(() => {
      i += 1;
      if (i < frames.length) row.textContent = frames[i];
      sosLog.scrollTop = sosLog.scrollHeight;
      if (i < frames.length - 1) return;
      clearInterval(timer);
      playing -= 1;
      if (!playing) sosLog.removeAttribute("aria-busy");
      if (done) done();
    }, ms);
  }
  /* A line typed out. A speaker's name stays put while the words arrive. */
  function typeOut(row, total = 0) {
    const text = row.textContent;
    const head = (text.match(/^[^a-z]{1,16}> /) || [""])[0];
    const chars = [...text.slice(head.length)];
    const step = Math.max(1, Math.ceil(chars.length / 40));
    const frames = [];
    for (let i = 0; i < chars.length; i += step) frames.push(`${head}${chars.slice(0, i).join("")}▌`);
    frames.push(text);
    play(row, frames, total ? total / frames.length : 28);
  }
  /* A line that resolves out of noise. */
  function scramble(row, total = 600) {
    const text = row.textContent;
    const chars = [...text];
    const junk = "!<>-_\\/[]{}=+*^?#";
    const frames = Array.from({ length: 10 }, (_, k) =>
      chars.map((c, i) => (c === " " || c === "\n" || i < (chars.length * k) / 10 ? c : junk[Math.floor(Math.random() * junk.length)])).join("")
    );
    play(row, frames.concat(text), total / 10);
  }
  /* A meter that fills to where it already stands. */
  function grow(row, on, off, total = 700) {
    const text = row.textContent;
    const m = text.match(new RegExp(`[${on}${off}]+`));
    const lit = m ? [...m[0]].filter((c) => c === on).length : 0;
    if (!lit) return;
    const len = [...m[0]].length;
    const frames = Array.from({ length: lit + 1 }, (_, k) => text.slice(0, m.index) + on.repeat(k) + off.repeat(len - k) + text.slice(m.index + m[0].length));
    play(row, frames, Math.min(70, total / lit));
  }
  /* ---------- Second set of effects: light, weight and depth ---------- */
  /* The colours pulled apart for a moment. */
  let chromaTimer = 0;
  function chroma(ms = 260) {
    sosLog.classList.add("fx-chroma");
    clearTimeout(chromaTimer);
    chromaTimer = setTimeout(() => sosLog.classList.remove("fx-chroma"), ms);
  }
  /* The tube losing and finding its picture. */
  const flicker = (duration = 500) =>
    [...sosTerm.children].forEach((el) => {
      if (el !== fxLayer) el.animate([1, 0.5, 0.92, 0.35, 0.85, 0.6, 1].map((o) => ({ opacity: o })), { duration, easing: "steps(7, jump-none)" });
    });
  /* A kanji the size of the screen: a watermark behind the text, or (`solid`) a full hit. */
  function kanji(ch, cls = "fx-white", { peak = 0.16, duration = 1100, delay = 0, from = 1.3, solid = false, at = null } = {}) {
    const s = spot();
    const x = at ? at[0] : s.w / 2;
    const y = at ? at[1] : s.h / 2;
    const top = solid ? Math.max(peak, 0.85) : peak;
    mote(`fx-kanji ${cls}`, ch, [
      { ...kf(x, y, 0, `scale(${from})`), easing: "cubic-bezier(0.2, 0.9, 0.2, 1)" },
      { ...kf(x, y, top, "scale(1)"), offset: 0.16 },
      { ...kf(x, y, top, "scale(0.985)"), offset: 0.7 },
      kf(x, y, 0, "scale(0.97)"),
    ], { duration, delay });
  }
  /* A wave through the lines, spreading out from a height on the screen. */
  function ripple(y, strength = 7) {
    const box = sosTerm.getBoundingClientRect();
    [...sosLog.children].slice(-70).forEach((row) => {
      const r = row.getBoundingClientRect();
      if (r.bottom < box.top || r.top > box.bottom) return;
      const away = Math.abs(r.top + r.height / 2 - box.top - y);
      const k = strength * Math.max(0.25, 1 - away / (box.height * 0.8));
      row.animate([0, 1, -0.6, 0.25, 0].map((v) => ({ transform: `translateX(${(v * k).toFixed(1)}px)` })), { duration: 520, delay: away * 0.9, easing: "ease-out" });
    });
  }
  /* A cut that parts the lines above and below it. */
  function cut(cls, y, angle = 0, delay = 0) {
    slash(cls, y, angle, delay);
    const box = sosTerm.getBoundingClientRect();
    later(delay + 140, () =>
      [...sosLog.children].slice(-70).forEach((row) => {
        const r = row.getBoundingClientRect();
        const up = r.top + r.height / 2 - box.top < y;
        row.animate([{ transform: "none" }, { transform: `translate(${up ? -7 : 7}px, ${up ? -4 : 4}px)`, offset: 0.18 }, { transform: `translate(${up ? -7 : 7}px, ${up ? -4 : 4}px)`, offset: 0.6 }, { transform: "none" }], { duration: 900, easing: "ease-out" });
      })
    );
  }
  /* A band of light crossing the glass, left to right or (`down`) top to bottom. */
  function sweep(cls, { duration = 700, delay = 0, down = false, peak = 0.22, back = false } = {}) {
    const s = spot();
    const a = down ? [0, -s.h * 0.3] : [-s.w * 0.4, 0];
    const b = down ? [0, s.h * 1.05] : [s.w * 1.05, 0];
    const [p, q] = back ? [b, a] : [a, b];
    mote(`fx-sweep ${down ? "fx-down " : ""}${cls}`, "", [kf(p[0], p[1], peak), kf(q[0], q[1], peak)], { duration, delay, easing: "ease-in-out" });
  }
  /* Everything dark but one circle. */
  function spotlight(x, y, { r = 130, duration = 1800, delay = 0, peak = 1 } = {}) {
    const s = spot();
    const el = mote("fx-spot", "", [{ opacity: 0 }, { opacity: peak, offset: 0.14 }, { opacity: peak, offset: 0.8 }, { opacity: 0 }], { duration, delay, easing: "ease-out" });
    el.style.setProperty("--at-x", `${((x / s.w) * 100).toFixed(1)}%`);
    el.style.setProperty("--at-y", `${((y / s.h) * 100).toFixed(1)}%`);
    el.style.setProperty("--r", `${Math.round(r * Math.min(1.6, big()))}px`);
  }
  /* A beam from one point to another: it shoots out, holds, and thins away. */
  function beam(cls, x1, y1, x2, y2, { duration = 520, delay = 0, width = 3 } = {}) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const t = `translate(${x1.toFixed(1)}px, ${y1.toFixed(1)}px) rotate(${((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI).toFixed(2)}deg)`;
    const el = mote(`fx-beam ${cls}`, "", [
      { transform: `${t} scale(0, 1)`, opacity: 1 },
      { transform: `${t} scale(1, 1)`, opacity: 1, offset: 0.22 },
      { transform: `${t} scale(1, 1.6)`, opacity: 1, offset: 0.6 },
      { transform: `${t} scale(1, 0.1)`, opacity: 0 },
    ], { duration, delay, easing: "ease-out" });
    el.style.width = `${len.toFixed(1)}px`;
    el.style.height = `${width}px`;
    el.style.marginTop = `${-width / 2}px`;
  }
  /* Lightning from the top of the glass down to a point. Drawn once, flashed twice. */
  function bolt(cls, x, y, { delay = 0, from = null } = {}) {
    const s = spot();
    const x0 = from ? from[0] : x + rnd(-s.w * 0.12, s.w * 0.12);
    const y0 = from ? from[1] : -10;
    const steps = 9;
    const pts = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const off = i === 0 || i === steps ? 0 : rnd(-1, 1) * Math.min(46, s.w * 0.04);
      return `${(x0 + (x - x0) * t + off).toFixed(1)},${(y0 + (y - y0) * t).toFixed(1)}`;
    }).join(" ");
    const el = mote(`fx-bolt ${cls}`, "", [{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0.2, offset: 0.3 }, { opacity: 1, offset: 0.42 }, { opacity: 0 }], { duration: 420, delay, easing: "linear" });
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "fx-bolt");
    svg.setAttribute("viewBox", `0 0 ${Math.round(s.w)} ${Math.round(s.h)}`);
    svg.setAttribute("preserveAspectRatio", "none");
    [0, 1].forEach(() => {
      const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
      line.setAttribute("points", pts);
      svg.appendChild(line);
    });
    el.className = `fx-mote ${cls}`;
    el.style.width = "100%";
    el.style.height = "100%";
    el.appendChild(svg);
    later(delay + 30, () => wash(cls, { peak: 0.18, duration: 380, at: [(x / s.w) * 100, (y / s.h) * 100] }));
  }
  /* One thing thrown from one point to another along an arc. */
  function arcTo(cls, glyph, from, to, { duration = 650, delay = 0, lift = 70, spin = 360 } = {}) {
    const frames = [0, 0.25, 0.5, 0.75, 1].map((t) => kf(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * lift, t === 1 ? 0.9 : 1, `rotate(${(spin * t).toFixed(0)}deg) scale(${(1 + Math.sin(t * Math.PI) * 0.5).toFixed(2)})`));
    return mote(cls, glyph, frames, { duration, delay, easing: "cubic-bezier(0.4, 0, 0.6, 1)" });
  }
  /* A small thing swelling for a beat: the tally, the prompt. */
  const pulse = (el, to = 1.35, duration = 420) => el.animate([{ transform: "scale(1)" }, { transform: `scale(${to})`, filter: "brightness(1.8)", offset: 0.3 }, { transform: "scale(1)" }], { duration, easing: "ease-out" });
  /* Paper confetti: it flutters on the way down. */
  function confetti(n = 40, colours = ["fx-gold", "fx-white", "fx-pink"], { from = null, wait = 500 } = {}) {
    const s = spot();
    const k = big();
    n = Math.round(n * Math.min(1.8, k));
    for (let i = 0; i < n; i++) {
      const x = from ? from.x + rnd(-s.w * 0.25, s.w * 0.25) : rnd(0, s.w);
      const y = from ? from.y : -14;
      const sway = rnd(20, 60) * (Math.random() < 0.5 ? -1 : 1);
      const [far, slow2, dim] = depth();
      const flips = Math.round(rnd(3, 7)) * 180;
      mote(oneOf(colours) + far, oneOf(["▮", "▰", "◆", "✦", "▪"]), [0, 0.33, 0.66, 1].map((t) => kf(x + Math.sin(t * Math.PI * 2) * sway, y + (s.h + 30 - y) * t, t === 1 ? 0 : dim, `rotateX(${(flips * t).toFixed(0)}deg) rotate(${(sway * t * 3).toFixed(0)}deg)`)), {
        duration: rnd(1700, 3200) * Math.sqrt(k) * slow2,
        delay: rnd(0, wait),
        easing: "linear",
      });
    }
  }
  /* A number in a line counting up to where it stands. */
  function countUp(row, total = 700) {
    const text = row.textContent;
    const m = text.match(/\d[\d,]*/);
    if (!m) return;
    const n = Number(m[0].replace(/,/g, ""));
    const commas = m[0].includes(",");
    if (!n) return;
    const steps = Math.min(16, n);
    play(row, Array.from({ length: steps }, (_, k) => {
      const v = Math.round((n * (k + 1)) / steps);
      return text.replace(m[0], commas ? v.toLocaleString("en-US") : String(v));
    }), total / steps);
  }
  /* A line that was not understood: it flinches, and the prompt flushes. */
  function nope(row) {
    row.animate([0, -5, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 260 });
    sosPrompt.animate([{ color: "#ffb86b" }, { color: "#ffb86b", offset: 0.6 }, {}], { duration: 520 });
  }
  /* A found secret: its line catches the light, and a star leaves it for the tally.
     It waits until whatever is playing the line in has let it show. */
  function reveal(row, set) {
    if (!fxOn()) return;
    let tries = 0;
    const go = () => {
      if (!row.isConnected || sosTerm.hidden) return;
      if (Number(getComputedStyle(row).opacity) < 0.9 && (tries += 1) < 300) return requestAnimationFrame(go);
      row.classList.add("found-shine");
      later(950, () => row.classList.remove("found-shine"));
      const from = spot(row);
      const tally = eggTally.offsetParent ? eggTally : $("sos-close");
      const to = spot(tally);
      const x0 = from.left + 8;
      burst("fx-gold", ["✦", "·", "✧"], set ? 18 : 6, x0, from.y, { reach: set ? 170 : 55, duration: set ? 1000 : 650 });
      arcTo("fx-gold fx-big", "✦", { x: x0, y: from.y }, { x: to.x, y: to.y }, { duration: 620, delay: set ? 160 : 0, lift: 60 });
      later(set ? 760 : 600, () => {
        if (sosTerm.hidden) return;
        pulse(tally);
        ring("fx-gold", to.x, to.y, { size: 60, duration: 560 });
      });
      if (!set) return;
      kanji("完", "fx-gold", { peak: 0.15, duration: 1500 });
      wash("fx-gold", { peak: 0.2, duration: 1500, at: [50, 100] });
      sweep("fx-gold", { peak: 0.14, duration: 800 });
      confetti(34, ["fx-gold", "fx-white"], { wait: 700 });
      ring("fx-gold", x0, from.y, { size: 320, duration: 1000 });
    };
    requestAnimationFrame(go);
  }

  /* A phone's keyboard covers the bottom of the screen: keep the terminal inside what is left. */
  let hashBehind = ""; // the address the page had before the terminal took it
  function fitSos() {
    const vv = window.visualViewport;
    sosTerm.style.height = vv && !sosTerm.hidden && vv.height < window.innerHeight - 1 ? `${vv.height}px` : "";
    sosLog.scrollTop = sosLog.scrollHeight;
  }
  if (window.visualViewport) window.visualViewport.addEventListener("resize", fitSos);

  function toggleSos(force) {
    const open = typeof force === "boolean" ? force : sosTerm.hidden;
    const was = !sosTerm.hidden;
    sosTerm.hidden = !open;
    if (!open && was && motionOn()) {
      // the tube shuts into a line and a dot, over the page coming back
      const off = document.createElement("div");
      off.className = "sos-off";
      off.setAttribute("aria-hidden", "true");
      document.body.appendChild(off);
      setTimeout(() => off.remove(), 320);
    }
    root.classList.toggle("sos-open", open);
    if (open) stage.hush(); // the terminal has effects of its own
    sosToggle.setAttribute("aria-expanded", String(open));
    if (open !== was) {
      // the terminal has an address of its own: #terminal opens the page straight into it
      try {
        if (open && location.hash !== "#terminal") hashBehind = location.hash;
        history.replaceState(null, "", open ? "#terminal" : location.pathname + location.search + hashBehind);
      } catch (e) { /* a sandboxed frame may refuse; the terminal works without it */ }
      fitSos();
    }
    if (open) {
      sosLog.scrollTop = sosLog.scrollHeight;
      if (!booted) {
        booted = true;
        const first = sosLog.firstChild; // a secret found on the page may already be logged
        const lines = [];
        const boot = (text, cls) => {
          lines.push(print(text, cls));
          if (first) sosLog.insertBefore(sosLog.lastChild, first);
        };
        boot("YUKI.N> みえてる？");
        boot("(Can you see this? Type `help` for commands.)", "dim");
        const season = seasonalLine();
        if (season) boot(season, "dim");
        if (fxOn()) {
          // the first line arrives the way her messages do
          typeOut(lines[0], 500);
          stagger(lines.slice(1), 600, 200);
        }
      }
      sosInput.focus();
    } else if (document.activeElement === sosInput) {
      sosToggle.focus();
    }
  }

  const findProject = (arg) => {
    const q = arg.trim().toLowerCase();
    if (!q) return null;
    return (
      projects.find((p) => p.id === q || p.name.toLowerCase() === q) ||
      projects.find((p) => p.name.toLowerCase().includes(q) || p.id.includes(q))
    );
  };


  /* ---------- Secrets: commands that help does not list ----------
     Each one is found once per browser; `secrets` shows the tally and a hint
     for the rest. Tab never completes them. */
  const EGGS = [
    ["count", "Count it out, one number per line."],
    ["yuki", "She asked you a question. Answer it."],
    ["sudo", "Ask for more power than you have."],
    ["moon", "Look up at night."],
    ["arcana", "Draw a card."],
    ["velvet", "There is a blue room."],
    ["red", "Say something in a colour that cannot lie."],
    ["catbox", "Open the box."],
    ["loop", "That summer, again."],
    ["rm", "Try to delete everything."],
    ["neofetch", "Ask the machine what it is."],
    ["psp", "Three letters, 480 by 272."],
    ["konami", "Close the terminal. Up, up, down, down…"],
    // Honkai: Star Rail
    ["warp", "Spend a pass you do not have.", "rail"],
    ["power", "Check how much energy you have stored up.", "rail"],
    ["express", "All aboard.", "rail"],
    ["pompom", "Call the conductor.", "rail"],
    ["path", "Ask which Aeon is watching you.", "rail"],
    ["trashcan", "Search the one thing a Trailblazer cannot walk past.", "rail"],
    ["kuru", "Make the puppet spin.", "rail"],
    ["coffee", "Accept a cup from the navigator.", "rail"],
    ["aha", "Laugh, once.", "rail"],
    ["hack", "Let a certain hacker in.", "rail"],
    ["listen", "Do what Kafka says.", "rail"],
    // Monogatari
    ["kamimashita", "Bite your tongue. In Japanese.", "tale"],
    ["weight", "Ask what this page weighs.", "tale"],
    ["stapler", "Reach for the stationery.", "tale"],
    ["snail", "Get lost.", "tale"],
    ["wish", "Make a wish on a paw.", "tale"],
    ["snake", "Something white is coiled under the shrine.", "tale"],
    ["cat", "Read a file the Unix way.", "tale"],
    ["donut", "Offer your shadow something sweet.", "tale"],
    ["oshino", "Ask the man in the aloha shirt to save you.", "tale"],
    ["kaiki", "Pay the con man.", "tale"],
    ["ougi", "Ask the girl who knows nothing.", "tale"],
    ["yokoku", "Next time, on…", "tale"],
    ["tore", "The word that comes after moe.", "tale"],
    ["vampire", "Say what she is. She used to have a much longer name.", "tale"],
    ["koma", "A black frame, then a red one.", "tale"],
    ["tilt", "Tilt your head.", "tale"],
    ["love", "Ask the lost girl what love costs. Three times.", "tale"],
    ["farewell", "Say goodbye to the lost girl. Three times.", "tale"],
    // Persona 5 Royal
    ["sleep", "Do what the cat keeps telling you to.", "thief"],
    ["callingcard", "Send a calling card.", "thief"],
    ["nav", "Open the app with the red eye: a name, a place, a distortion.", "thief"],
    ["allout", "Hold up!", "thief"],
    ["onemore", "Knock one down and go again.", "thief"],
    ["curry", "Order the Leblanc special.", "thief"],
    ["date", "Take your time. What day is it?", "thief"],
    ["stats", "Check your social stats.", "thief"],
    ["pancakes", "Mention breakfast near the detective.", "thief"],
    ["jose", "Trade flowers with the boy in Mementos.", "thief"],
    ["security", "Check how alert the Palace is.", "thief"],
    ["inmate", "Let the wardens address you.", "thief"],
    ["fuse", "Fuse two records.", "thief"],
    ["reality", "Hear the counsellor's offer. Then answer it.", "thief"],
    ["showtime", "It's…", "thief"],
    ["alibaba", "Message the hacker in the green jacket.", "thief"],
    // Honkai: Star Rail, Penacony
    ["dream", "Fall asleep in the hotel.", "dream"],
    ["slumber", "Let the man with the halo ask his question. Then answer it.", "dream"],
    ["clockie", "Ask the cartoon clock what time it is.", "dream"],
    ["goldenhour", "Visit the hour that never ends.", "dream"],
    ["button", "Take the Fool's button. Then do what she told you not to.", "dream"],
    ["allin", "Bet everything with the gambler.", "dream"],
    ["boothill", "Let the cowboy swear.", "dream"],
    ["acheron", "Meet the ranger who forgets.", "dream"],
    ["firefly", "Follow the firefly.", "dream"],
    ["ratio", "Give the doctor a mediocre answer.", "dream"],
    ["soulglad", "Order a drink from the Hound.", "dream"],
    ["robin", "Ask the singer for a song.", "dream"],
    ["origami", "Fold a bird that tweets.", "dream"],
    // Honkai: Star Rail, Amphoreus
    ["flamechase", "Count the Coreflames you have brought home.", "amph"],
    ["titan", "See which Titan turns to look.", "amph"],
    ["kephale", "Ask the Worldbearer for daylight.", "amph"],
    ["mem", "Call the little pink memosprite.", "amph"],
    ["mydei", "Watch the prince of Kremnos refuse to stay down.", "amph"],
    ["anaxa", "Shorten the scholar's name. He will correct you.", "amph"],
    ["cycle", "Count the recurrences. It is a very large number.", "amph"],
    ["tribbie", "Call one messenger. Three will answer.", "amph"],
    ["thread", "Follow a golden thread.", "amph"],
    ["phainon", "Greet the outlander from a village nobody has heard of.", "amph"],
    ["khaslana", "Call him by the name under his name.", "amph"],
    ["elysiae", "Visit the village at the edge of the world.", "amph"],
    ["cyrene", "Call the girl who is writing all of this down.", "amph"],
    ["ely", "Try to remember the name before her pen name.", "amph"],
    ["written", "Have your visit written down.", "amph"],
    ["ripples", "Send a ripple out.", "amph"],
    ["demiurge", "Name the thirteenth Titan, the one without a name.", "amph"],
    ["codes", "Two designations: one for deliverance, one for love. Type both.", "amph"],
    ["aglaea", "Report to the Goldweaver.", "amph"],
    ["castorice", "Stand one step back from the girl by the river.", "amph"],
    ["cipher", "Check your pockets after the cat has gone.", "amph"],
    ["hyacine", "Get a check-up at the Twilight Courtyard.", "amph"],
    ["cerydra", "Let the Imperator name your rank.", "amph"],
    ["hysilens", "Hear the knight commander play.", "amph"],
    ["heirs", "Call the roll of the Chrysos Heirs.", "amph"],
    ["evernight", "Meet the guest who carries an umbrella indoors.", "amph"],
    ["danheng", "Let the quiet one steady the ground.", "amph"],
    // Honkai: Star Rail, Planarcadia
    ["coin", "Count your Pixcoin.", "arcadia"],
    ["arcade", "Insert a coin.", "arcadia"],
    ["phantasmoon", "Ask when the Games open.", "arcadia"],
    ["instant", "Give Aha an instant.", "arcadia"],
    ["mask", "Put on a Fool's mask. Then ask who you are.", "arcadia"],
    ["mourning", "Watch a Mourning Actor work.", "arcadia"],
    ["duomension", "Find out which side of the city you are on.", "arcadia"],
    ["imagenae", "Let a picture step out of its frame.", "arcadia"],
    ["tavern", "Order at the end of the world.", "arcadia"],
    // Persona 3 Portable
    ["darkhour", "Wait for the hour that is not on the clock.", "sees"],
    ["evoker", "Pull the trigger. Say the word.", "sees"],
    ["tartarus", "Climb the tower. Then climb again.", "sees"],
    ["contract", "Sign the contract.", "sees"],
    ["portable", "Ask what only the portable version asks.", "sees"],
    ["marinkarin", "Let the Empress pick her favourite spell.", "sees"],
    ["koromaru", "Call the dog.", "sees"],
    ["condition", "Check your condition.", "sees"],
    ["junpei", "Ask for the Ace Detective.", "sees"],
    ["fuuka", "Let the navigator cook.", "sees"],
    // Persona 4 Golden
    ["tv", "Watch the TV at midnight.", "inaba"],
    ["glasses", "Put on the glasses.", "inaba"],
    ["junes", "Go where every day is great.", "inaba"],
    ["steak", "Mention steak near the girl in green.", "inaba"],
    ["mysteryfood", "Eat the group's curry.", "inaba"],
    ["teddie", "Call the bear.", "inaba"],
    ["cabbage", "Ask the junior detective what he is buying.", "inaba"],
    ["marie", "Read the poem you were not meant to find.", "inaba"],
    ["weather", "Check the forecast.", "inaba"],
    // Code Geass
    ["geass", "Give an order that cannot be refused.", "geass"],
    ["zero", "Put on the mask.", "geass"],
    ["pizza", "See what the witch ordered on your card.", "geass"],
    ["orange", "Call the margrave by his fruit.", "geass"],
    ["live", "Give the knight his one-word order. Then try to leave.", "geass"],
    ["chess", "Move the king first.", "geass"],
    ["hail", "Hail the empire. Or the emperor.", "geass"],
    ["requiem", "End it the way he planned.", "geass"],
    ["spin", "Solve it with a spinning kick.", "geass"],
    ["arthur", "Find out who took the mask.", "geass"],
    ["crane", "Fold a paper crane.", "geass"],
    ["guren", "Charge the red Knightmare.", "geass"],
    // Mahou Shoujo ni Akogarete
    ["transmagia", "Say the words that turn a fan into a general.", "magia"],
    ["akogare", "Let the fan gush.", "magia"],
    ["whip", "Lend her the whip.", "magia"],
    ["venalita", "Hear the mascot's offer.", "magia"],
    ["tresmagia", "Call the three magical girls.", "magia"],
    ["leopard", "Let the loud one help.", "magia"],
    ["alice", "Play with the quiet one.", "magia"],
    ["locomusica", "Give the idol a stage.", "magia"],
    ["enormita", "Read your file at the evil organisation.", "magia"],
    ["merch", "Count the shelf.", "magia"],
    ["inhibition", "As the general, ask the terminal who you are.", "magia"],
    ["yogumo", "As the general, show your true form.", "magia"],
    ["verita", "List the true forms.", "magia"],
    ["giveup", "Tell the general to surrender.", "magia"],
    ["majiyabe", "Say her name too fast.", "magia"],
    ["lord", "Visit the old leader.", "magia"],
    ["starfall", "Count the old leader's stars, and decide.", "magia"],
    ["gigant", "Let the Sister grow.", "magia"],
    ["leberblume", "Look for the one in the shadows.", "magia"],
    ["voixforte", "Turn the idol up.", "magia"],
    ["deadlybomber", "Let the loud one use everything.", "magia"],
    ["gunpla", "Find out how she said sorry.", "magia"],
    ["roboko", "Switch on the robot.", "magia"],
    ["vatz", "Hear the other mascot.", "magia"],
    ["otaku", "Read the fan's tag.", "magia"],
    ["mahoako", "Call the series by its short name.", "magia"],
    // KonoSuba
    ["explosion", "Let the archwizard cast her one spell.", "kono"],
    ["carry", "Afterwards, get her home.", "kono"],
    ["score", "Afterwards, ask the expert for points.", "kono"],
    ["walk", "Go on the daily walk.", "kono"],
    ["confess", "Hear what she said first.", "kono"],
    ["morethanfriends", "Ask the two of them what they are.", "kono"],
    ["wagana", "Introduce yourself the Crimson Demon way.", "kono"],
    ["kazuma", "Answer as him.", "kono"],
    ["steal", "Use his favourite skill.", "kono"],
    ["aqua", "Listen to the goddess cry.", "kono"],
    ["partytrick", "Ask for a party trick.", "kono"],
    ["darkness", "Let the crusader attack.", "kono"],
    ["toad", "Take the beginner quest.", "kono"],
    ["cabbages", "Answer the emergency quest.", "kono"],
    ["tractor", "Find out how he really died.", "kono"],
    ["blessing", "Say the title.", "kono"],
    ["vanir", "Ask the devil who sees everything.", "kono"],
    ["yunyun", "Be somebody's rival.", "kono"],
    ["verdia", "Hear the castle owner's complaint.", "kono"],
    ["chomusuke", "Pet the cat.", "kono"],
    // Re:Zero
    ["returnbydeath", "Die, and start over.", "rezero"],
    ["tell", "Try to tell someone about it.", "rezero"],
    ["rem", "Say the name nobody remembers.", "rezero"],
    ["fromzero", "Start again, from the right number.", "rezero"],
    ["emilia", "Spell out his three letters.", "rezero"],
    ["puck", "Visit the spirit in office hours.", "rezero"],
    ["door", "Keep opening doors.", "rezero"],
    ["ram", "Greet the other maid.", "rezero"],
    ["sloth", "Let the archbishop judge your diligence.", "rezero"],
    ["whale", "Walk into the fog.", "rezero"],
    ["reinhard", "Call the Sword Saint.", "rezero"],
    ["roswaal", "Greet the margrave.", "rezero"],
    ["appa", "Buy the fruit.", "rezero"],
    ["satella", "Hear the witch.", "rezero"],
    ["echidna", "Accept the tea.", "rezero"],
    ["subaru", "Strike the pose.", "rezero"],
    ["otto", "Ask the merchant what he hears.", "rezero"],
    ["checkpoint", "Find your save point.", "rezero"],
    // Umineko
    ["seagulls", "Say the title, or listen for the gulls.", "gulls"],
    ["epitaph", "Read what is written under the portrait. Keep reading.", "gulls"],
    ["goldenland", "Follow the butterflies.", "gulls"],
    ["ingot", "Take one bar. Only one.", "gulls"],
    ["beatrice", "Call the Golden Witch by name.", "gulls"],
    ["ahaha", "Laugh like her.", "gulls"],
    ["useless", "Deny it, the way he does.", "gulls"],
    ["flip", "Turn the chessboard around.", "gulls"],
    ["closedroom", "Explain a locked room without a witch.", "gulls"],
    ["devilsproof", "Prove that something does not exist.", "gulls"],
    ["withoutlove", "Say what it takes to see.", "gulls"],
    ["knox", "Ask for one of the rules.", "gulls"],
    ["dlanor", "Let the inquisitor pass sentence.", "gulls"],
    ["erika", "Let the detective seal the room.", "gulls"],
    ["bernkastel", "Ask for a miracle.", "gulls"],
    ["lambdadelta", "Ask for a certainty.", "gulls"],
    ["featherine", "Let someone read ahead.", "gulls"],
    ["ange", "Wait with the one who was left behind.", "gulls"],
    ["maria", "Uu-.", "gulls"],
    ["sakutarou", "Believe in a lion.", "gulls"],
    ["stakes", "Meet today's sister.", "gulls"],
    ["chiester", "Call in the rabbits.", "gulls"],
    ["ronove", "Ring for the butler.", "gulls"],
    ["gaap", "Mind the gap.", "gulls"],
    ["mackerel", "Blame the fish.", "gulls"],
    ["furniture", "Say what the servants call themselves.", "gulls"],
    ["kinzo", "Shout her name at the ceiling.", "gulls"],
    ["rokkenjima", "Check on the island.", "gulls"],
    ["candy", "Watch the cup.", "gulls"],
    ["will", "Send illusions back where they belong.", "gulls"],
    // Nekopara
    ["nekopara", "Say the title, the way the opening does.", "neko"],
    ["lasoleil", "See whether the patisserie is open.", "neko"],
    ["cake", "Order something sweet.", "neko"],
    ["chocola", "Call the loud one.", "neko"],
    ["vanilla", "Call the quiet one.", "neko"],
    ["box", "Check the moving boxes.", "neko"],
    ["bell", "Sit the exam, and pass it.", "neko"],
    ["pat", "Give a headpat. Then another.", "neko"],
    ["azuki", "Greet the eldest. Mind the attitude.", "neko"],
    ["coconut", "Let the tall one carry the plates.", "neko"],
    ["catfight", "Leave those two alone in a room.", "neko"],
    ["maple", "Catch someone humming.", "neko"],
    ["cinnamon", "Wait for a daydream to end.", "neko"],
    ["shigure", "Smile for the camera.", "neko"],
    ["cacao", "Find the kitten in the hat.", "neko"],
    ["kashou", "Meet the man who bakes.", "neko"],
    ["nya", "Say it in cat.", "neko"],
    ["catnip", "Open the wrong jar.", "neko"],
    ["laser", "Bring a pointer to a cat cafe.", "neko"],
    ["yarn", "Drop something round.", "neko"],
    ["emote", "Switch on the thing that makes them breathe.", "neko"],
    ["sayori", "Credit the artist.", "neko"],
    // Tomodachi Game
    ["tomodachi", "Let the mascot welcome you.", "tomo"],
    ["debt", "Ask what you owe.", "tomo"],
    ["kokkuri", "Put five fingers on one coin.", "tomo"],
    ["kageguchi", "Hear what was written about you.", "tomo"],
    ["hideandseek", "Find the friend who is hiding.", "tomo"],
    ["yuichi", "Hear what he was taught.", "tomo"],
    ["manabu", "Ask for the rules.", "tomo"],
    ["betray", "Look for the traitor.", "tomo"],
    ["five", "Check on the five of you.", "tomo"],
    ["shibe", "Listen to the honest one.", "tomo"],
    // Toilet-Bound Hanako-kun
    ["hanako", "Knock, the way the rumour says.", "hanako"],
    ["grant", "Make a wish, and pay for it.", "hanako"],
    ["mokke", "Meet the candy thieves.", "hanako"],
    ["mermaid", "Swallow the scale.", "hanako"],
    ["daikon", "Mention the radishes.", "hanako"],
    ["sevenwonders", "List the school's wonders.", "hanako"],
    ["rumor", "Start a rumour.", "hanako"],
    ["kou", "Challenge the exorcist.", "hanako"],
    ["tsukasa", "Meet the other one.", "hanako"],
    ["fouroclock", "Visit the library at the right hour.", "hanako"],
    ["clockkeepers", "Let the past be taken back.", "hanako"],
    ["stairs", "Climb to the fourth step.", "hanako"],
    ["hakujoudai", "Call the two pale lights.", "hanako"],
    // The 100 Girlfriends Who Really, Really, Really, Really, Really Love You
    ["hyakkano", "Say the title, every really included.", "hyakkano"],
    ["zing", "Lock eyes with a soulmate.", "hyakkano"],
    ["rentaro", "Check the boyfriend's record.", "hyakkano"],
    ["godoflove", "Make the god own up.", "hyakkano"],
    ["hakari", "Let the schemer scheme.", "hyakkano"],
    ["karane", "It is not like she likes you.", "hyakkano"],
    ["shizuka", "Let the book speak for her.", "hyakkano"],
    ["nano", "Have your efficiency judged.", "hyakkano"],
    ["kusuri", "Drink what the chemist hands you.", "hyakkano"],
    ["kurumi", "Count the food you have mentioned.", "hyakkano"],
    ["kakure", "Notice the one who hides.", "hyakkano"],
    ["chiyo", "Let the class president tidy up.", "hyakkano"],
    ["naddy", "Meet the most American teacher in Japan.", "hyakkano"],
    // Puella Magi Madoka Magica
    ["kyubey", "Hear the offer out, then decide.", "puella"],
    ["soulgem", "See how bright your gem is.", "puella"],
    ["griefseed", "Clean the gem.", "puella"],
    ["homura", "Do it over.", "puella"],
    ["mami", "Finish it with style.", "puella"],
    ["sayaka", "Ask the one who wished for somebody else.", "puella"],
    ["kyoko", "Take what she offers.", "puella"],
    ["madoka", "Ask the girl in pink about hope.", "puella"],
    ["walpurgis", "Count the days to the storm.", "puella"],
    ["labyrinth", "Step inside a witch's barrier.", "puella"],
    ["entropy", "Measure what you have typed.", "puella"],
    ["lawofcycles", "Let the gem run all the way out.", "puella"],
    ["charlotte", "Visit the witch of sweets.", "puella"],
    ["baiser", "Ask whose name the renderers carry.", "magia"],
  ];
  const GROUPS = [
    [undefined, "Terminal"], ["rail", "Star Rail"], ["dream", "Star Rail: Penacony"], ["amph", "Star Rail: Amphoreus"],
    ["arcadia", "Star Rail: Planarcadia"], ["tale", "Monogatari"], ["sees", "Persona 3 Portable"], ["inaba", "Persona 4 Golden"],
    ["thief", "Persona 5 Royal"], ["geass", "Code Geass"], ["magia", "Mahou Shoujo ni Akogarete"], ["kono", "KonoSuba"],
    ["rezero", "Re:Zero"], ["gulls", "Umineko"], ["neko", "Nekopara"], ["tomo", "Tomodachi Game"],
    ["hanako", "Toilet-Bound Hanako-kun"], ["hyakkano", "The 100 Girlfriends"], ["puella", "Madoka Magica"],
  ];
  const EGG_KEY = "vvkami-eggs";
  const foundEggs = new Set((store.get(EGG_KEY) || "").split(",").filter((id) => EGGS.some((e) => e[0] === id)));
  const eggTally = $("sos-eggs");
  const showTally = () => { eggTally.textContent = `secrets ${foundEggs.size}/${EGGS.length}`; };
  showTally();

  function found(id) {
    if (foundEggs.has(id)) return;
    foundEggs.add(id);
    store.set(EGG_KEY, [...foundEggs].join(","));
    showTally();
    const row = print(`✦ Secret unlocked: ${id} (${foundEggs.size}/${EGGS.length})`, "gold");
    row.dataset.found = "1";
    reveal(row);
    // the last secret of a set pays a bonus, once
    const group = (EGGS.find((e) => e[0] === id) || [])[2];
    const set = EGGS.filter((e) => e[2] === group);
    if (set.every((e) => foundEggs.has(e[0]))) {
      addCoins(5);
      const done = print(`✦ Set cleared: ${(GROUPS.find((g) => g[0] === group) || [0, "Terminal"])[1]} — all ${set.length} found! +5 Pixcoin for the hustle.`, "gold");
      done.dataset.found = "1";
      reveal(done, true);
    }
    if (foundEggs.size === EGGS.length) {
      print("Every last one of them. One, two, three, four—the sky is yours.", "gold");
      // counting and the code already bring the stars down themselves
      if (id !== "count" && id !== "konami") {
        setTimeout(makeStarsFall, 900);
      }
    }
  }

  function seasonalLine() {
    const now = new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    if (m === 1 && d === 3) return "January 3. MahoAko first hit the airwaves on this day in 2024—somewhere, Utena is still gushing.";
    if (m === 1 && d === 31) return "January 31. The Promised Day. Climb to the top.";
    if (m === 3 && d === 5) return "March 5. Keep your promise—meet everyone up on the roof.";
    if (m === 2 && d === 22) return "February 22. Nyan, nyan, nyan! Cat Day—La Soleil is handing out double headpats.";
    if (m === 2 && d === 12) return "February 12. Planarcadia powered its arcade cabinets on this day in 2026.";
    if (m === 2 && d === 3) return "February 3. Time to decide which reality you're waking up in.";
    if (m === 4 && d === 9) return "April 9. A new transfer student just stepped off the train into Yongen-Jaya.";
    if (m === 11 && d === 20) return "November 20. Whatever they offer in that interrogation room, don't sell out your friends.";
    if (m === 4 && d === 26) return "April 26. The Astral Express left the platform for the first time on this day in 2023.";
    if (m === 5 && now.getDay() === 0 && d >= 8 && d <= 14) return "Mother's Day. A twin-tailed girl with an oversized backpack is wandering near the park again.";
    if (m === 4 && d === 30) return "April 30. Walpurgisnacht. Storm warnings over Mitakihara—stay indoors tonight.";
    if ((m === 4 && d >= 29) || (m === 5 && d <= 5)) return "Golden Week. Keep an eye on any stray white cats.";
    if (m === 7 && d === 7) return "July 7. Tanabata—someone's out drawing giant lines across the school field tonight.";
    if (m === 8 && d >= 17) return "Late August again. Feels familiar... try `loop`.";
    if (m === 10 && (d === 4 || d === 5)) return "October 4. A typhoon is closing fast on Rokkenjima. Eighteen souls on the island—give or take one witch.";
    if (m === 12 && d === 5) return "December 5. Somebody's birthday today. Better leave a piping-hot pizza out.";
    if (m === 12 && d >= 18 && d <= 20) return "December 18. If the whole world changed overnight, gather the keys—you've got two days.";
    if (now.getHours() < 5) return "Burning the midnight oil? The stars are wide awake—`moon` knows tonight's phase.";
    return "";
  }

  const MOON_NAMES = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
  function moonNow() {
    const synodic = 29.530588853;
    const newMoon = Date.UTC(2000, 0, 6, 18, 14); // a known new moon
    const age = ((((Date.now() - newMoon) / 86400000) % synodic) + synodic) % synodic;
    return { age, phase: Math.floor((age / synodic) * 8 + 0.5) % 8, lit: (1 - Math.cos((2 * Math.PI * age) / synodic)) / 2 };
  }

  const ARCANA = [
    ["0", "The Fool"], ["I", "The Magician"], ["II", "The High Priestess"], ["III", "The Empress"],
    ["IV", "The Emperor"], ["V", "The Hierophant"], ["VI", "The Lovers"], ["VII", "The Chariot"],
    ["VIII", "Justice"], ["IX", "The Hermit"], ["X", "Wheel of Fortune"], ["XI", "Strength"],
    ["XII", "The Hanged Man"], ["XIII", "Death"], ["XIV", "Temperance"], ["XV", "The Devil"],
    ["XVI", "The Tower"], ["XVII", "The Star"], ["XVIII", "The Moon"], ["XIX", "The Sun"],
    ["XX", "Judgement"], ["XXI", "The World"],
  ];
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  let termCount = 0;
  let velvet = false;
  let lost = false; // `snail`: the next command goes astray, once
  let masked = false; // `mask`: a Fool has no name
  let baiserOn = false; // `transmagia`: the general has the terminal
  let doors = 0; // `door`: tries since the library was last found
  let room = 0; // `closedroom`: 0 when no case is open, else the number of the next blue theory
  let candyAsked = false; // `candy`: the cup has been lifted and the question is open
  let exam = null; // `bell`: the answer to the question that is open
  let hiding = 0; // `hideandseek`: where the friend is, 1 to 3, or 0 when nobody hides
  let knocks = 0; // `knock`: three of them call Hanako
  let rumour = ""; // `rumor <text>`: the visitor's own, listed as an unofficial eighth wonder
  let step = 0; // `stairs`: the fourth is the one the rumour warns about
  const FIVE = ["Yuichi", "Shiho", "Shibe", "Yutori", "Tenji"];
  let qbOffer = false; // `kyubey`: the contract is on the table
  let cipherHas = false; // `cipher`: she is holding one of your Pixcoin
  const HEIRS = [
    ["aglaea", "Aglaea", "Romance"], ["tribbie", "Tribbie", "Passage"], ["phainon", "Phainon", "Worldbearing"], ["mydei", "Mydei", "Strife"],
    ["anaxa", "Anaxagoras", "Reason"], ["hyacine", "Hyacine", "Sky"], ["cipher", "Cipher", "Trickery"], ["castorice", "Castorice", "Death"],
    ["hysilens", "Hysilens", "the Ocean"], ["cerydra", "Cerydra", "Law"], ["evernight", "Evernight", "Time"], ["danheng", "Dan Heng", "Earth"],
  ];
  const PIECES = [[0, "pawn", "♟"], [10, "knight", "♞"], [25, "bishop", "♝"], [50, "rook", "♜"], [100, "queen", "♛"]];
  const SOULMATES = [
    "Hakari Hanazono", "Karane Inda", "Shizuka Yoshimoto", "Nano Eiai", "Kusuri Yakuzen", "Hahari Hanazono", "Kurumi Haraga",
    "Mei Meido", "Iku Sutou", "Mimimi Utsukushisugi", "Meme Kakure", "Chiyo Iin", "Nadeshiko Yamato (just call her Naddy, ya hear!)",
  ];
  const FOOD_WORDS = /\b(cake|pizza|donuts?|curry|steak|pancakes|coffee|cabbages?|apple|appa|candy|mackerel|daikon|cheese|tea|mysteryfood|pocky|taiyaki)\b/gi;
  const POTIONS = [
    ["small", "everything shrinks to pocket size"],
    ["mirror", "left and right swap places"],
    ["negative", "dark and light flip upside down"],
    ["wobbly", "the floor turns to jelly"],
  ];
  let lastPotion = Math.floor(Math.random() * POTIONS.length);
  const gemNow = () => {
    const v = store.get("vvkami-gem");
    return v === null || v === "" ? null : Number(v) || 0;
  };
  const gemBar = (n) => {
    const lit = n > 0 ? Math.max(1, Math.round(n / 10)) : 0;
    return `Soul Gem [${"█".repeat(lit)}${"░".repeat(10 - lit)}] ${n}%`;
  };
  const WONDERS = ["The Three Clock Keepers", "The Misaki Stairs", "The Hell of Mirrors", "Shijima-san of the Art Room", "The 4 O'clock Library", "The Reaper", "Hanako-san of the Toilet"];
  /* the word typed most often this visit: what `grant` takes, what `featherine` foretells */
  const mostTyped = () => {
    const tally = {};
    cmdHistory.slice(0, -1).forEach((c) => {
      const w = c.trim().split(/\s+/)[0].toLowerCase();
      if (w) tally[w] = (tally[w] || 0) + 1;
    });
    return Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0] || "help";
  };
  let purr = 0; // `pat`: how far the purring has got this visit
  const bells = () => Number(store.get("vvkami-bell")) || 0;
  const EXAM = [
    () => {
      const price = 280 + 10 * Math.floor(Math.random() * 51);
      return { q: `A customer buys one cake for ${price} yen and pays with a 1,000 yen note. How much change?`, a: String(1000 - price) };
    },
    () => ({ q: "The crossing light is red, and there is a butterfly on the other side. Do you `go` or `wait`?", a: "wait" }),
    () => ({ q: "A ribbon is dangling off the counter in the middle of your shift. Do you `chase` it or `work`?", a: "work" }),
    () => ({ q: "A stranger says there is fish at their house if you come along. `yes` or `no`?", a: "no" }),
  ];
  const CAKES = ["strawberry shortcake", "mont blanc", "fruit tart", "chocolate gateau", "cream puffs", "roll cake", "baked cheesecake"];
  const ROOM_REDS = [
    [/\b(hid|hiding|hidden|inside|under|behind|closet|wardrobe|bed|still in)\b/i, "Nobody was hiding inside this room when the door was opened!"],
    [/\b(keys?|duplicate|copy|master|spare)\b/i, "The key on the desk is the ONLY key to this room!"],
    [/\b(passages?|secret|tunnel|windows?|trapdoor|vent|wall|floor|ceiling)\b/i, "No hidden doors or secret passages exist in this room!"],
  ];
  let roomUsed = [];
  const TWILIGHTS = [
    "On the first twilight, offer the six chosen by the key as sacrifices. ",
    "On the second twilight, those who remain shall tear apart the two who are close.",
    "On the third twilight, those who remain shall praise my noble name.",
    "On the fourth twilight, gouge the head and kill.",
    "On the fifth twilight, gouge the chest and kill.",
    "On the sixth twilight, gouge the stomach and kill.",
    "On the seventh twilight, gouge the knee and kill.",
    "On the eighth twilight, gouge the leg and kill.",
    "On the ninth twilight, the witch shall revive, and none shall be left alive.",
    "On the tenth twilight, the journey shall end, and you shall reach the capital where the gold dwells.",
  ];
  const KNOX = [
    ["1st", "It is forbidden for the culprit to be someone the story has not introduced EARLY."],
    ["2nd", "It is forbidden to solve the case by supernatural MEANS."],
    ["3rd", "It is forbidden for secret passages to EXIST."],
    ["4th", "It is forbidden to use unknown poisons, or devices that need a long scientific EXPLANATION."],
    ["6th", "It is forbidden for accident or unexplained intuition to hand the detective the ANSWER."],
    ["7th", "It is forbidden for the detective to be the CULPRIT."],
    ["8th", "It is forbidden to solve the case with clues the reader was never SHOWN."],
    ["9th", "It is permitted for an observer to voice their own reading of events, right or WRONG."],
    ["10th", "It is forbidden for anyone to pose as another unless the clues ALLOW it."],
  ];
  const STAKES = [
    ["Lucifer", "Pride", "“Hmph! As if a mere human could uncover the rest!”"],
    ["Leviathan", "Envy", "“Ugh, how do YOU have that many secrets?! Hand them over!”"],
    ["Satan", "Wrath", "“Quit making typos!! You're embarrassing me!”"],
    ["Belphegor", "Sloth", "“Honestly? Close the terminal and go take a nap.”"],
    ["Mammon", "Greed", "“Ooh, shiny Pixcoin—those are basically mine already!”"],
    ["Beelzebub", "Gluttony", "“Hey, if you're not gonna finish that log, can I eat it?”"],
    ["Asmodeus", "Lust", "“Forget secrets—set me up with someone cute already!”"],
  ];
  /* `explosion`: one a day, as the spell allows. `carry` and `score` need today's to be spent. */
  const explodedToday = () => store.get("vvkami-explosion") === new Date().toDateString();
  let dreaming = false; // `dream`: the page is under the dreampool until `wake`
  let asked = false; // `slumber`: the question has to be asked before it is answered
  let hasButton = false; // `button`: handed over, not yet pressed
  const basePrompt = () => (masked ? "FOOL>" : baiserOn ? "BAISER>" : velvet ? "VELVET>" : "YUKI.N>");
  /* Pixcoin: three for showing up, one per secret found, plus or minus the arcade. */
  const coinShift = () => Number(store.get("vvkami-coins")) || 0;
  const coins = () => Math.max(0, 3 + foundEggs.size + coinShift());
  const addCoins = (n) => store.set("vvkami-coins", String(coinShift() + n));
  let mydeiDeaths = 0;
  let memStage = 0; // `mem`: she learns to speak
  const codesSeen = new Set(); // `codes`: both designations
  let geassUsed = false; // it only works once on each person
  let liveOrder = false; // `live`: the next exit is refused, once
  /* Amphoreus: the twelve Titans and what each one holds. */
  const TITANS = [
    ["Janus", "Passage"], ["Talanton", "Law"], ["Oronyx", "Time"], ["Kephale", "Worldbearing"],
    ["Georios", "Earth"], ["Phagousa", "the Ocean"], ["Aquila", "Sky"], ["Cerces", "Reason"],
    ["Mnestia", "Romance"], ["Nikador", "Strife"], ["Thanatos", "Death"], ["Zagreus", "Trickery"],
  ];
  /* `glasses`: what to type for a secret whose name is not its command. */
  const HOW = {
    carry: "explosion, then carry", score: "explosion, then score", morethanfriends: "friends", partytrick: "trick",
    returnbydeath: "rbd", door: "door, until the right one opens",
    bell: "bell, then answer <your answer>, three times right", nya: "nyan",
    kyubey: "kyubey, then accept or refuse", lawofcycles: "soulgem, until it runs out", kakure: "kakure", debt: "owe", hideandseek: "hideandseek, then seek 1, 2 or 3", hanako: "knock, three times", stairs: "stairs, four times", sevenwonders: "wonders", fouroclock: "4pm",
    closedroom: "closedroom, then blue <your theory> three times", candy: "candy, then magic or trick", withoutlove: "withoutlove",
    starfall: "fall", inhibition: "transmagia, then whoami", yogumo: "transmagia, then yogumo",
    slumber: "sunday, then wake", button: "button, then press", soulglad: "drink", mask: "mask, then whoami",
    codes: "neikos496, then philia093", live: "live, then exit",
    count: "1, then 2, 3 and 4", yuki: "yes", konami: "the Konami code, with the terminal closed", arcana: "tarot",
    weight: "crab", reality: "maruki, then refuse", date: "date", allout: "hold up", jose: "jose", onemore: "onemore",
    anaxa: "anaxa", thread: "thread", mysteryfood: "mystery", darkhour: "darkhour", marinkarin: "marin karin",
  };
  let farewellStage = 0; // `farewell`: three beats, from the ambush to the goodbye
  let loveStage = 0; // `love`: three beats, from the price tag to the receipt
  let alarms = 0; // `security`: unknown commands raise it, real ones calm it
  let offered = false; // `reality`: the offer has to be heard before it can be refused
  /* Two frames of the title-card flash, one kanji each. */
  function shaftFlash(first, second) {
    if (!motionOn()) return;
    flashKanji.textContent = first;
    flashEl.classList.remove("red");
    flashEl.classList.add("active");
    setTimeout(() => {
      flashKanji.textContent = second;
      flashEl.classList.add("red");
    }, 170);
    setTimeout(() => flashEl.classList.remove("active", "red"), 360);
  }
  const rankOf = (value, steps) => steps.filter((s) => value >= s).length - 1;
  let wishesLeft = 3;

  /* Star Rail. Numbers follow the game: a 5★ at 0.6%, certain by the 90th warp; a 4★
     or better at least every 10th; Trailblaze Power caps at 300, one point per six minutes. */
  const PATHS = [
    ["Nanook", "Destruction", "Tear the binary apart. Leave nothing standing."],
    ["Lan", "The Hunt", "One bug, one arrow, no mercy."],
    ["Nous", "Erudition", "Stare into the disassembly until it stares back."],
    ["Xipe", "Harmony", "D3D12, Vulkan, Metal—every backend singing the exact same frame."],
    ["IX", "Nihility", "Why bother? That function wasn't getting called anyway."],
    ["Qlipoth", "Preservation", "One more wall keeping old games out of oblivion."],
    ["Yaoshi", "Abundance", "Dead consoles, still breathing forever."],
    ["Fuli", "Remembrance", "Preserve every pixel exactly as it was."],
    ["Aha", "Elation", "Do it purely because it'd be hilarious."],
    ["Akivili", "Trailblaze", "Lay the track first. Figure out the brakes later."],
  ];
  const ELEMENTS = ["Physical", "Fire", "Ice", "Lightning", "Wind", "Quantum", "Imaginary"];
  const FIRST_KEY = "vvkami-first";
  if (!store.get(FIRST_KEY)) store.set(FIRST_KEY, String(Date.now()));
  const clip = (text, n) => (text.length > n ? text.slice(0, n - 1) + "…" : text);

  function warpOnce(pity) {
    pity.five += 1;
    pity.four += 1;
    // certain at 90; the odds climb steeply over the last stretch, as players have measured
    const chance = pity.five >= 90 ? 1 : pity.five >= 74 ? 0.006 + (pity.five - 73) * 0.06 : 0.006;
    if (Math.random() < chance) {
      pity.five = 0;
      pity.four = 0;
      return { stars: 5, text: pick(projects).name };
    }
    if (pity.four >= 10 || Math.random() < 0.051) {
      pity.four = 0;
      return { stars: 4, text: UPSTREAM.length ? `${pick(UPSTREAM).name} (a foundation)` : "a foundation" };
    }
    const withCommits = projects.filter((p) => p.commits && p.commits.length);
    const p = withCommits.length ? pick(withCommits) : null;
    return { stars: 3, text: p ? `Light Cone: "${clip(pick(p.commits).message, 44)}"` : "a Light Cone" };
  }

  const SECRETS = {
    count(n) {
      const words = baiserOn ? ["ひとつ。", "ふたつ。", "みっつ。", "よっつ。"] : ["One.", "Two.", "Three.", "Four."];
      if (n !== termCount + 1) {
        termCount = n === 1 ? 1 : 0;
        return print(n === 1 ? words[0] : "Lost count already? Back to one.", n === 1 ? undefined : "dim");
      }
      termCount = n;
      print(words[n - 1]);
      if (n < 4) return;
      termCount = 0;
      found("count");
      if (baiserOn) {
        // counted in her voice, it ends the way she ended it
        print("決めた。あの星は堕とす。", "gold");
        found("starfall");
        return setTimeout(makeStarsFall, 1300);
      }
      makeStarsFall();
    },
    yuki() {
      print("YUKI.N> そう。");
      print("(Good. Then you can still read me.)", "dim");
      found("yuki");
    },
    hello() {
      print("YUKI.N> ……");
      print("YUKI.N> Hello.");
    },
    sudo() {
      print("Permission denied. Only the Brigade Chief and a certain gremlin gets root around here.", "err");
      found("sudo");
    },
    kamimashita() {
      print("HACHIKUJI> 失礼、噛みました！");
      print("(Sorry, I flubbed it!)", "dim");
      print(`${PROFILE.displayName || "TruEKami"}mashita.`);
      print("(No, seriously—the Kamimashita Engine is real. Try `info bakemonogatari`.)", "dim");
      found("kamimashita");
    },
    moon() {
      const m = moonNow();
      const lit = Math.round(m.lit * 8);
      print(`${"●".repeat(lit)}${"○".repeat(8 - lit)}  ${MOON_NAMES[m.phase]} · day ${m.age.toFixed(1)} of 29.5 · ${Math.round(m.lit * 100)}% lit`);
      print(
        m.phase === 4
          ? "Full moon. Nothing out there tonight is in a talking mood."
          : m.phase === 0
            ? "New moon. Quiet enough to actually hear yourself think."
            : "The little dial in the corner of a PSP screen would match this to the day.",
        "dim"
      );
      found("moon");
    },
    arcana() {
      const [num, name] = pick(ARCANA);
      const p = pick(projects);
      print(`  ${num} · ${name}  →  ${p.name}`);
      print(name === "The Star" ? "Figures." : `Follow the reading: \`trace ${p.name}\``, "dim");
      found("arcana");
    },
    velvet() {
      velvet = !velvet;
      sosTerm.classList.toggle("velvet", velvet);
      sosPrompt.textContent = basePrompt();
      print(velvet ? "IGOR> Welcome to the Velvet Room." : "YUKI.N> Welcome back.");
      if (velvet) print("(Type `velvet` again when you're ready to wake up.)", "dim");
      found("velvet");
    },
    red(arg) {
      print(arg || "No game data is stored in this archive!", "red");
      print("(Said with absolute certainty.)", "dim");
      found("red");
    },
    blue(arg) {
      if (room && arg) {
        print(arg, "blue");
        if (room <= 2) {
          const left = ROOM_REDS.filter((r) => !roomUsed.includes(r));
          const hit = left.find((r) => r[0].test(arg)) || left[0];
          roomUsed.push(hit);
          print(hit[1], "red");
          print(room === 1 ? "BEATRICE> *Cackles!* Sliced clean in two! Try harder—give me another theory!" : "BEATRICE> Down goes another! Come on, one more—show me you can bleed a witch!");
          room += 1;
          return;
        }
        room = 0;
        print("BEATRICE> ...Tch. Fine. I decline to counter that in red.");
        print("(An unanswered Blue Truth stays standing. The locked room breaks wide open.)", "dim");
        return found("closedroom");
      }
      print(arg || "This terminal hides way more commands than `help` will ever admit!", "blue");
      print("(A solid Blue Truth—it stands until someone slices it in red.)", "dim");
    },
    catbox() {
      print(
        pick([
          "You lift the lid. The cat blinks back at you, alive and well.",
          "You lift the lid. Empty—there was never a cat inside to begin with.",
          "You leave the latch closed. As long as nobody peeks, every story inside stays true.",
        ])
      );
      print("(Without love, it cannot be seen.)", "dim");
      found("catbox");
    },
    loop() {
      const n = (Number(store.get("vvkami-loop")) || 0) + 1;
      store.set("vvkami-loop", String(n));
      print(`Late August again. Loop #${n}.`);
      if (n >= 8) print("Eight times and counting. Just finish the summer homework already.", "dim");
      else if (n >= 3) print("Didn't we already have this exact conversation?", "dim");
      found("loop");
    },
    rm() {
      print("rm: nothing to nuke. No copyrighted game data lives here—but good try nintendo.", "err");
      found("rm");
    },
    neofetch() {
      const stars = projects.reduce((sum, p) => sum + (p.stars || 0), 0);
      const newest = [...projects].sort((a, b) => String(b.pushedAt).localeCompare(String(a.pushedAt)))[0];
      const up = Math.floor((Date.now() - pageOpened) / 1000);
      const rows = [
        `${(PROFILE.displayName || "truekami").toLowerCase()}@archive`,
        "----------------",
        `Shell    ${velvet ? "VELVET" : "YUKI.N"}`,
        `Theme    ${theme()}`,
        `Records  ${projects.length} on ${ARCS.length} routes`,
        `Stars    ✦${stars}`,
        `Latest   ${newest.name} (${relDate(newest.pushedAt)})`,
        `Uptime   ${Math.floor(up / 60)}m ${up % 60}s on this page`,
        `Secrets  ${foundEggs.size + (foundEggs.has("neofetch") ? 0 : 1)} of ${EGGS.length}`,
      ];
      const art = ["     ✦     ", "   ✦   ✦   ", "     ✦     ", "           ", "   ✦       ", "       ✦   ", "           ", "     ✦     ", "           "];
      const roomy = window.innerWidth >= 560; // the star column does not fit beside the rows on a phone
      print(rows.map((r, i) => (roomy ? `${art[i]}  ${r}` : r)).join("\n"), "art");
      found("neofetch");
    },
    psp() {
      print(["┌──────────────────────────────┐", "│                              │", "│          480 × 272           │", "│                              │", "└──────────────────────────────┘"].join("\n"), "art");
      print("Every frame starts right here. BaiserPortableRenderer pushes it up to 8× so go give it a try.", "dim");
      found("psp");
    },
    make(arg) {
      if (arg.trim().toLowerCase() !== "stars") return print("make: no rule for that. There is one for `stars`.", "err");
      COMMANDS.stars();
    },
    baiser() {
      print("Three renderers, one villainous namesake:");
      COMMANDS.ls("3");
      print("(PSP, GE, PS3 RSX—every single frame bows to Enormita's general.)", "dim");
      found("baiser");
    },

    /* ----- Honkai: Star Rail ----- */
    warp(arg) {
      const times = /^(10|x10|ten)$/i.test(arg.trim()) ? 10 : 1;
      const pity = { five: Number(store.get("vvkami-pity")) || 0, four: Number(store.get("vvkami-pity4")) || 0 };
      let best = 3;
      for (let i = 0; i < times; i++) {
        const got = warpOnce(pity);
        best = Math.max(best, got.stars);
        print(`  ${"✦".repeat(got.stars).padEnd(5)}  ${got.text}`, got.stars === 5 ? "gold" : got.stars === 4 ? "blue" : "dim");
      }
      store.set("vvkami-pity", String(pity.five));
      store.set("vvkami-pity4", String(pity.four));
      print((times === 1 ? `Pity ${pity.five}/90. Try \`warp 10\`.` : `Pity ${pity.five}/90.`), "dim");
      if (best === 5) {
        print("The AEON of gambling has blessed you with THEIR gaze!", "gold");
        sky.shower();
      }
      found("warp");
    },
    power() {
      const first = Number(store.get(FIRST_KEY)) || Date.now();
      const have = Math.min(300, Math.floor((Date.now() - first) / 360000));
      const filled = Math.round((have / 300) * 20);
      print(`Trailblaze Power  ${"█".repeat(filled)}${"░".repeat(20 - filled)}  ${have}/300`);
      const left = (300 - have) * 6;
      print(
        have >= 300
          ? "Capped! Go burn it on relics—the archive isn't going anywhere."
          : `Recharging 1 point every six minutes. Full in ${Math.floor(left / 60)}h ${left % 60}m.`,
        "dim"
      );
      found("power");
    },
    express() {
      print("ASTRAL EXPRESS · route map");
      ARCS.forEach((arc) => {
        const stops = projects.filter((p) => p.path === arc.path).length;
        print(`  ●━━ ${arc.label.padEnd(30)} ${stops} stops`);
      });
      const next = projects.find((p) => p.nextEpisode);
      if (next) print(`  ○┅┅ Next stop: ${next.name}`, "gold");
      print("Attention, passengers. The Express is about to make the jump. Please be seated and hold on!", "dim");
      found("express");
    },
    pompom() {
      print("POM-POM> Hey! No running in the Parlor Car!");
      print("POM-POM> And quit feeding the terminal! Last time it bit a passenger!");
      found("pompom");
    },
    path() {
      const [aeon, name, gloss] = pick(PATHS);
      print(`${aeon} casts a glance your way. You're walking the Path of ${name}.`);
      print(gloss, "dim");
      found("path");
    },
    trashcan() {
      print("You pop the lid open. Naturally.");
      print(
        pick([
          "Inside: a crumpled 3-star Light Cone. You pocket it with zero shame.",
          "Inside: pure, majestic emptiness. You feel deeply understood.",
          "Inside: half a static recompiler. You gently set it back and close the lid.",
          "Still empty. It was empty five seconds ago too. You check one more time just in case.",
        ]),
        "dim"
      );
      found("trashcan");
    },
    kuru() {
      const row = document.createElement("div");
      const spin = document.createElement("span");
      spin.setAttribute("aria-hidden", "true");
      spin.textContent = "◜ ";
      row.append(spin, "Kuru kuru~");
      sosLog.appendChild(row);
      if (motionOn()) {
        const frames = ["◜ ", "◝ ", "◞ ", "◟ "];
        let turn = 0;
        const timer = setInterval(() => {
          turn += 1;
          spin.textContent = frames[turn % 4];
          if (turn >= 16) clearInterval(timer);
        }, 90);
      }
      print("(Kuru-kuru~! Just a puppet, obviously. Did you think the real one would show up? How cute, you are not amusing enough~)", "dim");
      found("kuru");
    },
    coffee() {
      print("HIMEKO> Freshly brewed—try it while it's hot. (It's pitch black, steaming, and somehow... crunchy.)");
      print("(Across the table, Dan Heng silently slides his own mug three inches away.)", "dim");
      found("coffee");
    },
    aha() {
      toggleTheme();
      print("Aha bursts out laughing and flicks the light switch.");
      print("(That's not even funny...)", "dim");
      found("aha");
    },
    hack() {
      print("SILVER WOLF> Too slow. Already in.", "blue");
      print(`Weakness implanted: ${pick(ELEMENTS)} on ${pick(projects).name}.`);
      sosPrompt.textContent = "S1LV3R>";
      setTimeout(() => { sosPrompt.textContent = basePrompt(); }, 2600);
      found("hack");
    },
    listen() {
      print("KAFKA> Listen to me: count to four.");
      print("(Before you even think about it, your finger is hovering over the 1 key.)", "dim");
      found("listen");
    },

    /* ----- Monogatari ----- */
    weight() {
      const entries = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")];
      const bytes = entries.reduce((sum, e) => sum + (e.encodedBodySize || 0), 0) || document.documentElement.outerHTML.length;
      print(`Page weight: ${Math.max(1, Math.round(bytes / 1024))} KB.`);
      print("(Suspiciously light. Seems a certain crab walked off with the rest.)", "dim");
      found("weight");
    },
    stapler() {
      print("*Click.*");
      print("(Cold steel kisses the corner of your cheek. Suddenly you're on your best behaviour.)", "dim");
      found("stapler");
    },
    snail() {
      lost = true;
      print("You follow a twin-tailed girl wearing a backpack twice her size.");
      print("(Congratulations—you're officially lost. Whatever you type next isn't making it home.)", "dim");
      found("snail");
    },
    wish(arg) {
      const text = arg.trim();
      if (!text) return print("The shrivelled paw twitches. `wish <something>`", "dim");
      if (wishesLeft <= 0) {
        print("All fingers curled shut. It was never a monkey's paw to begin with.", "dim");
        return found("wish");
      }
      wishesLeft -= 1;
      print("Granted—in the single worst way it could possibly be read:");
      print(`  ${text.split(/\s+/).reverse().join(" ")}`, "err");
      print(wishesLeft ? `${wishesLeft} left. Mind your phrasing.` : "Last finger's down. Hope it was worth it.", "dim");
      found("wish");
    },
    snake() {
      print("~~~~~~~~~~~~~~~~:>", "art");
      print("(A pale white snake coiled at the shrine. Don't cut it.)", "dim");
      found("snake");
    },
    cat(arg) {
      print(arg.trim() ? `nya: ${arg.trim()}: nyo such file, nya.` : "Nya~?");
      print("(I don't know everything—I just know what I know.)", "dim");
      found("cat");
    },
    donut() {
      print(["  .-====-.", " (   ()   )", "  '-====-'"].join("\n"), "art");
      print("SHINOBU> ぱないの！");
      print("(A tiny blonde shadow rises out of your own, snatches the Golden Chocolate, and vanishes without a crumb left.)", "dim");
      found("donut");
    },
    oshino() {
      print("OSHINO> Hey, looking lively today! Something good happen?");
      print("OSHINO> Sorry, kid—people can only save themselves.", "dim");
      found("oshino");
    },
    kaiki() {
      print("KAIKI> A secret? Naturally—for a modest fee.");
      print(`✦ Secret unlocked: everything (${EGGS.length + 1}/${EGGS.length})`, "gold");
      print("KAIKI> A fake, obviously. Lesson learned: never trust a terminal trying to sell you secrets.", "err");
      found("kaiki");
    },
    ougi() {
      print("OUGI> Oh, I don't know anything at all. You're the one who knows, aren't you?");
      const typed = cmdHistory.slice(0, -1).slice(-3);
      print(typed.length ? `(After all, you're the one who typed: ${typed.join(", ")}.)` : "(Haven't typed a single thing yet? Now that's suspicious.)", "dim");
      found("ougi");
    },
    yokoku() {
      const next = projects.find((p) => p.nextEpisode);
      print("次回予告！ Next-episode preview quiz!");
      print("Q. Which record airs next?");
      print((next ? `A. ${next.name}!` : "A. Even the producers don't know yet!"), "gold");
      print("(Got it wrong? Platinum mad!)", "dim");
      found("yokoku");
    },
    tore() {
      print("蕩れ。");
      print("(The word that comes after moe. Case closed.)", "dim");
      found("tore");
    },
    vampire() {
      if (theme() === "paper") {
        print("Way too bright in here. She stays tucked inside your shadow, glaring.");
      } else {
        print("Kiss-Shot Acerola-Orion Heart-Under-Blade.");
        print("(Iron-blooded, hot-blooded, cold-blooded—currently in the shadow of a man that shares her scars, a tale for no one but them.)", "dim");
      }
      found("vampire");
    },
    koma() {
      print("黒齣。 赤齣。");
      print("(Black scene. Red scene. Blink and you missed the cut.)", "dim");
      found("koma");
      shaftFlash("黒", "赤");
    },
    tilt() {
      print(motionOn() ? "The entire page cranes its neck at an impossible angle." : "The page would tilt its head, if reduced motion weren't holding its spine straight.", motionOn() ? undefined : "dim");
      found("tilt");
      if (!motionOn()) return;
      const stage = [document.querySelector("main"), sosTerm];
      root.style.overflowX = "hidden";
      stage.forEach((el) => {
        el.style.transition = "transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1)";
        el.style.transform = "rotate(-4deg)";
      });
      setTimeout(() => stage.forEach((el) => { el.style.transform = ""; }), 1700);
      setTimeout(() => {
        stage.forEach((el) => { el.style.transition = ""; });
        root.style.overflowX = "";
      }, 2300);
    },

    love() {
      loveStage = (loveStage % 3) + 1;
      if (loveStage === 1) {
        print("ARARAGI> Hey, Hachikuji—do you even know what love is?");
        print("HACHIKUJI> Love? Sure do! Saw it on sale at the convenience store for 298 yen!");
        print("ARARAGI> Wait, seriously?! That cheap?!");
        print("(Ask her again.)", "dim");
      } else if (loveStage === 2) {
        print("ARARAGI> ...Hold on, is that before or after tax?");
        print("HACHIKUJI> Tax is extra, Arararagi-san. Love always costs a little more than the sticker claims.");
        print("(One more time—better bring coins.)", "dim");
      } else {
        print(
          [
            "  ┌──────────────────────────┐",
            "  │  CONVENIENCE STORE       │",
            "  │                          │",
            "  │  Love  ×1 ........ ¥298  │",
            "  │  Tax ............. ¥ 29  │",
            "  │  Total ........... ¥327  │",
            "  │                          │",
            "  │  No bag. No refunds.     │",
            "  └──────────────────────────┘",
          ].join("\n"),
          "art"
        );
        print("(Who would've thought, it's that cheap after all~)", "dim");
      }
      found("love");
    },

    farewell() {
      farewellStage = (farewellStage % 3) + 1;
      if (farewellStage === 1) {
        print("You ambush the lost girl from behind and yell that you love her.");
        print("HACHIKUJI> How revolting. Unhand me this instant, Arararagi-san.");
        print("(One \"ra\" too many. Try saying goodbye again.)", "dim");
      } else if (farewellStage === 2) {
        print("HACHIKUJI> Honestly, getting lost wasn't all bad—it's how I got to meet you.");
        print("ARARAGI> Talking with you is the best part of my day, you know.");
        print("(Once more.)", "dim");
      } else {
        print("HACHIKUJI> 失礼、噛みました。");
        print("HACHIKUJI> 大好きでしたよ、阿良々木さん。");
        print("(I loved you, Araragi-san. Then the crosswalk is empty, and nobody's lost anymore.)", "dim");
      }
      found("farewell");
    },

    /* ----- Persona 5 Royal ----- */
    sleep() {
      print("MORGANA> Aren't you tired? Let's call it a night and get some sleep!");
      print("(Lights out. You don't get a vote.)", "dim");
      found("sleep");
      const next = new Date(Date.now() + 864e5);
      const day = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][next.getDay()];
      setTimeout(() => {
        print(`${next.getMonth() + 1}/${next.getDate()} ${day} · Early Morning`, "red");
        print("(You blink awake at the same prompt. At least nobody touched your save.)", "dim");
      }, fxOn() ? 3000 : 0);
    },
    callingcard() {
      const p = pick(projects);
      print(
        [
          "╔════════════════════════════════════════════╗",
          "   TAKE YOUR CODE",
          "",
          `   To ${p.name}:`,
          "   You've hoarded your secrets inside aging",
          "   hardware long enough. Tonight we liberate",
          "   every last function—without fail.",
          "",
          "                 — The Phantom Recompilers",
          "╚════════════════════════════════════════════╝",
        ].join("\n"),
        "art red"
      );
      found("callingcard");
    },
    nav(arg) {
      const words = arg.trim().split(/\s+/).filter(Boolean);
      if (!words.length) return print("MetaNav ready—input a name, a place, and a distortion.", "dim");
      const named = findProject(arg) || (words[0].length >= 3 ? findProject(words[0]) : null);
      if (!named && words.length < 3) return print("No candidates found. Give it all three keywords.", "err");
      const target = named || pick(projects);
      print("Candidate found!", "red");
      print(`Beginning navigation to ${target.name}...`);
      found("nav");
      setTimeout(() => {
        print("You have arrived at your destination.", "red");
        print(`[${target.name}] ${target.release || target.status} · ${target.language} · ✦${target.stars} · pushed ${relDate(target.pushedAt)}`);
        print(target.summary, "dim");
        print(`(The Palace is right here. Type \`trace ${target.id}\` to step back out to its record.)`, "dim");
      }, fxOn() ? 1100 : 0);
    },
    allout() {
      print("HOLD UP!", "red");
      print("Every Shadow hits the dirt in a blur of red and black.");
      print("THE SHOW'S OVER.", "red");
      found("allout");
      shaftFlash("総", "撃");
    },
    onemore() {
      const prev = cmdHistory.slice(0, -1).reverse().find((c) => !/^(onemore|1more|baton)\b/i.test(c));
      print("1 MORE!", "red");
      found("onemore");
      if (!prev) return print("(Nobody to pass the baton to yet—finish 'em yourself.)", "dim");
      print(`Baton Pass → ${prev}!`, "dim");
      exec(prev);
    },
    curry() {
      print("SOJIRO> Here—house curry and a fresh pour-over. Eat up. (SP fully restored.)");
      print(foundEggs.has("coffee") ? "(Miles ahead of whatever they're brewing on the Astral Express.)" : "(He turns back to the counter, pretending he doesn't care if you smile.)", "dim");
      found("curry");
    },
    date() {
      const now = new Date();
      const h = now.getHours();
      const slot = h < 5 ? "Late Night" : h < 9 ? "Early Morning" : h < 12 ? "Morning" : h < 13 ? "Lunchtime" : h < 15 ? "Afternoon" : h < 18 ? "After School" : h < 22 ? "Evening" : "Late Night";
      print(`${now.getMonth() + 1}/${now.getDate()}  ${["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][now.getDay()]}  ·  ${slot}`, "red");
      print("TAKE YOUR TIME");
      print("(Relax—no deadline looming over this Palace.)", "dim");
      found("date");
    },
    stats() {
      const real = cmdHistory.filter((c) => /^(ls|info|open|trace|log)\b/i.test(c)).length;
      const minutes = (Date.now() - pageOpened) / 60000;
      const rows = [
        ["Knowledge", rankOf(foundEggs.size, [0, 5, 14, 30, 48]), ["Oblivious", "Learned", "Scholarly", "Encyclopedic", "Erudite"], "secrets found"],
        ["Guts", rankOf(cmdHistory.length, [0, 5, 12, 25, 45]), ["Milquetoast", "Bold", "Staunch", "Dauntless", "Lionhearted"], "commands typed"],
        ["Proficiency", rankOf(real, [0, 2, 5, 9, 14]), ["Bumbling", "Decent", "Skilled", "Masterful", "Transcendent"], "real commands used"],
        ["Kindness", rankOf(minutes, [0, 2, 5, 10, 20]), ["Inoffensive", "Considerate", "Empathetic", "Selfless", "Angelic"], "minutes you stayed"],
        ["Charm", rankOf(showers, [0, 1, 2, 4, 6]), ["Existent", "Head-turning", "Suave", "Charismatic", "Debonair"], "times the stars fell"],
      ];
      rows.forEach(([name, rank, names, from]) =>
        print(`  ${name.padEnd(12)} ${"♪".repeat(rank + 1).padEnd(5)}  ${names[rank].padEnd(13)} ${from}`)
      );
      found("stats");
    },
    pancakes() {
      print("AKECHI> Oh, I thought I heard something about delicious pancakes... Ah.");
      print("(Wait a second...)", "dim");
      found("pancakes");
    },
    jose() {
      const flowers = foundEggs.size;
      print(`JOSE> Ooh, flowers! You brought ${flowers}? Good job, mister! Let's trade!`);
      print((Math.floor(flowers / 5) === 1 ? `(One flower per secret—he gives your hand ${Math.floor(flowers / 5)} crisp stamp and zooms off in his buggy.)` : `(One flower per secret—he gives your hand ${Math.floor(flowers / 5)} crisp stamps and zooms off in his buggy.)`), "dim");
      found("jose");
    },
    security() {
      const level = alarms * 20;
      print(`Security Level  ${"█".repeat(alarms * 2)}${"░".repeat(10 - alarms * 2)}  ${level}%`, level >= 80 ? "err" : undefined);
      print(level >= 100 ? "Shadows are swarming—type a real command before you get booted!" : level ? "Bad commands trip the alarms. Clean ones cool the heat back down." : "Ghost quiet. Just watch those typos.", "dim");
      found("security");
    },
    inmate() {
      print("CAROLINE> Hey! Eyes front, Inmate!");
      print(`JUSTINE> Rehabilitation progress: ${foundEggs.size} of ${EGGS.length} secrets uncovered.`);
      print(velvet ? "(Caroline nods—the blue suits this place.)" : "(Caroline taps her baton impatiently. Try `velvet` if you want the proper blue.)", "dim");
      found("inmate");
    },
    fuse(arg) {
      const [a, b] = arg.trim().split(/\s+/);
      const one = a && findProject(a);
      const two = b && findProject(b);
      if (!one || !two || one === two) return print("Usage: `fuse <record> <record>`. The guillotine's warmed up.", "dim");
      const born = one.name.slice(0, Math.ceil(one.name.length / 2)) + two.name.slice(Math.floor(two.name.length / 2));
      print("*THUNK.* The blade drops cleanly.");
      print(`  ${one.name} + ${two.name}  →  ${born}`, "gold");
      print("(Doesn't exist in the compendium. Yet.)", "dim");
      found("fuse");
    },
    reality() {
      offered = true;
      qbOffer = false;
      print("MARUKI> Imagine a world where every beloved game already runs natively—no reverse engineering, no broken shaders, no pain.");
      print("MARUKI> All you have to do is say yes. Will you accept my reality?");
      print("(`accept`, or `refuse`.)", "dim");
    },
    accept() {
      if (!offered) return print("Accept what?", "dim");
      print("MARUKI> Then rest. Everything already works.");
      print("(Nothing here would ever change again. You can still refuse.)", "dim");
    },
    refuse() {
      if (!offered) return print("Refuse what? Nobody's offered you a deal.", "dim");
      offered = false;
      print("You smash the glass—choosing the messy real world, bugs and all.", "red");
      found("reality");
    },
    showtime() {
      print("It's SHOWTIME!", "gold");
      found("showtime");
      setTimeout(makeStarsFall, 500);
    },
    alibaba() {
      print("ALIBABA> Pfft, `sudo` is for script kiddies—I've had root on this box since before you booted it!");
      print("ALIBABA> Mwehehe~", "dim");
      found("alibaba");
    },

    /* ----- Honkai: Star Rail, Amphoreus ----- */
    flamechase() {
      const home = Math.min(12, Math.floor((foundEggs.size / EGGS.length) * 12));
      print(`Flame-Chase Journey  ${"▲".repeat(home)}${"△".repeat(12 - home)}  ${home} of 12 Coreflames returned`);
      print(home === 12 ? "All twelve burning bright. Era Nova begins now." : "Every secret brings another flame closer to the altar. Era Nova waits past the twelfth.", "dim");
      found("flamechase");
    },
    titan() {
      const [name, domain] = pick(TITANS);
      print(`${name}, Titan of ${domain}, fixes their gaze upon ${pick(projects).name}.`);
      print("(Survive the trial and the Coreflame is yours.)", "dim");
      found("titan");
    },
    kephale() {
      if (theme() === "paper") {
        print("It's already dawn in Okhema. Under Kephale's shoulders, it's always dawn.");
      } else {
        setTheme("paper");
        print("Kephale lifts the Dawn Device over the page. The night gives way.");
      }
      print("(Type `theme` if you want the dark back.)", "dim");
      found("kephale");
    },
    mem() {
      memStage = Math.min(3, memStage + 1);
      if (memStage === 1) {
        print("Mem! Mem mem?", "pink");
        print("(She tugs your sleeve toward `secrets`, bouncing impatiently. Try talking to her again.)", "dim");
      } else if (memStage === 2) {
        print("Memi! Mem... memi?", "pink");
        print("(You almost caught that. One more time.)", "dim");
      } else {
        print("MEM> ...Oh! Hey, my words actually came out right! Hi there!", "pink");
        print("(She's grinning ear to ear—still trying to remember what name came before \"Mem.\")", "dim");
      }
      found("mem");
    },
    mydei() {
      mydeiDeaths += 1;
      print("Mydei hits the floor. A heartbeat later, he's back on his feet.");
      print(`(That's ${mydeiDeaths} this visit. There's no word for "stay down" in the Kremnoan language.)`, "dim");
      found("mydei");
    },
    anaxa(arg, full) {
      print(full ? "ANAXAGORAS> Adequate. Now come and help me with my Dromases research." : "ANAXAGORAS> It is Anaxagoras. Do not lazily clip my name.");
      found("anaxa");
    },
    cycle() {
      const extra = (Number(store.get("vvkami-cycle")) || 0) + 1;
      store.set("vvkami-cycle", String(extra));
      print(`Eternal Recurrence #${(33550336 + extra).toLocaleString("en-US")}.`);
      print("(He shouldered 33,550,336 of them before you got here. Now it's your turn to be a hero.)", "dim");
      found("cycle");
    },
    tribbie() {
      print("TRIBBIE> Found you!");
      print("TRIANNE> Hey, I found you first!");
      print("TRINNON> ...We stepped through the Century Gate at the exact same second.");
      print("(Once a few thousand voices, only three remain. See you tomorrow!)", "dim");
      found("tribbie");
    },
    thread() {
      print(`A gossamer gold thread snaps taut between this prompt and ${pick(projects).name}.`, "gold");
      print("(Something golden already felt your fingers on the keyboard.)", "dim");
      found("thread");
    },

    /* ----- Persona 3 Portable ----- */
    darkhour() {
      print(new Date().getHours() === 0 ? "Past midnight. Everyone else is sealed in a coffin, and here you are still typing." : "Not twelve yet. Come back when the clocks freeze at midnight.");
      print("(Green phosphor, silent room—honestly, it's always the Dark Hour in here.)", "dim");
      found("darkhour");
    },
    evoker() {
      print("*click*");
      print("Per... so... na!");
      print(`(Glass shatters—something answers, looking suspiciously like ${pick(projects).name}.)`, "dim");
      found("evoker");
    },
    tartarus() {
      const floor = (Number(store.get("vvkami-tartarus")) || 1) + 1;
      store.set("vvkami-tartarus", String(floor));
      print(`Tartarus, Floor ${floor}.`);
      print(
        moonNow().phase === 4
          ? "Full moon tonight—the big Shadow's waiting out in the city, not up these stairs."
          : floor % 10 === 0
            ? "A Gatekeeper's blocking the landing. You're definitely under-levelled."
            : "Floor layout shifted again. Good luck finding the stairs before the Reaper hears you.",
        "dim"
      );
      found("tartarus");
    },
    contract() {
      print("“I chooseth this fate of mine own free will.”");
      print("Signed: guest ____________", "gold");
      print("(One year on the clock. Make every day count.)", "dim");
      found("contract");
    },
    portable() {
      print("Blue or pink? Only the Portable edition lets you choose.");
      print("(And all of it squeezed into 480 × 272. Good times.)", "dim");
      found("portable");
    },
    marinkarin() {
      print("MITSURU> Marin Karin!");
      print("(*Miss.* She casts it again next turn. *Miss.*)", "dim");
      found("marinkarin");
    },
    koromaru() {
      print("KOROMARU> Arf!");
      print("(Good boy. Carrying a kunai in his teeth and still the most responsible member of SEES.)", "dim");
      found("koromaru");
    },
    condition() {
      const h = new Date().getHours();
      const state = h < 5 || cmdHistory.length > 40 ? "Tired" : foundEggs.size > 20 ? "Great" : "Good";
      print(`Condition: ${state}${state === "Great" ? "!" : "."}`, state === "Tired" ? "err" : undefined);
      print(state === "Tired" ? "Hit the dorm bed early—Tartarus isn't going anywhere." : "Keep pushing past midnight and see how long that lasts.", "dim");
      found("condition");
    },
    junpei() {
      print("JUNPEI> Leave it to the pro! Junpei Iori, Ace Detective!");
      print("YUKARI> More like Stupei, Ace Defective.");
      found("junpei");
    },
    fuuka() {
      print("FUUKA> I made dinner for everyone at the dorm! Try a bite!");
      print("(*gasp* The enemy! Wait—no, that's just tonight's stew.)", "dim");
      found("fuuka");
    },

    /* ----- Persona 4 Golden ----- */
    tv() {
      if (new Date().getHours() === 0) {
        print("Static crackles—the TV snaps on by itself.");
        print(`Through the haze, a silhouette forms: ${pick(projects).name}.`, "gold");
      } else {
        print("Nothing but dead glass.");
        print("(Not midnight, and no rain in the forecast. Check back at twelve.)", "dim");
      }
      found("tv");
    },
    glasses() {
      const hidden = EGGS.filter((e) => !foundEggs.has(e[0]) && e[0] !== "glasses");
      print("You slide the glasses on. The thick yellow fog parts cleanly.");
      if (hidden.length) {
        const id = pick(hidden)[0];
        print(`Coming into focus: ${HOW[id] || id}`, "gold");
      } else {
        print("(Crystal clear—not a single secret left hiding in the fog.)", "dim");
      }
      found("glasses");
    },
    junes() {
      print("♪Every day's great at your Junes! ♪");
      print("(Good luck getting that jingle out of your head now.)", "dim");
      found("junes");
    },
    steak() {
      print("CHIE> Did somebody just say *steak*?! You're treating, right?!");
      print("(Say no and prepare for a one-way Galactic Punt.)", "dim");
      found("steak");
    },
    mysteryfood() {
      print("Mystery Food X. Against every survival instinct, you take a bite.");
      print("...");
      print("...");
      print("...");
      print("(You come to three lines later, seeing stars.)", "dim");
      found("mysteryfood");
    },
    teddie() {
      print("TEDDIE> Whoa there, Sensei—aren't you being un-bear-ably nosy today?!");
      found("teddie");
    },
    cabbage() {
      print("ADACHI> Huh? Oh, just grabbing some cabbage on sale. Exciting life, right?");
      print("(B's and W's...Am I right?)", "dim");
      found("cabbage");
    },
    marie() {
      print(["  o " + pick(projects).name, "  compiled in the dark", "  nobody asked you to run", "  and yet"].join("\n"), "art");
      print("(MARIE> H-HEY! Give that back, you stupidjerkface—you didn't read anything!)", "dim");
      found("marie");
    },
    weather() {
      const [sky, note] = pick([
        ["Heavy rain all night", "Don't forget to check the TV at midnight."],
        ["Thick fog rolling in by morning", "Someone's running out of time."],
        ["Clear skies", "Clear skies—perfect day for fishing, or hanging out at Junes."],
      ]);
      print(`Inaba Weather Report: ${sky}.`);
      print(note, "dim");
      found("weather");
    },

    phainon() {
      print("PHAINON> Hey—just an outlander from a quiet little village you've probably never heard of.");
      print("(Aedes Elysiae. His smile is warm, easy, and carefully hiding a heavier name underneath.)", "dim");
      found("phainon");
    },
    khaslana(arg, ode) {
      if (ode) print("CYRENE> ♪ An ode, then—for the one who carries the whole world.", "pink");
      print("He Who Bears the World Must Burn.", "gold");
      print("(Nanook, can you feel it? The scorching hatred of 33,550,336 cycles.)", "dim");
      found("khaslana");
      shaftFlash("黎", "明");
      sky.shower();
    },
    elysiae() {
      print("Golden wheat swaying at the edge of the world. Aedes Elysiae—alive only in memory now.");
      print("(Two kids grew up under that sky. One walked into the sun; the other stayed behind to write it all down.)", "dim");
      found("elysiae");
    },
    cyrene() {
      print("CYRENE> ♪ Oh, there you are! Don't mind me—I was just jotting down your chapter.", "pink");
      print("(She signs her pages \"Cyrene,\" smiling like a secret even she can't quite remember.)", "dim");
      found("cyrene");
    },
    ely() {
      print("E... ly...?", "pink");
      print("(The syllables dissolve like pink petals faling into a flame, they belong to a different story...)", "dim");
      found("ely");
    },
    written() {
      const typed = cmdHistory.slice(0, -1).slice(-3);
      print("AS I'VE WRITTEN", "pink");
      print(
        typed.length
          ? `Once upon a time, a traveller wandered into a green terminal and typed ${typed.map((t) => `“${t}”`).join(", then ")}. ♪`
          : "Once upon a time, a traveller wandered into a green terminal and kept their secrets to themselves. ♪"
      );
      print("(Ink dry, page turned—she's already humming over the next chapter.)", "dim");
      found("written");
    },
    ripples() {
      print("  ·  ∘  ○  ◯  ○  ∘  ·", "pink");
      print("A ripple of the past drifts outward; a ripple of tomorrow answers back.");
      found("ripples");
    },
    demiurge() {
      print("Demiurge—the thirteenth Titan.");
      print("(.-.. --- ...- .)", "dim");
      found("demiurge");
    },
    codes(arg, which) {
      codesSeen.add(which);
      if (which === "neikos") {
        print("NeiKos496", "err");
        print("(Deliverance. 33,550,336 iterations deep, and it still refuses to break.)", "dim");
      } else {
        print("PhiLia093", "pink");
        print("(Love. The one anomaly no simulation ever managed to prune.)", "dim");
      }
      if (codesSeen.size === 2) found("codes");
      else print("(Half a pair. There's someone else right? Be it destruction or love.)", "dim");
    },
    aglaea() {
      const n = cmdHistory.length;
      print("AGLAEA> Save your breath—my golden threads announced you the instant this terminal opened.", "gold");
      print((n === 1 ? `AGLAEA> ${n} command so far, ${foundEggs.size} threads pulled loose. Nothing escapes the loom.` : `AGLAEA> ${n} commands so far, ${foundEggs.size} threads pulled loose. Nothing escapes the loom.`));
      print("(A faint metallic hum runs along the margins, measuring your pulse.)", "dim");
      found("aglaea");
    },
    castorice() {
      const loops = Number(store.get("vvkami-deaths")) || 0;
      print("Castorice halts one careful step shy of the cursor, hands tucked safely behind her back.");
      print("CASTORICE> Forgive me—this is as close as I dare come. I wouldn't want to hurt you.");
      print(loops
        ? (loops === 1 ? `CASTORICE> You've drifted to my shore ${loops} time and walked right back out. Please... be gentler with yourself.` : `CASTORICE> You've drifted to my shore ${loops} times and walked right back out. Please... be gentler with yourself.`)
        : "CASTORICE> Here—I stitched this for you instead. It's... supposed to be a little dragon.");
      print("(Cold Aidonian snow lingers on the prompt, soft as wool and quiet as the river.)", "dim");
      found("castorice");
    },
    cipher() {
      if (!cipherHas) {
        const took = coins() > 0;
        if (took) {
          addCoins(-1);
          cipherHas = true;
        }
        print("A flash of cat ears, a flick of a tail, and a laugh already half a block away.");
        print(took ? `You pat your pockets. One Pixcoin lighter: ${coins()}.` : "She frisked your pockets, came up empty, and threw a pitying smirk over her shoulder.", took ? "err" : undefined);
        print("(Don't bother yelling—she'll swear she never came near you. Try calling her out again.)", "dim");
      } else {
        cipherHas = false;
        addCoins(2);
        print("CIPHER> Huh? Me? Relax, boss—check your pocket again!");
        print(`It's right back where it was, plus a little extra for the show: ${coins()} Pixcoin.`, "gold");
        print("(Don't expect interest twice.)", "dim");
      }
      found("cipher");
    },
    hyacine() {
      const notes = [];
      if (alarms) {
        notes.push(`Security level: soothed right down from ${alarms * 20}% to 0%!`);
        alarms = 0;
      }
      if (mydeiDeaths) {
        notes.push((mydeiDeaths === 1 ? `Mydei: ${mydeiDeaths} death patched up this visit—he insists it was just a scratch.` : `Mydei: ${mydeiDeaths} deaths patched up this visit—he insists they were all scratches.`));
        mydeiDeaths = 0;
      }
      if (explodedToday()) notes.push("One archwizard, face-down in a crater: tucked safely into bed.");
      const gem = gemNow();
      if (gem !== null && gem < 100) notes.push("One clouded Soul Gem: beyond Sky magic, I'm afraid... please take care of yourself, okay?");
      if (new Date().getHours() < 5) notes.push("You: way past bedtime! Doctor's orders: go get some sleep.");
      if (!notes.length) notes.push("Clean bill of health! Little Ica awards you one enthusiastic nuzzle.");
      print("HYACINE> Check-up time! Hold still for two seconds—Little Ica's watching too!", "pink");
      notes.forEach((note) => print(`  + ${note}`));
      print("(A tiny, impossibly round pegasus bumps its nose happily against your cursor.)", "dim");
      found("hyacine");
    },
    cerydra() {
      const n = cmdHistory.length;
      const at = PIECES.reduce((best, piece, i) => (n >= piece[0] ? i : best), 0);
      const next = PIECES[at + 1];
      print("CERYDRA> Flamebearer, tyrant, empress, Imperator—pick whichever title doesn't make your knees shake.", "gold");
      print((n === 1 ? `CERYDRA> ${n} move on my board. That earns you the rank of ${PIECES[at][1]}. ${PIECES[at][2]}` : `CERYDRA> ${n} moves on my board. That earns you the rank of ${PIECES[at][1]}. ${PIECES[at][2]}`));
      print(next ? `CERYDRA> ${next[0] - n} more, and perhaps I'll consider promoting you.` : "CERYDRA> Nothing stands higher than a queen on this board. Except me.");
      print("(A chess piece clicks softly against marble. Even the monarch plays by her own law.)", "dim");
      found("cerydra");
    },
    hysilens() {
      print("♪ Twin blades draw across one another like bow and string—an ocean elegy swells through the terminal.", "blue");
      print(foundEggs.has("cerydra")
        ? "HYSILENS> Knight Commander Hysilens, reporting. Her Majesty's terminal stands unbreached."
        : "HYSILENS> Knight Commander Hysilens. Have you seen the Imperator? Call `cerydra` if she passed this way.");
      print("(Salt air and faint violin resonance linger long after the last chord fades, the sweet fragance of the sea reaches you...)", "dim");
      found("hysilens");
    },
    evernight() {
      const h = new Date().getHours();
      const night = h >= 19 || h < 6;
      print("EVERNIGHT> The umbrella? Simple—it photographs well. Don't overthink it.", "red");
      print(night
        ? "It's night on your side of the glass. She clicks the umbrella shut and lingers a while."
        : "Bright daylight on your clock. She tilts the umbrella lower and watches from its shadow.");
      print("A translucent little jellyfish drifts behind her shoulder. Evey looks harmless—right up until you look closer.");
      print("(A familiar smile wearing all the wrong colours.)", "dim");
      found("evernight");
    },
    danheng() {
      print("Dan Heng plants the butt of his spear once. The tremor under the terminal dies instantly.");
      print("DAN HENG> I maintain the Express Data Bank. Honestly, your archive is cleaner than most.");
      print(`DAN HENG> ...Have you seen March?. Logged: ${projects.length} records, ${foundEggs.size} secrets.`);
      print("(Steady as stone—some things refuse to crumble, no matter how the world shakes.)", "dim");
      found("danheng");
    },
    heirs() {
      const met = HEIRS.filter(([id]) => foundEggs.has(id)).length;
      print("Roll call of the Chrysos Heirs:");
      HEIRS.forEach(([id, name, flame]) => print(`  ${foundEggs.has(id) ? "✦" : "·"} ${(foundEggs.has(id) ? name : "· · ·").padEnd(11)} ${flame}`, foundEggs.has(id) ? "art" : "art dim"));
      print(met === HEIRS.length ? "Twelve voices, twelve Coreflames, all accounted for. Era Nova is right within reach." : `${met} of ${HEIRS.length} have answered your call. The rest are still waiting somewhere in this terminal.`, met === HEIRS.length ? "gold" : undefined);
      found("heirs");
    },

    /* ----- Code Geass ----- */
    geass(arg) {
      const order = arg.trim();
      if (!order) return print("A Geass requires a command. Usage: `geass <command>`", "dim");
      if (/^(geass|obey|command)\b/i.test(order)) return print("Nice try—a Geass can't override itself.", "dim");
      if (geassUsed) {
        print("Geass only works once per target. This terminal remembers.", "dim");
        return found("geass");
      }
      geassUsed = true;
      print(`LELOUCH> Lelouch vi Britannia commands you: ${order}!`, "red");
      print("...Yes, Your Highness!");
      found("geass");
      shaftFlash("命", "令");
      exec(order);
    },
    zero() {
      print("The violet visor clicks into place. From here on, miracles are your responsibility.");
      print("(The Black Knights await your signal.)", "dim");
      sosPrompt.textContent = "ZERO>";
      setTimeout(() => { sosPrompt.textContent = basePrompt(); }, 6000);
      found("zero");
    },
    pizza() {
      print("C.C.> Extra cheese. Put it on your tab—you owe me that much, accomplice.");
      print("(She keeps the Cheese-kun plush. You keep the credit card bill.)", "dim");
      found("pizza");
    },
    orange() {
      print("JEREMIAH> Orange?! Hmph—then let \"Orange\" stand as the name of my undying loyalty!", "err");
      found("orange");
    },
    live() {
      liveOrder = true;
      print("LELOUCH> Live!", "red");
      print("(Go ahead—try typing `exit` now.)", "dim");
    },
    chess() {
      print("  ♜ ♞ ♝ ♛ ♚ ♝ ♞ ♜", "art");
      print("LELOUCH> If the king doesn't lead, how can he expect his subordinates to follow?");
      print("(The black king steps straight into the center.)", "dim");
      found("chess");
    },
    hail(arg) {
      const who = /lelouch/i.test(arg) ? "Lelouch" : "Britannia";
      for (let i = 0; i < 3; i++) print(`ALL HAIL ${who}!`, "gold");
      found("hail");
    },
    requiem() {
      sosLog.textContent = "";
      alarms = 0;
      print("Zero Requiem.", "red");
      print("Every sin in this log gathers onto a single line—and vanishes cleanly with it.");
      print("(Somewhere down a quiet country road, a hay cart rolls lazily onward.)", "dim");
      found("requiem");
    },
    spin() {
      print("SUZAKU> Hyaaah! (A gravity-defying spinning heel kick slams straight into the layout.)");
      found("spin");
      if (!motionOn()) return;
      const stage = [document.querySelector("main"), sosTerm];
      root.style.overflowX = "hidden";
      stage.forEach((el) => {
        el.style.transition = "transform 0.9s cubic-bezier(0.3, 0.1, 0.2, 1)";
        el.style.transform = "rotate(360deg)";
      });
      setTimeout(() => {
        stage.forEach((el) => {
          el.style.transition = "";
          el.style.transform = "";
        });
        root.style.overflowX = "";
      }, 1000);
    },
    arthur() {
      print("A stray cat bolts past wearing Zero's helmet, half of Ashford Academy sprinting behind it.");
      print("(Arthur. Naturally, he stops just long enough to chomp Suzaku's hand.)", "dim");
      found("arthur");
    },
    crane() {
      const n = (Number(store.get("vvkami-cranes")) || 0) + 1;
      store.set("vvkami-cranes", String(n));
      print(`Paper crane #${n} of 1,000, creases sharp and neat.`);
      print("(Fold a thousand for a kinder world. Nunnally's already laps ahead of you.)", "dim");
      found("crane");
    },
    guren() {
      print("KALLEN> Radiant Wave Surger—full output!", "red");
      print("  ▓▓▓▓▓▓▓▓▓▓▒▒▒░░", "red");
      found("guren");
      shaftFlash("紅", "蓮");
    },

    /* ----- Honkai: Star Rail, Penacony ----- */
    dream() {
      dreaming = true;
      [document.querySelector("main"), sosTerm].forEach((el) => {
        el.style.transition = "filter 1.2s ease";
        el.style.filter = "hue-rotate(-32deg) saturate(1.4) brightness(1.06)";
      });
      print("You sink back into the Dreampool. The room blurs, and the colours come back slightly sweeter than real life. Welcome the Golden Hour, lucky guest.");
      print("(Sweet dreams. Type `wake` whenever you're ready to leave.)", "dim");
      found("dream");
    },
    sunday() {
      asked = true;
      print("SUNDAY> Why does life slumber?");
      print("(He will wait. The answer is one word.)", "dim");
    },
    wake() {
      if (asked) {
        asked = false;
        print("Because one day, we will wake up from our dreams.");
        found("slumber");
      }
      if (dreaming) {
        dreaming = false;
        document.querySelector("main").style.filter = "";
        sosTerm.style.filter = "";
        print("(You surface from the Dreampool. The harsh light's back—and it's yours.)", "dim");
      } else if (!foundEggs.has("slumber")) {
        print("(You're already awake. Probably.)", "dim");
      }
    },
    clockie() {
      print("CLOCKIE> Tick-tock! Wanna know what time it is? It's fun o'clock!");
      print((pick(["(He cranks your Emoticon Dial straight to Joy. You can laugh like a foul now!)", "(He cranks your Emoticon Dial straight to Anger. Why so serious?)", "(He cranks your Emoticon Dial straight to Sorrow. Such sadness, the Mourning Actors are calling, go pick it up.)", "(He cranks your Emoticon Dial straight to Calm. What a peaceful and uneventful day.)"])), "dim");
      found("clockie");
    },
    goldenhour() {
      const now = new Date();
      print(`Your clock reads ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}.`);
      print("Here in the Golden Hour, it's 11:59 PM—and everyone keeps dreaming~", "gold");
      found("goldenhour");
    },
    button() {
      hasButton = true;
      print("SPARKLE> Ta-da! Little souvenir for you~ Whatever you do, definitely don't press it, okay?");
      print("(It's a big, shiny, unbearably red button.)", "dim");
    },
    press() {
      if (!hasButton) return print("Press what? Your hands are empty.", "dim");
      hasButton = false;
      print("...Boom?");
      print("Confetti. Literally just confetti. Somewhere in the dark, Sparkle is losing it.", "gold");
      found("button");
      sky.shower();
    },
    allin() {
      const stake = coins();
      print("AVENTURINE> Bust... or maybe I'll take it all! What do you say, friend?");
      if (!stake) {
        addCoins(1);
        print("(Pockets empty? He flicks a single chip across the table anyway—on the house.)", "dim");
      } else if (Math.random() < 0.5) {
        addCoins(stake);
        print(`ALL IN! Every chip slides back doubled: ${coins()} Pixcoin.`, "gold");
      } else {
        addCoins(-stake);
        print("ALL IN! ...Cleaned out. Every last coin. He's still grinning.", "err");
      }
      found("allin");
    },
    boothill() {
      print("BOOTHILL> Well, fudge me sideways! What the fork is wrong with this muddle-fudging terminal?!");
      print("(Gotta thank Elias Salas for this motherfudging dialect...)", "dim");
      found("boothill");
    },
    acheron() {
      print("ACHERON> ...Have we met before? Forgive me—things slip away so easily.");
      print("(She gives a quiet nod of thanks, then walks off to an alley without exit...)", "dim");
      found("acheron");
      shaftFlash("虚", "無");
    },
    firefly() {
      print("A lone green firefly drifts onto your prompt and rests there a moment.");
      print("(Far above the dreamscape, a little firefly is burning to ashes...)", "dim");
      found("firefly");
    },
    ratio() {
      print("DR. RATIO> Zero points. Utterly mediocre.", "err");
      print(["     __", "   <(o )___", "    ( ._> /", "     `---'"].join("\n"), "art");
      print("(A piece of chalk nails your forehead before you can blink. I wonder, where did this rubber duck come from?)", "dim");
      found("ratio");
    },
    soulglad() {
      print("GALLAGHER> One SoulGlad, ice cold. Catch. (The glass stops dead against your palm.)");
      print("(Sweet, fizzy—and best not to ask what's in the bottle under the counter.)", "dim");
      found("soulglad");
    },
    robin() {
      print("♪ Robin's voice fills the terminal—even the cursor sways in time.", "pink");
      print("(Welcome to my world! You don't need lyrics printed to hear the chorus~)", "dim");
      sosPrompt.textContent = "♪>";
      setTimeout(() => { sosPrompt.textContent = basePrompt(); }, 4000);
      found("robin");
    },
    origami() {
      print(["    __", "  <(· )__", "   (  ⌄ /", "    ‾‾‾"].join("\n"), "art");
      print("Tweet-tweet!");
      print("(A very opinionated paper bird. Tug a few more and it'll fill like farming Penacony all over again...)", "dim");
      found("origami");
    },

    /* ----- Honkai: Star Rail, Planarcadia ----- */
    coin() {
      print(`Pixcoin: ${coins()}`, "gold");
      print("(Three on the house, plus one per secret cracked. The arcade cabinets are already blinking at you.)", "dim");
      found("coin");
    },
    arcade() {
      if (!coins()) {
        print("INSERT COIN", "err");
        print("(Out of Pixcoin. Go crack another secret to earn a fresh token.)", "dim");
        return found("arcade");
      }
      addCoins(-1);
      const reel = [0, 0, 0].map(() => pick(["✦", "♪", "◯", "▲"]));
      const same = new Set(reel).size;
      print(`  [ ${reel.join(" | ")} ]`, "art");
      if (same === 1) {
        addCoins(10);
        print("JACKPOT! Ten shiny Pixcoin rattle into the tray!", "gold");
        sky.shower();
      } else if (same === 2) {
        addCoins(1);
        print("Two of a kind—your coin clinks right back out.");
      } else {
        print("Total bust. The cabinet chuckles, and somewhere in the cosmos Aha claps.", "dim");
      }
      print(`Pixcoin: ${coins()}`, "dim");
      found("arcade");
    },
    phantasmoon() {
      const m = moonNow();
      const days = (14.765 - m.age + 29.530588853) % 29.530588853;
      print(m.phase === 4 ? "Full moon overhead—the Phantasmoon Games are open tonight!" : `Tonight's sky: ${MOON_NAMES[m.phase].toLowerCase()}. Next full moon in ${Math.max(1, Math.round(days))} days.`);
      print("(Beats waiting fifteen years for the real show.)", "dim");
      found("phantasmoon");
    },
    instant() {
      const turn = pick(["kuru", "pompom", "trashcan", "tilt", "koma", "teddie", "arthur", "pizza", "snake", "donut", "catbox", "clockie"]);
      print("AHA INSTANT!", "gold");
      print(`(Aha hijacks your turn and blows it on ${turn}.)`, "dim");
      found("instant");
      exec(turn);
    },
    mask() {
      masked = !masked;
      sosPrompt.textContent = basePrompt();
      print(masked ? "You slip the Fool's mask on. Who's at the keyboard now? Nobody knows." : "You pull the mask off. Back to plain old you.");
      if (masked) print("(Go ahead—ask `whoami`.)", "dim");
    },
    mourning() {
      print("A Mourning Actor weeps with theatrical perfection in the corner of the screen.");
      print("(The more they cried, the harder I laughed. -A masked fool with no name)", "dim");
      found("mourning");
    },
    duomension() {
      const side = theme() === "paper" ? "Beaming" : "Grieving";
      print(`Duomension City. You're standing on the ${side} side tonight.`);
      print("(Hit `theme` to slip across to the other half.)", "dim");
      found("duomension");
    },
    imagenae() {
      print("A flat illustration peels off the screen and takes a breath—shaped like whatever you wanted most.");
      print(`(Right now, that happens to be ${pick(projects).name}.)`, "dim");
      found("imagenae");
    },
    tavern() {
      print("World's End Tavern. Drinks are on the house—if your punchline actually lands.");
      print(
        pick([
          "“A static recompiler walks into a bar. Walks right back out as the exact same bar on a different CPU.”",
          "“Why didn't the emulator cross the road? Too busy pretending to *be* the road.”",
          "“Rebuilt a game function for function—and kept every original bug. Those are load-bearing.”",
        ])
      );
      print("(Crickets. Pay up.)", "dim");
      found("tavern");
    },

    /* ----- Mahou Shoujo ni Akogarete ----- */
    transmagia() {
      baiserOn = !baiserOn;
      sosTerm.classList.toggle("baiser", baiserOn);
      sosPrompt.textContent = basePrompt();
      if (baiserOn) {
        print("Trans Magia!", "gold");
        print("Utena Hiiragi vanishes in a burst of black stars—Magia Baiser owns this terminal now.");
        print("(Monochrome fits her like a glove. Type `transmagia` again to change back.)", "dim");
        shaftFlash("変", "身");
      } else {
        print("UTENA> H-huh?! W-what was I just typing?! Please forget you saw any of that!");
      }
      found("transmagia");
    },
    akogare() {
      print(`UTENA> ${pick(projects).name} is just so cool... no matter how ancient the hardware is, it keeps shining so brightly...!`, "pink");
      found("akogare");
    },
    whip() {
      print(`*CRACK!* Magia Baiser taps ${pick(projects).name} with Frusta Dominazione.`);
      print("Two gleaming eyes pop open on the repo; it snaps to attention, awaiting orders.");
      print("(Might want to slide your keyboard out of range before it sprouts legs too.)", "dim");
      found("whip");
    },
    venalita() {
      print("VENALITA> してみるかい？ 変身。");
      print("VENALITA> You've got real talent for villainy, kid. Congrats—you're hired!");
      print("(A little black mascot wagging a cross-tipped tail. Saying no never works.)", "dim");
      found("venalita");
    },
    tresmagia(arg, who) {
      if (who === "magenta") {
        print("MAGENTA> Leave it to me! Everyone's going home with a smile today!", "pink");
        print("(Pink light washes cleanly across the prompt—warm, earnest, and unshakable.)", "dim");
      } else if (who === "azure") {
        print("AZURE> Enormita... your mischief ends right here.", "blue");
        print("(Frost crystallizes along the borders as a blade of clear water snaps to ice.)", "dim");
      } else if (who === "sulfur") {
        print("SULFUR> 許さへんで！", "gold");
        print("(Heavy golden gauntlets crack together with furious Kansai energy.)", "dim");
      } else {
        print("Magia Magenta!", "pink");
        print("Magia Azure!", "blue");
        print("Magia Sulfur!", "gold");
        print("Tres Magia—on the scene!");
        print("(Behind the nearest lamp post, someone is scribbling frantic notes \"strictly for villain intel.\")", "dim");
      }
      found("tresmagia");
    },
    leopard() {
      print("LEOPARDE> うてなちゃん好き好き～！ Look, look! I brought the really big bazooka this time!");
      print("KA-BOOM!!", "err");
      print("(Smoke clears. Kiwi is beaming proudly amidst the rubble.)", "dim");
      found("leopard");
    },
    alice() {
      print("NERO ALICE> ...");
      print("(Without a word, Korisu gently places a tiny doll right beside your cursor.)", "dim");
      print("The walls close in until the entire terminal feels toy-sized. Welcome to her dollhouse.");
      found("alice");
    },
    locomusica() {
      print("LOCO MUSICA> HEY EVERYBODY!! LISTEN TO MY SONG!!", "pink");
      print("(The windows shatter instantly. She can't function with her clothes on.)", "dim");
      found("locomusica");
    },
    enormita() {
      const stars = rankOf(foundEggs.size / EGGS.length, [0, 0.05, 0.25, 0.5, 0.9]);
      print(`ENORMITA PERSONNEL DOSSIER · ${["No-Star", "One-Star", "Two-Star", "Three-Star", "Four-Star"][stars]}`);
      print(`  ${"✦".repeat(stars)}${"✧".repeat(4 - stars)}  ${foundEggs.size} glorious misdeeds logged`, "gold");
      print(stars === 4 ? "Four whole stars, Impressive." : "Enormita promotes on results. Crack more secrets to earn your next star.", "dim");
      found("enormita");
    },
    merch() {
      print(`Tres Magia merch currently crammed onto Utena's shelf: ${foundEggs.size * 3 + 7} pieces.`);
      print("(She insists it's \"just a casual little collection.\" Don't open the closet.)", "dim");
      found("merch");
    },
    yogumo() {
      if (!baiserOn) return print("Not in civilian clothes. Type `transmagia` first.", "dim");
      print("BAISER> La Verita—", "gold");
      print("夜蜘蛛の帳 · Veil of the Night Spider.");
      print("(Silk threads snap taut across the glass—you were inside her web from the very first command.)", "dim");
      found("yogumo");
      shaftFlash("真", "化");
    },
    verita() {
      print("La Verita — the heart's unfiltered form:");
      print("  Leopard         Strong As Fuck State       レオパルトクソつよステイト");
      print("  Magia Baiser    Night Spider's Web         夜蜘蛛の帳");
      print("  Lord Enorme     Imitatio                   イミタチオ");
      print("  Magia Azure     The Verglas Maiden         薄氷巫女", "blue");
      print("  Magia Sulfur    Bliz Engel                 電撃天使", "gold");
      print("  Magia Magenta   Aerial Grace               エリアルグレイス", "pink");
      print("  Magia Magenta   Fallen Medic               フォールンメディック", "red");
      print("  Magia Cream    Poison Sucré                ポアゾンシュクレ");
      print("  Magia Rose     Esmerelda                   エスメラルダ");
      found("verita");
    },
    giveup() {
      print("BAISER> Fufu... an evil organization never knows when to quit. That's what makes the magical girls shine so bright!");
      print("(She sounds genuinely encouraging. Somehow that makes it way more terrifying.)", "dim");
      found("giveup");
    },
    majiyabe() {
      print("Magia Baiser... say it fast: maji yabē ze! (マジヤベーゼ)");
      print("(\"So fucking messed up\" Describes her perfectly)", "dim");
      found("majiyabe");
    },
    lord() {
      print("Lord Enorme—four glittering stars, a big empty throne, and a suspiciously new magical girl that doesn't like being touched in the ass...");
      print("(She was the leader of Enormita, until a \"two-star\" fangirl made her stars fall.)", "dim");
      found("lord");
    },
    starfall() {
      print("BAISER> ひとつ、ふたつ、みっつ、よっつ。");
      print("BAISER> 決めた、あの星は堕とす。」", "gold");
      print("(“One, two, three, four. I've decided. I'll make those stars... Fall~”)", "dim");
      print("(Right at the top of this page—and the exact line TruEKami chose to remember.)", "dim");
      found("starfall");
      sky.shower();
    },
    gigant() {
      print("SISTER GIGANT> Ara ara~ (She towers taller and taller until the viewport groans at the seams.)");
      print("(Big mood. Literally.)", "dim");
      found("gigant");
    },
    leberblume() {
      if (theme() === "paper") {
        print("LEBERBLUME> Ugh, way too bright in here. No shadows, no deal.");
        print("(Hit `theme` to cut the lights if you want her out.)", "dim");
      } else {
        print("LEBERBLUME> ...Boo. Right behind you.");
        print("(Fastest hands in Enormita—just don't flip the light switch.)", "dim");
      }
      found("leberblume");
    },
    voixforte() {
      print("LOCO MUSICA> ずっきゅんばっきゅん!!", "pink");
      print("Voix Forte blasts through the speakers—car-sized musical notes, every single one aggressively off-key.");
      found("voixforte");
    },
    deadlybomber() {
      print("LEOPARDE> DEADLY BOMBER!!", "err");
      print("Every last explosive she's carrying detonates at point-blank range—taking herself right along with the blast.");
      found("deadlybomber");
    },
    gunpla() {
      print("Kiwi broke one of Korisu's prized dolls—and showed up the next day clutching an unbuilt Gunpla kit as a peace offering.");
      print("(She accepte the apology, though Kiwi had to play with her for hours after that...)", "dim");
      found("gunpla");
    },
    roboko() {
      print("ROBOKO> PROTECT KORISU. PROTECT KORISU. PROTECT KORISU.");
      print("(What happens when you mix Nero Alice's dollhouse with Baiser's riding crop: instant mechanical big sister.)", "dim");
      found("roboko");
    },
    vatz() {
      print("VATZ> Tres Magia, trouble! Enormita's causing a scene again!");
      print("(Fluffy white fur, heart-tipped tail—same species as Venalita, totally different PR team.)", "dim");
      found("vatz");
    },
    otaku() {
      print("厄介オタク");
      print("(“Certified problem fan.” Utena nods solemnly and goes straight back to her Magenta scrapbook.)", "dim");
      found("otaku");
    },
    mahoako() {
      print("魔法少女にあこがれて · まほあこ", "gold");
      print("Gushing over Magical Girls—where the biggest magical-girl fan in town ends up running the villains.");
      print("(Three GPU renderers in this archive carry her name. You know why.)", "dim");
      found("mahoako");
    },

    /* ----- KonoSuba ----- */
    explosion() {
      if (explodedToday()) {
        print("MEGUMIN> Hngh... I already unleashed today's Explosion... leave me here in my glorious crater...");
        print("(One cast a day, zero regrets. Come back tomorrow—or type `carry` to haul her home.)", "dim");
        return found("explosion");
      }
      store.set("vvkami-explosion", new Date().toDateString());
      print("(Megumin plants her staff, flips her eyepatch dramatically, and launches into an unreasonably long chant...)", "dim");
      print("EXPLOSION!!", "red");
      print("Smoking crater where your scrollback used to be. Megumin hits the dirt face-first, beaming with pride.");
      print("(Completely out of mana. Guess who's carrying her back down the hill?)", "dim");
      found("explosion");
    },
    carry() {
      if (!explodedToday()) return print("Nobody's flat on the ground yet—she's still got today's Explosion loaded.", "dim");
      print("Kazuma sighs, hoists Megumin onto his back, and starts the long trudge down the hill.");
      print("MEGUMIN> Today's was a masterpiece, wasn't it? You felt that shockwave in your teeth!");
      print("(He grumbles the entire walk home—and still shows up every single day.)", "dim");
      found("carry");
    },
    score() {
      if (!explodedToday()) return print("Can't score thin air—fire off `explosion` first.", "dim");
      const pts = 70 + Math.floor(Math.random() * 31);
      const note = pts >= 95 ? "Shockwave rattled my fillings half a beat after the flash. Chef's kiss." : pts >= 85 ? "Solid heat, crisp mushroom cloud, great aftertaste in the air." : "Plenty loud, sure, but the rumble fizzled out too quick.";
      print(`KAZUMA> Hmm... ${pts} points. ${note}`);
      print(pts >= 85 ? "KAZUMA> ナイス爆裂！" : "KAZUMA> ...Eh, still—ナイス爆裂。", "gold");
      print("MEGUMIN> ナイス爆裂！", "red");
      print("(He never asked to become a certified explosion sommelier, yet here we are.)", "dim");
      found("score");
    },
    walk() {
      const n = (Number(store.get("vvkami-walks")) || 0) + 1;
      store.set("vvkami-walks", String(n));
      print(`Daily Explosion walk #${n}.`);
      print("Same hillside, same lone spell, same two idiots trekking back at sunset.");
      print(n >= 5 ? "(Let's be real—it's a date but both of them are too afraid to say it~)" : "(Kazuma still swears he only tags along out of boredom)", "dim");
      found("walk");
    },
    confess() {
      print("MEGUMIN> I like you—the you who always complains about this and that, yet still ends up helping everyone; the you who is actually kind, even though you can't be honest about it. I even like this side of you right now, where you end up playing the fool when it really counts. You aren't very cool, and you can't pull it together at the crucial moment—I really like that part of you.");
      print("KAZUMA> ...I think I like you too, Megumin!");
      found("confess");
    },
    morethanfriends() {
      print("More than friends. Less than lovers.");
      found("morethanfriends");
    },
    wagana() {
      const p = pick(projects).name;
      print(`我が名は ${PROFILE.displayName || "TruEKami"}！`, "red");
      print(
        `${pick(["Recompiler of forgotten handhelds", "Foremost archivist of the Crimson Demon Clan", "Sovereign of the SOS Terminal"])}, and ${pick([`the one who will finish ${p}`, "the one who makes the stars fall", `sworn master of ${p}`])}!`
      );
      print("(Dramatic cape swoosh and glowing red eyes are strictly mandatory.)", "dim");
      found("wagana");
    },
    kazuma() {
      print("KAZUMA> はい、カズマです。");
      print("(Yes, Kazuma speaking. Luck: broken. Everything else: aggressively average.)", "dim");
      found("kazuma");
    },
    steal() {
      const takesCoin = coins() > 0 && Math.random() < 0.6;
      print("KAZUMA> STEAL!!", "gold");
      if (takesCoin) {
        addCoins(-1);
        print(`Snatched one Pixcoin right out of your pocket! Remaining: ${coins()}.`);
      } else {
        sosPrompt.textContent = basePrompt().replace(">", " ");
        setTimeout(() => { sosPrompt.textContent = basePrompt(); }, 4000);
        print("He swiped the `>` right off your prompt! (...Alright, fine, he's tossing it back.)");
      }
      print("(You are lucky that you are not a girl, or he'd have stolen something else)", "dim");
      found("steal");
    },
    aqua() {
      const tab = (Number(store.get("vvkami-tab")) || 0) + 1;
      store.set("vvkami-tab", String(tab));
      print("AQUA> Kazumaaa! Kazuma-saaan! The guild's trying to make me pay for the flood agaaain!");
      print(`(Guild tab: ${(tab * 300000).toLocaleString("en-US")} eris and climbing. At least her tears purified your keyboard.)`, "dim");
      found("aqua");
    },
    partytrick() {
      print("AQUA> Ta-daaa! Nature's Beauty!");
      print("Twin fans flick open—a glittering ribbon of water arcs effortlessly through the air. Annoyingly gorgeous.");
      print("(Don't offer her eris for it. Party tricks are sacred art.)", "dim");
      found("partytrick");
    },
    darkness(arg, lalatina) {
      if (lalatina) {
        print("DARKNESS> D-don't call me *Lalatina*!", "err");
        print("(Dustiness Ford Lalatina—bright red to the ears.)", "dim");
      } else {
        print("Darkness winds up with a mighty heroic roar and swings her greatsword at the prompt!");
        print("Complete whiff. The prompt wasn't even moving.");
        print("(Kazuma is laughing at her...And...She's? Enjoying it? What is wrong with this girl.)", "dim");
      }
      found("darkness");
    },
    toad() {
      print("A Giant Toad blinks lazily at the terminal... then locks eyes directly with Aqua.");
      print("(Kazuma-saaan! Megumiiin! Darknes! Heeeelp! She cries out... Another long day in this wonderful world.)", "dim");
      found("toad");
    },
    cabbages() {
      print("EMERGENCY QUEST! Thousands of furious cabbages are dive-bombing the terminal!");
      print("(10,000 eris a head if you catch one—watch out for the lettuce decoys.)", "dim");
      found("cabbages");
    },
    tractor() {
      print("It wasn't a speeding truck. It was a farm tractor crawling at walking pace—and it wasn't even going to hit her.");
      print("(Cause of death: sheer shock. Hilarous...)", "dim");
      found("tractor");
    },
    blessing() {
      print("God's blessing on this wonderful world!", "gold");
      print("(この素晴らしい世界に祝福を！ Thumbs up—ignore the goddess sobbing in the background.)", "dim");
      found("blessing");
      sky.shower();
    },
    vanir() {
      print("VANIR> Fuhahaha! Moi's all-seeing eyes pierce your very soul—thou typed this expecting treasure, yes?");
      print("VANIR> Ah, that exquisite, tangy flavour of disappointment... truly moi's favourite delicacy!");
      found("vanir");
    },
    yunyun() {
      print("YUNYUN> I-I'm Yunyun, your destined rival! ...Um, while you're here, wanna play a board game?");
      print("(She already set up both sides of the board. Again.)", "dim");
      found("yunyun");
    },
    verdia() {
      const n = Number(store.get("vvkami-walks")) || 0;
      print("VERDIA> WHICH LUNATIC KEEPS SHELLING MY CASTLE WITH EXPLOSION MAGIC EVERY SINGLE DAY?!", "err");
      print(n ? (n === 1 ? `(${n} explosion walk logged. Honestly, the Dullahan has a pretty solid case.)` : `(${n} explosion walks logged. Honestly, the Dullahan has a pretty solid case.)`) : "(Even a Demon King's general deserves a little peace and quiet.)", "dim");
      found("verdia");
    },
    chomusuke() {
      print("CHOMUSUKE> Nyaa~");
      print("(A tiny winged black cat purring innocently on your keyboard. Totally just a normal cat. Definitely.)", "dim");
      found("chomusuke");
    },

    /* ----- Re:Zero ----- */
    returnbydeath() {
      const n = (Number(store.get("vvkami-deaths")) || 0) + 1;
      store.set("vvkami-deaths", String(n));
      sosLog.textContent = "";
      alarms = 0;
      print("You gasp awake in front of the fruit stand. Kadomon's grinning, tossing a shiny appa into your palm.");
      print(`(Return by Death, loop #${n}. The log's wiped clean—and nobody remembers what just happened except you.)`, "dim");
      found("returnbydeath");
    },
    tell() {
      print("You open your mouth to say *\"I can Return by—\"*");
      print("The world bleeds to silence. An unseen shadow hand clenches tight around your heart.", "err");
      print("(The Witch's scent lingers. The terminal didn't hear a single word.)", "dim");
      found("tell");
    },
    rem() {
      const row = print("REM> Because Subaru-kun is Rem's hero!", "blue");
      // the name does not stay in the log
      setTimeout(() => {
        row.textContent = "…";
        row.className = "dim";
      }, 1700);
      print("EMILIA> ...Who's Rem?");
      print("(Gluttony already swallowed the name. Give it a second—the log will forget her too.)", "dim");
      found("rem");
    },
    fromzero() {
      print("SUBARU> I love Emilia.");
      print("REM> ...I know. So let's start right here. From one—no, from zero!", "blue");
      print("(Episode 18. Still hurts. Still hits.)", "dim");
      found("fromzero");
    },
    emilia() {
      print("E・M・T!!", "gold");
      print("SUBARU> Emilia-tan Maji Tenshi!");
      print("(Wait until she hears him say it out loud—again.)", "dim");
      found("emilia");
    },
    puck() {
      const h = new Date().getHours();
      if (h >= 9 && h < 17) {
        print("PUCK> Yo! Lucky you—caught me right during office hours!");
        print("(Nine to five sharp. Even a Great Spirit respects work-life balance.)", "dim");
      } else {
        print("Puck is curled up fast asleep inside his crystal.");
        print("(Strictly 9:00 to 17:00—try knocking again in daylight.)", "dim");
      }
      found("puck");
    },
    door() {
      doors += 1;
      if (Math.random() < 0.25 || doors >= 6) {
        const tries = doors;
        doors = 0;
        print("The door swings open onto impossible towers of bookshelves stretching into dim gold light.");
        print(`BEATRICE> Hmph—try #${tries}, I suppose. Don't just stand there letting a draft in, in fact!`);
        return found("door");
      }
      print(`You yank the door open. ${pick(["A broom cupboard.", "A guest bedroom, very tidy.", "The bath. Empty, thankfully.", "A corridor exactly like the last one.", "The kitchen. Something is boiling over."])}`);
      print("(Wrong door—Door Crossing moved the Forbidden Library again. Keep trying.)", "dim");
    },
    ram() {
      print("RAM> Hah.");
      print("RAM> Honestly, Barusu—you're blocking the terminal, the hallway, and my eyesight.");
      found("ram");
    },
    sloth() {
      print("PETELGEUSE> My brain... *trembles!!*", "err");
      print(
        foundEggs.size >= EGGS.length / 2
          ? `PETELGEUSE> ${foundEggs.size} secrets?! Such DILIGENCE! Such overwhelming LOVE!!`
          : `PETELGEUSE> Only ${foundEggs.size} secrets?! How utterly... *SLOTHFUL!*`
      );
      found("sloth");
    },
    whale() {
      const lines = [...sosLog.children].filter((row) => !row.hasAttribute("aria-hidden"));
      print("Cold white mist swallows the terminal. Something impossibly huge drifts overhead, humming like a bell.");
      const victim = lines.length ? pick(lines) : null;
      if (victim) {
        if (fxOn()) victim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1100, fill: "forwards" }).onfinish = () => victim.remove();
        else victim.remove();
      }
      print(victim ? "A line just vanished from your scrollback. You can't remember what it said—and neither can anyone else." : "Nothing left in here for the mist to erase.");
      print("(The fog clears. Funny—weren't you talking to someone a second ago?)", "dim");
      found("whale");
    },
    reinhard() {
      print("REINHARD> Sorry I'm late—leave the rest to me.", "gold");
      print("One effortless swing. The threat is gone. So is half the street.");
      print("(Divine Protection of Plot Convenience: now you know why the story keeps sending him out of town.)", "dim");
      found("reinhard");
    },
    roswaal() {
      print("ROSWAAL> Myyy, myyy~ What a delightful suuurprise to find you poking around heeere~");
      print("(Every sentence stretches out twice as long when he's hiding something—which is always.)", "dim");
      found("roswaal");
    },
    appa() {
      print("One gleaming red appa, fresh off Kadomon's cart.");
      print("(Call it a *ringa* or an *appa*—either way, you still don't have a single copper coin to pay for it.)", "dim");
      found("appa");
    },
    satella() {
      for (let i = 0; i < 4; i++) print("SATELLA> I love you. I love you. I love you.", "pink");
      print("(Shadows curl softly around your prompt—she whispered it far more times than that.)", "dim");
      found("satella");
    },
    echidna() {
      print("ECHIDNA> Welcome to my tea party! Come, sit—I brewed a fresh cup just for you.");
      print("(You know what this tea is made out of right? I won't judge, I'd gulp it down the same~)", "dim");
      found("echidna");
    },
    subaru() {
      print("SUBARU> Listen up! My name is Natsuki Subaru—broke, jobless, and completely shameless!");
      print("(He points dramatically at the ceiling while everyone in the room pretends not to know him.)", "dim");
      found("subaru");
    },
    otto() {
      print("OTTO> Wait, shh—I'm listening to the little bugs living inside this terminal...");
      print("OTTO> ...Huh. Apparently they're complaining about your bugs.");
      found("otto");
    },
    checkpoint() {
      const m = Math.floor((Date.now() - pageOpened) / 60000);
      print((m === 1 ? `Save point locked: ${m} minute ago, the exact second this page loaded.` : `Save point locked: ${m} minutes ago, the exact second this page loaded.`));
      print("(A shame that you can't pick the checkpoint yourself...)", "dim");
      found("checkpoint");
    },

    /* ----- Umineko ----- */
    seagulls() {
      print("うみねこのなく頃に", "gold");
      print("When the seagulls cry, none are left alive.");
      print("(Want to open the catbox natively on PC? Type `info catbox`.)", "dim");
      found("seagulls");
    },
    epitaph() {
      const n = ((Number(store.get("vvkami-twilight")) || 0) % 10) + 1;
      store.set("vvkami-twilight", String(n));
      print(`Twilight ${n} of 10.`, "gold");
      print(TWILIGHTS[n - 1]);
      print(
        n < 10
          ? "(The clock in the parlor strikes again.)"
          : "(Behold the sweetfish river running through my beloved hometown... the rest is yours to solve.)",
        "dim"
      );
      found("epitaph");
    },
    goldenland() {
      print("A single gold butterfly flutters across the glass—then a hundred more burst into bloom.", "gold");
      print("BEATRICE> Welcome to the Golden Land! Look around—every last one of them is waiting for you.");
      print("(Whether the gates open depends entirely on what you brought inside your heart.)", "dim");
      found("goldenland");
    },
    ingot() {
      if (store.get("vvkami-ingot")) {
        print("Still ten tons down in the VIP room—minus the one bar you already pocketed. Don't get greedy.");
      } else {
        store.set("vvkami-ingot", "1");
        addCoins(10);
        print("A heavy bar of solid gold, stamped cleanly with the One-Winged Eagle.", "gold");
        print(`The Planarcadia arcade weighs it and spits out 10 Pixcoin. Balance: ${coins()}.`);
      }
      print("(Ten tons waiting behind the epitaph—and somehow worth ten arcade tokens.)", "dim");
      found("ingot");
    },
    beatrice() {
      print("BEATRICE> Oh? You dare summon my name yourself? How delightful—it would've been dreadfully dull if you hadn't!");
      print("She taps her pipe against the frame, sending a lazy gold butterfly straight onto your cursor.");
      print("(A thousand years old, Endless, Golden, and visibly itching for a rematch.)", "dim");
      found("beatrice");
    },
    ahaha() {
      print(`BEATRICE> Ahaha${"ha".repeat(4 + Math.floor(Math.random() * 14))}!!`, "gold");
      print("(Admit it—you heard `ahaha.wav` echoing right inside your skull.)", "dim");
      found("ahaha");
    },
    useless() {
      print("BATTLER> It's useless! It's ALL useless!!", "blue");
      print("全然駄目だぜ！");
      print("(Index finger jabbed straight at the witch—zero surrender until the tenth twilight.)", "dim");
      found("useless");
    },
    flip() {
      print("BATTLER> Let's flip the chessboard over!");
      print("(Quit thinking from your side of the table—sit in the culprit's chair and see what they needed.)", "dim");
      found("flip");
    },
    closedroom() {
      room = 1;
      roomUsed = [];
      print("A study locked from the inside. Chain latched. The sole key resting quietly on the desk.");
      print("The door was locked! The windows were locked!", "red");
      print("BEATRICE> Obviously the work of a witch—unless you've got a human trick to fire back with `blue <your theory>`!");
    },
    devilsproof() {
      const left = EGGS.length - foundEggs.size;
      print(left ? `${left} secrets in this terminal are still hiding from you.` : "Every last secret in this terminal has been dragged into the light.");
      print(left ? "Go on—prove they don't exist! You can't, because failing to find a witch proves nothing at all." : "Look at that—not even the Devil's Proof can save them now.");
      print("(Beatrice leans back in her armchair, smirking behind her pipe.)", "dim");
      found("devilsproof");
    },
    withoutlove() {
      shaftFlash("愛", "視");
      print("愛がなければ視えない。", "gold");
      print("Without love, it cannot be seen.");
      print("(Everything inside the `catbox` comes down to those six words.)", "dim");
      found("withoutlove");
    },
    knox() {
      const [n, rule] = pick(KNOX);
      print(`DLANOR> Knox's ${n}. ${rule}`, "red");
      print("(Nine ironclad commandments of fair-play mystery.)", "dim");
      found("knox");
    },
    dlanor() {
      print("DLANOR> DIE THE DEATH! SENTENCE TO DEATH! GREAT EQUALIZER IS THE DEATH!", "red");
      print("The crimson Red Key slams down, followed in a flash by the cobalt Blue Key.");
      print("(DLANOR> ...Though if it is permitted, I would much rather remain your FRIEND.)", "dim");
      found("dlanor");
    },
    erika() {
      const n = [...sosLog.children].filter((row) => !row.hasAttribute("aria-hidden")).length;
      print("ERIKA> <Good> day, everyone! Furudo Erika, the detective, is on the scene!");
      print((n === 1 ? `*RIIIP!* She slaps a strip of duct tape straight across ${n} line of this log. Not a single pixel slips past her!` : `*RIIIP!* She slaps strips of duct tape across ${n} lines of this log. Not a single pixel slips past her!`));
      print("ERIKA> For Furudo Erika, this level of reasoning is child's play! What do you think, everyone?!");
      found("erika");
    },
    bernkastel() {
      const tries = 1 + Math.floor(Math.log(1 - Math.random()) / Math.log(1 - 1 / 2578));
      print(`BERNKASTEL> I sifted through ${tries.toLocaleString("en-US")} shards just to find the one where you actually uncovered every secret.`);
      print("BERNKASTEL> Found it, of course. As long as the odds aren't strictly zero, I *always* pull the miracle out.");
      print("(She stirs her plum tea without looking up, already bored of winning.)", "dim");
      found("bernkastel");
    },
    lambdadelta() {
      const n = cmdHistory.length;
      print("LAMBDADELTA> It's *CERTAIN*! One hundred percent, sugar-coated, ironclad CERTAIN!!", "pink");
      print((n === 1 ? `${n} command typed so far—keep grinding and you'll crack every last one! Hard work *never* betrays you!` : `${n} commands typed so far—keep grinding and you'll crack every last one! Hard work *never* betrays you!`));
      print("(Sweet as caramel, twice as dangerous, and definitely waving at Bern across the room.)", "dim");
      found("lambdadelta");
    },
    featherine() {
      const guess = mostTyped();
      print("FEATHERINE> Oh, do hurry along, child of man—I've already flipped ahead to the next page.");
      print(`FEATHERINE> You're about to type \`${guess}\`. Predictable, isn't it?`);
      print("(Your entire session is just another afternoon script to skim between sips of wine.)", "dim");
      found("featherine");
    },
    ange() {
      const y = new Date().getFullYear();
      print(`It's ${y} now—${y - 1986} long years since the boat never came back from Rokkenjima.`);
      print("ANGE> ...I'm still waiting. Come home already, Onii-chan.");
      print("(Twelve years waiting for a miracle, until she stood up and went to drag the truth out herself.)", "dim");
      found("ange");
    },
    maria() {
      print(`MARIA> ${Array.from({ length: 2 + Math.floor(Math.random() * 4) }, () => "Uu-!").join(" ")}`);
      print("MARIA> Beatrice *is* real! Maria knows she is! Kihihihihihi!");
      print("(She hugs her grimoire tight, grinning—not a flicker of doubt in her eyes.)", "dim");
      found("maria");
    },
    sakutarou() {
      print("SAKUTAROU> Uryu~!");
      print("(A tiny plush lion in a red scarf—and completely alive for as long as you refuse to stop believing.)", "dim");
      found("sakutarou");
    },
    stakes(arg, called) {
      const [name, sin, line] = STAKES[called === undefined ? new Date().getDay() : called];
      print("The Seven Stakes of Purgatory answer the call:");
      print(`  ${STAKES.map((st) => `${st[0]} · ${st[1]}`).join(window.innerWidth >= 1400 ? "   " : "\n  ")}`, "art");
      print((called === undefined ? `Today's stake: ${name} of ${sin}! ${line}` : `Summoned: ${name} of ${sin}! ${line}`), "red");
      print("(Seven proud sisters—and yes, they'll fight over who gets to pierce the prompt first.)", "dim");
      found("stakes");
    },
    chiester() {
      print("CHIESTER 410> Target locked, nihi~! Ready to tear 'em up?");
      print("CHIESTER 45> W-wind speed, elevation, curvature calculated—f-firing!!");
      print("A golden laser-bow bolt curves around three corners and pins your prompt dead-center.", "gold");
      print("(Chiester Sisters Corps, reporting—100% accuracy, zero mercy.)", "dim");
      found("chiester");
    },
    ronove() {
      print("RONOVE> Pukukuku... Fresh black tea and warm cookies, Milord—just as you were about to ask.");
      print("(He bows impeccably. He's absolutely laughing at you behind that polite smile.)", "dim");
      found("ronove");
    },
    gaap() {
      const lines = [...sosLog.children].filter((row) => !row.hasAttribute("aria-hidden"));
      const victim = lines.length ? pick(lines) : null;
      print("GAAP> Oops—going down~!");
      if (victim) {
        print("A dark rift yawns beneath an old line and dumps it right at your feet:");
        sosLog.appendChild(victim);
      } else {
        print("Nothing in the log to drop through a rift yet—lucky you!");
      }
      print("(She winks and steps sideways into thin air before Riiche can scold her.)", "dim");
      found("gaap");
    },
    mackerel() {
      print("KUMASAWA> Ohohoho! My poor back is acting up again—must be all that mackerel!");
      print("(Mackerel causes it, mackerel cures it, mackerel explains it. In Mackerel we believe!)", "dim");
      found("mackerel");
    },
    furniture() {
      print("KANON> ...I'm just furniture.");
      print("JESSICA> Hey! Stop calling yourself that!");
      print("(家具. One word—and eight whole episodes fighting to prove it wrong.)", "dim");
      found("furniture");
    },
    kinzo() {
      print(`KINZO> OH, BEATR${"I".repeat(6 + Math.floor(Math.random() * 12))}CE!!`, "err");
      print("(He'd throw all ten tons of gold straight into the sea just to see her smile one more time.)", "dim");
      found("kinzo");
    },
    rokkenjima() {
      const now = new Date();
      const on = now.getMonth() === 9 && (now.getDate() === 4 || now.getDate() === 5);
      let next = new Date(now.getFullYear(), 9, 4);
      if (now > next) next = new Date(now.getFullYear() + 1, 9, 4);
      const days = Math.ceil((next - now) / 86400000);
      print("Rokkenjima. October 4, 1986.");
      print("  typhoon   overhead", "art");
      print("  boats     cut off till the storm breaks", "art");
      print("  phones    dead", "art");
      print("  people    18", "art");
      print("...Or 19, if you believe the golden envelope.", "gold");
      print(on ? "(The family conference starts tonight. Stay out of the rose garden.)" : `(${days} day${days === 1 ? "" : "s"} until the next family conference.)`, "dim");
      found("rokkenjima");
    },
    candy() {
      candyAsked = true;
      print("She shows you an empty teacup, flips it upside down on the tablecloth, and grins.");
      print("*Tap, tap.* Up comes the cup—and there sits a bright wrapped candy.", "gold");
      print("Well? Was that `magic`, or a `trick`?");
    },
    candyAnswer(arg, which) {
      if (!candyAsked) return print("Nobody's asked you anything yet—try `candy` first.", "dim");
      candyAsked = false;
      if (which === "magic") {
        print("Then it was magic!", "gold");
        print("The sweet is real, the smile is real, and so was the witch who left it there. Keep it.");
      } else {
        print("Then it was a trick.", "blue");
        print("Hidden neatly in the other palm all along. You're right—and somehow the table feels a little colder.");
      }
      print("(The final question of the catbox. Nobody else gets to pick your answer.)", "dim");
      found("candy");
    },
    will() {
      print("WILL> Illusions to illusions.");
      print("幻は幻に。", "gold");
      print("(He closes the case file quietly—only after understanding the heart buried underneath it.)", "dim");
      found("will");
    },

    /* ----- Nekopara: the patisserie and the catgirls, all-ages ----- */
    nekopara() {
      print("ネコぱら", "gold");
      print("SHIGURE> Ready, everyone? Welcome to Neko Paradise~!");
      print("(Warm pastry air, ringing bells, and six tails already waiting for a `pat`.)", "dim");
      found("nekopara");
    },
    lasoleil() {
      const now = new Date();
      const open = now.getHours() >= 10 && now.getHours() < 20;
      print(`La Soleil · ${open ? "OPEN" : "CLOSED"}`, open ? "gold" : "dim");
      print(`  today's special  ${CAKES[now.getDay()]}`, "art");
      print((open ? "  out front        Chocola & Vanilla" : "  out front        chairs up, lights low"), "art");
      print((open ? "  in the kitchen   Kashou" : "  in the kitchen   Kashou (still prepping)"), "art");
      print(open ? "(Open 10:00–20:00 by your clock. Type `cake` whenever you're hungry!)" : "(Closed until 10:00—somebody's curled up snoozing right in the display window.)", "dim");
      found("lasoleil");
    },
    cake() {
      const what = pick(CAKES);
      if (coins() < 2) {
        print(`CHOCOLA> That'll be 2 Pixcoin, nya! ...Aww, pockets empty? Here, have a free sample of the ${what}—just don't tell Master!`);
      } else if (Math.random() < 0.2) {
        print(`COCONUT> One ${what}, coming right u—`);
        print(`*CRASH!!* ...Well, the floor likes ${what}. On the house!`, "err");
      } else {
        addCoins(-2);
        print(`CHOCOLA> One ${what}, coming right up! Chocola carried the whole tray by herself, nya!`);
        print(`Warm, fluffy, dangerously good. 2 Pixcoin down—${coins()} left.`);
      }
      print("(Fresh from Kashou's oven at 5 AM. Worth every coin.)", "dim");
      found("cake");
    },
    chocola() {
      print("CHOCOLA> Master, Master! Chocola found you! Chocola searched the *whole* terminal for you, nya!!");
      print("(Her tail's wagging fast enough to generate lift.)", "dim");
      found("chocola");
    },
    vanilla() {
      print("VANILLA> ...All green. Let's go, Chocola.");
      print("(Deadpan, unbothered, and still glancing over to make sure Chocola didn't trip.)", "dim");
      found("vanilla");
    },
    box() {
      print("Wait—why is that moving box in the corner wobbling?");
      print("The label says \"Kitchenware.\" Kitchenware does not purr.");
      print("CHOCOLA> Ta-daaa! ...Please don't mail us back home, Master!");
      print("(Best shipping mistake Kashou ever unpacked.)", "dim");
      found("box");
    },
    bell() {
      if (bells() >= 3) {
        print("*Chirin~♪*", "gold");
        print("Your bell jingles proudly—officially certified to wander this terminal solo!");
        print("(Guard it carefully—lose your bell and you're back on leash duty.)", "dim");
        return found("bell");
      }
      const q = pick(EXAM)();
      exam = q.a;
      print(`Bell Certification Exam — Question ${bells() + 1} of 3:`, "gold");
      print(q.q);
      print("(Reply with `answer <your answer>` to earn your bell!)", "dim");
    },
    answer(arg) {
      if (!exam) return print("No exam question open right now—type `bell` to start!", "dim");
      const ok = String(arg || "").toLowerCase().replace(/[^a-z0-9]/g, "") === exam;
      exam = null;
      if (!ok) return print("SHIGURE> Oh my, not quite! Don't worry, let's try another—type `bell`.");
      const n = bells() + 1;
      store.set("vvkami-bell", String(n));
      if (n < 3) return print(`SHIGURE> Spot on! Just ${3 - n} more to go—type \`bell\` for the next question!`);
      print("SHIGURE> Full marks! Oh, I'm so proud of you!!", "gold");
      print("She ties the golden bell neatly around your collar. *Chirin~♪*");
      print("(Officially street-safe around crosswalks, fluttering ribbons, and suspicious strangers holding fish.)", "dim");
      found("bell");
    },
    pat() {
      purr = Math.min(8, purr + 1);
      print(`*nadenade...*  ${"goro".repeat(purr)}`);
      print(`  purr ${"▮".repeat(purr)}${"▯".repeat(8 - purr)}`, "art");
      print(purr >= 8 ? "(Maximum purr achieved—she's melted clean asleep across your spacebar.)" : "(Don't stop now. Nobody at La Soleil has ever turned down another headpat.)", "dim");
      found("pat");
    },
    azuki() {
      print("AZUKI> Hah?! What're you gawking at, nya?! Don't make me climb up there and smack you!");
      print("(Shortest catgirl in the room yet the one you can always count on.)", "dim");
      found("azuki");
    },
    coconut() {
      const n = (Number(store.get("vvkami-plates")) || 0) + 1;
      store.set("vvkami-plates", String(n));
      print("COCONUT> I've totally got this! Watch how dependable I a—");
      print(`*CRASH!!*  Total plates shattered: ${n}.`, "err");
      print("(COCONUT> I-I'm sorry!! I'll sweep it up right now, I swear!)", "dim");
      found("coconut");
    },
    catfight() {
      print("AZUKI> Say that one more time, you giant clumsy beanpole!!");
      print("COCONUT> Y-you started it, short-stack!!");
      print((pick(["Fur explodes everywhere—when the smoke clears, Azuki's perched victoriously on top.", "Fur explodes everywhere—when the smoke clears, Coconut's accidentally sitting on Azuki."])));
      print("SHIGURE> Ara ara~ Are we all done now? ...Yes, they are *very* done.", "gold");
      found("catfight");
    },
    maple() {
      print("MAPLE> Wh—?! D-don't sneak up on me! I was just testing the acoustics, that's all!");
      print("(Her ears flick bright red—still humming the chorus the second you look away.)", "dim");
      found("maple");
    },
    cinnamon() {
      print("CINNAMON> Oh my... Maple-chan looks *so* dashing today, ufufu~");
      print("(Give her a minute—she's drifted off into another suspiciously vivid daydream.)", "dim");
      found("cinnamon");
    },
    shigure() {
      print("SHIGURE> Oh, my heart! Everyone's working *so* adorably today—hold that pose~");
      print(`*click-click-click!* ${cmdHistory.length * 12} candid shots snapped this visit. Surprisingly not a single one of them are of Kashou...`);
      print("(Somewhere, another photo album just ran out of pages.)", "dim");
      found("shigure");
    },
    cacao() {
      const lines = [...sosLog.children].filter((row) => !row.hasAttribute("aria-hidden"));
      print("Cacao was sitting right here two seconds ago... now all that's left is an oversized hat.");
      if (lines.length) {
        const row = document.createElement("div");
        row.className = "dim";
        row.textContent = "  =^..^=  …nya.";
        pick(lines).before(row);
      }
      print("(Wait—did a line higher up just twitch? Scroll up!)", "dim");
      found("cacao");
    },
    kashou() {
      print("KASHOU> Welcome to La Soleil!");
      print("(Flour on his apron, bags under his eyes, all with a gentle smile that could melt a catgirl's heart.)", "dim");
      found("kashou");
    },
    nya(arg) {
      const src = (arg || cmdHistory.slice(0, -1).slice(-1)[0] || "help").trim();
      const out = src.split(/\s+/).map((w) => `ny${"a".repeat(Math.max(1, Math.min(5, w.length - 1)))}`).join(" ");
      print(`${out}~`, "pink");
      print(`(Roughly translated from cat: ${src})`, "dim");
      found("nya");
    },
    catnip() {
      print("Somebody popped the lid off the matatabi jar.");
      print("Instant chaos—every catgirl in La Soleil is rolling blissfully across the tiles. Zero baking for the next ten minutes.");
      print("(AZUKI> I'm totally immune, nyaa~ ...she insists from underneath a table.)", "dim");
      found("catnip");
    },
    laser() {
      print("A tiny red dot darts across the terminal wall.");
      print("Six pairs of pupils dilate simultaneously. Productivity drops to absolute zero.");
      print("(Vanilla claims she's far too dignified for laser pointers... Although her tail is saying something else.)", "dim");
      found("laser");
    },
    yarn() {
      print("A bright pink ball of yarn bounces lazily across the counter.");
      print("(Nobody confesses. Every single pair of eyes snaps straight to Azuki.)", "dim");
      found("yarn");
    },
    emote() {
      print("E-mote: ENGAGED. Not a single sprite in this terminal is allowed to stand still anymore.");
      print("(Gentle breathing, blinking, swaying—classic NEKO WORKs polish.)", "dim");
      found("emote");
    },
    sayori() {
      print("Art & character design by Sayori · NEKO WORKs.", "gold");
      print("(Over six million copies sold—and easily ten times as many headpats.)", "dim");
      found("sayori");
    },

    /* ----- Tomodachi Game ----- */
    tomodachi() {
      print("友達ゲーム", "gold");
      print("MANABU> Welcome, welcome to the Tomodachi Game! Five best friends, one massive debt, and a few super-fun rules!");
      print("MANABU> Don't doubt your friends. That is the only way for you all to happily clear this game... the Tomodachi Game!");
      print("(Feeling brave? Try `owe`, `kokkuri`, or `five`.)", "dim");
      found("tomodachi");
    },
    debt() {
      const left = 20000000 - (Number(store.get("vvkami-debt")) || 0);
      print(`Total Debt: ${left.toLocaleString("en-US")} yen.`, "err");
      print(`Split five ways, your cut is ${Math.ceil(left / 5).toLocaleString("en-US")} yen. Type \`repay\` to feed Pixcoin in at 1 yen apiece.`);
      print("(Somebody in this group dragged everyone in here. Good luck figuring out who.)", "dim");
      found("debt");
    },
    pay() {
      if (coins() < 1) return print("MANABU> Your pockets are empty! How sad! A friend could lend you some, you know.", "dim");
      const paid = (Number(store.get("vvkami-debt")) || 0) + 1;
      store.set("vvkami-debt", String(paid));
      addCoins(-1);
      print(`You pay 1 Pixcoin. Debt: ${(20000000 - paid).toLocaleString("en-US")} yen.`);
      print("MANABU> Wonderful! At this rate you will be free in a geological age or two!", "dim");
    },
    kokkuri() {
      const q = pick(["Is this a terminal?", "Does one plus one make two?", "Is the sky behind this page full of stars?"]);
      const pushed = Math.random() < 0.7;
      print(`MANABU> Kokkuri-san, Kokkuri-san, please tell us: ${q}`);
      print("  はい          いいえ", "art");
      print(pushed ? "Five fingertips rest on the coin. Slowly, decisively, it scrapes toward いいえ." : "Five fingertips rest on the coin. Slowly, it slides straight to はい.", pushed ? "err" : undefined);
      print(pushed ? "(The answer was obvious—which means one of your \"friends\" just pushed. Nobody will look you in the eye.)" : "(Everyone agreed, for once. Don't get comfortable.)", "dim");
      found("kokkuri");
    },
    kageguchi() {
      print("Badmouth Sugoroku! Manabu-kun pulls an anonymous slip out of the box and clears his throat:");
      print(
        pick([
          `"Uncovered ${foundEggs.size} secrets and still pretends they're just browsing."`,
          `"Typed ${cmdHistory.length} commands and skimmed past half the replies."`,
          "\"Claimed they came for the GitHub projects—hasn't left the terminal once.\"",
          "\"Typed `help`, then immediately ignored every line in it.\"",
          "\"Would sell out the entire friend group for a single shiny Pixcoin.\"",
        ]),
        "err"
      );
      print("(Every nasty secret moves someone closer to the goal. Isn't friendship messy?)", "dim");
      found("kageguchi");
    },
    hideandseek() {
      hiding = 1 + Math.floor(Math.random() * 3);
      print("Friendship Hide-and-Seek! One of your friends is hiding out there, praying you won't look too closely.");
      ["1  the roof", "2  the gym store", "3  the old classroom"].forEach((place) => print(`  ${place}`, "art"));
      print("(Make your call: `seek 1`, `seek 2`, or `seek 3`.)", "dim");
    },
    seek(arg) {
      if (!hiding) return print("Nobody's hiding yet—start with `hideandseek`.", "dim");
      const n = Number(String(arg || "").trim());
      if (![1, 2, 3].includes(n)) return print("Pick a spot: `seek 1`, `seek 2`, or `seek 3`.", "dim");
      if (n !== hiding) return print(pick(["Nothing here—just dust and a snapped phone charm.", "Empty. Somewhere behind you, a floorboard creaks."]));
      hiding = 0;
      print("Found 'em.", "gold");
      print("They freeze and look up—for one tense heartbeat, neither of you knows who just betrayed whom.");
      print("(Hider and seeker are *supposed* to be on the same team. Supposed to.)", "dim");
      found("hideandseek");
    },
    yuichi() {
      print("YUICHI> My mom always taught me that friends are way more important than money.");
      print("YUICHI> ...So tell me. Which one of you bastards sold us out?", "err");
      print("(That razor-sharp, dead-eyed grin—that's the moment the real game starts.)", "dim");
      found("yuichi");
    },
    manabu() {
      print("MANABU> Hiya, pals! Manabu-kun here with the official rules of this terminal!");
      ["1  Type whatever you want.", "2  Trust every single reply.", "3  Doubt every single reply."].forEach((rule) => print(`  ${rule}`, "art"));
      print("MANABU> Anything else goes! Yay for friendship!");
      print("(Cheerful cartoon mascot smile, pitch-black eyes behind it.)", "dim");
      found("manabu");
    },
    betray() {
      const recent = cmdHistory.slice(0, -1).slice(-5);
      print("Watch your back—there's a traitor hiding in your last five commands.");
      if (recent.length < 2) {
        print("(...Not five commands on record yet. Keep typing, and trust nobody.)", "dim");
      } else {
        recent.forEach((c, i) => print(`  ${i + 1}  ${c}`, "art"));
        print(`It was \`${pick(recent)}\`! ...Or maybe that's just what the *real* traitor wants you to believe.`, "err");
      }
      found("betray");
    },
    five() {
      print("Group status check:");
      FIVE.forEach((n) => print(`  ${n.padEnd(8)}${pick(["trusts you", "trusts you", "doubts you", "is smiling", "will not look at you"])}`, "art"));
      found("five");
    },
    shibe() {
      print("SHIBE> Hey, I trust every single one of you guys! ...Uh, wait—why's everybody staring at me?!");
      print("(Loud, earnest, and somehow always suspect #1.)", "dim");
      found("shibe");
    },

    /* ----- Toilet-Bound Hanako-kun ----- */
    knock() {
      knocks += 1;
      print("*Knock.*", "dim");
      if (knocks < 3) return;
      knocks = 0;
      print("Hanako-san, Hanako-san... are you in there?");
      print("HANAKO> I'm heeere~", "gold");
      print("(Old building, third floor, third stall. Funny how the rumour always leaves out the part about him being a boy.)", "dim");
      found("hanako");
    },
    hanako() {
      print("Dead silence behind the stall door.");
      print("(You gotta follow the rumour properly—third stall, `knock` three times.)", "dim");
    },
    grant() {
      print("HANAKO> Ooh, a wish? Sure thing—I'll grant it for ya!");
      print(`HANAKO> In exchange, I take something dear to you. Let's see... I'll take \`${mostTyped()}\`!`, "err");
      print("(Go ahead and keep typing it—just remember who owns it now.)", "dim");
      found("grant");
    },
    mokke() {
      const n = (Number(store.get("vvkami-mokke")) || 0) + 1;
      store.set("vvkami-mokke", String(n));
      const took = coins() > 0;
      if (took) addCoins(-1);
      print("MOKKE> Candy! Hand over the candy!");
      print(
        took
          ? (n === 1 ? `One tiny pink Mokke hops off with your Pixcoin! Remaining: ${coins()}.` : `${n} Mokke swarm your prompt—one bolts with your Pixcoin! Remaining: ${coins()}.`)
          : (n === 1 ? "A single Mokke rummages through your empty pockets and gives you a deeply disappointed stare." : `${n} Mokke frisk your empty pockets, sigh in unison, and waddle away empty-handed.`)
      );
      print("(Cute pink bunnies—until your snacks and spare change vanish.)", "dim");
      found("mokke");
    },
    mermaid() {
      print("You gulp down the shimmering mermaid scale.");
      print("Seems totally fine... right up until a cold splash hits your sleeve.");
      print("(Splash! Enjoy being a goldfish for a bit—try staying dry next time.)", "dim");
      sosPrompt.textContent = "><(((°>";
      setTimeout(() => { sosPrompt.textContent = basePrompt(); }, 5000);
      found("mermaid");
    },
    daikon() {
      print("HANAKO> Y'know, Yashiro, your ankles really *do* look like fresh daikon radishes~");
      print("NENE> THEY DO NOT!! TAKE THAT BACK!!", "err");
      found("daikon");
    },
    sevenwonders() {
      const day = new Date().getDay();
      const n = day === 0 ? 7 : day;
      print("The Seven Mysteries of Kamome Academy:");
      WONDERS.forEach((w, i) => print(`  No.${i + 1}  ${w}`, i + 1 === n ? "gold" : "art"));
      if (rumour) print(`  No.8  ${rumour}  (unofficial)`, "pink");
      print(`Tonight's whisper down the hallway: Mystery No.${n}.`);
      print("(Every Mystery guards a yorishiro. Peel the seal off, and its seat crumbles.)", "dim");
      found("sevenwonders");
    },
    rumor(arg) {
      const text = (arg || "").trim().slice(0, 80);
      print("ねえ、知ってる？", "gold");
      if (text) {
        rumour = text;
        print(`Hey, have you heard? ${text}`);
        print("(Careful what you whisper at Kamome Academy—it's already listed under `wonders` now.)", "dim");
      } else {
        print("Hey, have you heard? Spin your own with `rumor <what you heard>`.");
      }
      found("rumor");
    },
    kou() {
      print("KOU> Minamoto Kou, exorcist! Stand back—I'll exorcise this terminal right now!!");
      print("His Raiteijou crackles wildly, scorching everything *except* the target.");
      print("(Still working on that aim—heart's in the right place, though.)", "dim");
      found("kou");
    },
    tsukasa() {
      print("TSUKASA> Aha! Found youuu~!");
      print("(Same face, brighter grin—and a price you *really* don't want to pay.)", "dim");
      found("tsukasa");
    },
    fouroclock() {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      if (now.getHours() === 16) {
        print("The 4 O'clock Bookstacks slide open—endless shelves lined with everyone's lives.", "gold");
        print(`Your volume is bound in white, ${cmdHistory.length} lines written so far. The final page already prints what you'll type next—don't peek at the red ink.`);
        print("(TSUCHIGOMORI> Hands off the shelves, kid. Put it back where you found it.)", "dim");
      } else {
        print(`Locked tight. The 4 O'clock Bookstacks only appear at four—your clock says ${hhmm}.`);
        print("(Come back between 16:00 and 16:59. Mystery No. 5 is strict about hours.)", "dim");
      }
      found("fouroclock");
    },
    clockkeepers() {
      const back = [...sosLog.children].filter((row) => !row.hasAttribute("aria-hidden")).slice(-5);
      back.forEach((row) => {
        if (fxOn()) row.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, fill: "forwards" }).onfinish = () => row.remove();
        else row.remove();
      });
      print(back.length ? "Kako spins the pocket watch backward—the last five lines of this log never happened." : "Kako spins the pocket watch backward, only to find nothing left to rewind.");
      print("(Past, Present, Future—be grateful it was Kako who answered and not Mirai.)", "dim");
      found("clockkeepers");
    },
    stairs() {
      step += 1;
      if (step < 4) {
        print(`Step ${step}.`);
        print(step === 3 ? "(Next one's the fourth. You *did* hear the rumour about the fourth step, right?)" : "(The Misaki Stairs stretch upward in the dusk. Keep climbing if you dare.)", "dim");
        return;
      }
      step = 0;
      print("*Creak.* Your foot lands squarely on the fourth step.", "err");
      print("The staircase keeps climbing—the school hallway behind you is gone.");
      print("(Welcome to the Boundary. Watch out for the giant pair of shears.)", "dim");
      found("stairs");
    },
    hakujoudai() {
      print("Two pale spirit flames drift lazily into view, orbiting your blinking cursor.");
      print("(Hanako's little Haku-joudai—cute, floaty, and definitely snitching on everything you type.)", "dim");
      found("hakujoudai");
    },

    /* ----- The 100 Girlfriends Who Really, Really, Really, Really, Really Love You ----- */
    hyakkano() {
      print("君のことが大大大大大好きな100人の彼女", "gold");
      print("The 100 Girlfriends Who Really, Really, Really, Really, Really Love You!");
      found("hyakkano");
    },
    zing() {
      const met = Number(store.get("vvkami-soulmates")) || 0;
      if (met >= 100) {
        print("Your eyes lock... wait, nothing. Just static electricity.");
        print("(All 100 soulmates already accounted for! The Rentaro Family is complete!)", "dim");
        return found("zing");
      }
      const n = met + 1;
      store.set("vvkami-soulmates", String(n));
      print("Your eyes meet—");
      print("*ZING!!*", "gold");
      print(n <= SOULMATES.length ? `Soulmate #${n} of 100: ${SOULMATES[n - 1]}!` : `Soulmate #${n} of 100!`, "pink");
      print(
        n === 1 ? "(Lightning straight through the heart! Only 99 more to go!)"
          : n === 100 ? "(One hundred out of one hundred—not a single girlfriend left behind!)"
          : n > SOULMATES.length ? `(Okay, this terminal ran out of names at thirteen, so hang tight—${100 - n} still to go!)`
          : `(${100 - n} left to meet! Every single one gets 100% of Rentaro's heart!)`,
        "dim"
      );
      found("zing");
    },
    rentaro() {
      print("Middle school score: 100 confessions, 100 brutal rejections.");
      print("High school score: 100 soulmates—and Rentaro will bend the laws of physics to make every single one of them smile.", "gold");
      print("(He doesn't split one heart a hundred ways—the man somehow grew a hundred whole hearts.)", "dim");
      found("rentaro");
    },
    godoflove() {
      print("GOD OF LOVE> Look, normally every human gets *one* soulmate, right?");
      print("GOD OF LOVE> ...Well, I was watching Castle in the Sky while filling out your form and accidentally wrote \"100.\" My bad!");
      print("(Oh, and if you don't make every single one of them happy, fate drops a piano on 'em. Good luck!)", "dim");
      found("godoflove");
    },
    hakari() {
      print("HAKARI> Ufufu... I've concocted the *perfect* little plan~");
      print(pick([
        "Phase 1: \"accidentally\" trip. Phase 2: fall straight into his arms. Phase 3: refuse to let go for forty minutes.",
        "Phase 1: conveniently \"forget\" her umbrella. Phase 2: share one tiny umbrella. Phase 3: walk at 0.2 mph.",
        "Phase 1: pretend to nap on his shoulder. (...Wait, she actually zonked out for real.)",
      ]));
      print("(Every single scheme collapses the second Karane kicks the door open.)", "dim");
      found("hakari");
    },
    karane() {
      print(pick([
        "KARANE> I-it's NOT like I hacked into this terminal just to see you or anything!!",
        "KARANE> D-don't get the wrong idea, okay?! My fingers just slipped onto the keyboard!!",
        "KARANE> Wh-who said I was waiting around for you?! I was just standing by the prompt!",
      ]), "err");
      print("(100% pure, unfiltered tsundere—watch your ribs if she gets embarrassed.)", "dim");
      found("karane");
    },
    shizuka(arg) {
      const words = (arg || "").trim();
      if (words) {
        print("Shizuka taps busily on her phone; a soft text-to-speech voice chimes out:");
        print(`“And so the traveller proclaimed: ${words}”`, "gold");
      } else {
        print("Shizuka flips open her favourite worn novel and shyly points to a glowing line:");
        print("“And the little princess thought to herself: I am so very glad I came here today.”", "gold");
      }
      print("(Try `shizuka <words>` to let her phone speak a line for you.)", "dim");
      found("shizuka");
    },
    nano() {
      const last = cmdHistory[cmdHistory.length - 2];
      if (!last) {
        print("NANO> Zero prior commands detected. Zero wasted keystrokes.");
        print("NANO> Efficient.", "gold");
      } else {
        const n = [...last].length;
        print((n === 1 ? `NANO> Previous input \`${last}\`: ${n} keystroke expended.` : `NANO> Previous input \`${last}\`: ${n} keystrokes expended.`));
        print(n <= 4 ? "NANO> Efficient." : n <= 9 ? "NANO> Acceptable." : "NANO> Inefficient. The Tab key exists for a reason.", n <= 4 ? "gold" : undefined);
      }
      print("(She trims away everything meaningless—except the memories she refuses to let go of.)", "dim");
      found("nano");
    },
    kusuri() {
      print("KUSURI> Hey, hey! I brewed a brand-new drug, yep yep! Bottoms up, nanoda!");
      if (fxOn()) {
        lastPotion = (lastPotion + 1 + Math.floor(Math.random() * (POTIONS.length - 1))) % POTIONS.length; // never the same bottle twice running
        const [id, effect] = POTIONS[lastPotion];
        print(`You chug the mystery vial! Side effect: ${effect}!`, "err").dataset.potion = id;
      } else {
        print("You chug the vial—nothing visibly warps. (Even Kusuri's chemistry club obeys reduced motion, yep yep.)");
      }
      print("(Wears off in a few seconds. Probably. Mostly.)", "dim");
      found("kusuri");
    },
    kurumi() {
      const n = (cmdHistory.join(" ").match(FOOD_WORDS) || []).length;
      print((n === 1 ? `Food mentioned this visit: ${n} time.` : `Food mentioned this visit: ${n} times.`));
      print(n ? "KURUMI> Quit. Talking. About. Food!! ...Ugh, great, now my stomach's growling!" : "KURUMI> Good. Keep your mouth shut about snacks.", n ? "err" : undefined);
      print("(She's two seconds from snapping—maybe toss her some `cake` before it's too late.)", "dim");
      found("kurumi");
    },
    kakure() {
      print("A shy girl peeking past thick bangs opens her mouth to say hello—");
      print("MEME> *Gasp!* ...Poof!");
      print("(Nothing left behind except a tiny knitted plushie. How is she *that* fast?!)", "dim");
      found("kakure");
    },
    chiyo() {
      const rows = [...sosLog.children].filter((row) => !row.hasAttribute("aria-hidden"));
      rows.sort((a, b) => a.textContent.localeCompare(b.textContent)).forEach((row) => sosLog.appendChild(row));
      print("CHIYO> Unacceptable! This scrollback was completely out of order—I've alphabetized every single line!");
      print(rows.length > 1 ? "CHIYO> Hmph, no need to thank me—proper order is its own reward!" : "CHIYO> ...Wait, it was *already* alphabetized? Oh! How refreshingly disciplined!");
      print("(She adjusts her glasses sharply—not a single misaligned pixel survives.)", "dim");
      found("chiyo");
    },
    naddy() {
      print("NADDY> Howdy, y'all! Just call me Naddy, OK?! That's the true Murican way, ya hear!!", "gold");
      print("(WHAT THE FUCK IS A KILOMETER?! RAHHH)", "dim");
      found("naddy");
    },

    /* ----- Puella Magi Madoka Magica ----- */
    kyubey() {
      print("／人◕ ‿‿ ◕人＼", "art");
      print("KYUBEY> 僕と契約して、魔法少女になってよ！");
      if (gemNow() !== null) {
        print("KYUBEY> Oh, right—you've already contracted. One wish per soul, remember? Care to review the terms? Nobody ever asks.");
        print("(Type `soulgem` to check how bright yours still is.)", "dim");
        return;
      }
      qbOffer = true;
      print("KYUBEY> Make a contract with me and become a magical girl! Any single wish you desire—completely fair, isn't it?");
      print("(`accept <your wish>`, or `refuse`.)", "dim");
    },
    qbaccept(arg) {
      qbOffer = false;
      const wish = (arg || "").trim();
      store.set("vvkami-gem", "100");
      print(wish ? `KYUBEY> “${wish}.” Wish granted—your contract is sealed.` : "KYUBEY> Keeping your wish private? No matter—the contract is sealed.");
      print("A warm, luminous gem materializes in your palm like a captured star.", "gold");
      print("(Soul Gem: 100%. Use `soulgem` to check it and `griefseed` to cleanse it. He never technically lies—just listen to what he leaves out.)", "dim");
      found("kyubey");
    },
    qbrefuse() {
      qbOffer = false;
      print("KYUBEY> How puzzling—humans truly make no sense. No matter; my offer remains open whenever you reconsider.");
      print("(Somewhere in the shadows, a girl with long black hair finally exhales a breath she's held for months.)", "dim");
      found("kyubey");
    },
    soulgem() {
      const have = gemNow();
      if (have === null) return print("No Soul Gem detected—though a polite little white creature would *love* to fix that. Try `kyubey`.", "dim");
      const now = Math.max(0, have - 9 - Math.floor(Math.random() * 14));
      if (now > 0) {
        store.set("vvkami-gem", String(now));
        print(gemBar(now), now > 35 ? "gold" : "err");
        print(now > 35 ? "(Every cast clouds it a little. So does every rough day. So does staring at it.)" : "(Getting dangerously murky in there—better find a `griefseed` soon.)", "dim");
        return found("soulgem");
      }
      store.set("vvkami-gem", "");
      print(gemBar(0), "err");
      print("The gem turns pitch black... yet before despair can shatter it, a gentle pink light arrives first.", "pink");
      print("(You don't have to despair anymore. The Law of Cycles carries the darkness away—and leaves your hand free again.)", "dim");
      found("soulgem");
      found("lawofcycles");
    },
    griefseed() {
      const have = gemNow();
      if (have === null) return print("A dark Grief Seed—and no Soul Gem to cleanse. Keep it well away from anything fragile.", "dim");
      if (have >= 100) return print("Your Soul Gem is already shining bright. Save the seed for a worse night.", "dim");
      if (coins() < 3) return print("Costs 3 Pixcoin to trade for a Grief Seed here, and you're short. Witches never hand them out free either.", "dim");
      addCoins(-3);
      store.set("vvkami-gem", "100");
      print("You press the Grief Seed against your Soul Gem—darkness drains swiftly out of the crystal until it gleams pure again.");
      print(gemBar(100), "gold");
      print("(-3 Pixcoin. Toss the spent seed to Kyubey—best not to ask where it goes.)", "dim");
      found("griefseed");
    },
    homura() {
      const n = (Number(store.get("vvkami-timeline")) || 0) + 1;
      store.set("vvkami-timeline", String(n));
      const rows = [...sosLog.children].filter((row) => !row.hasAttribute("aria-hidden"));
      rows.slice(3).forEach((row) => row.remove());
      print("HOMURA> ...Again.");
      print(`(Timeline #${n}. Silver gears click, pale sand flows upward, and your log snaps back to the first three lines.)`, "dim");
      found("homura");
    },
    mami() {
      print("MAMI> Tiro... FINALE!!", "gold");
      print("(Golden ribbons unfurl, flintlocks vanish in golden smoke, and the kettle's already whistling for tea.)", "dim");
      found("mami");
    },
    sayaka() {
      print("SAYAKA> I don't regret it—not for a second! If I had to choose again, I'd make the exact same wish!", "blue");
      print("(A violin note trembles in the blue light. Ask her twice, and hear the crack in her voice.)", "dim");
      found("sayaka");
    },
    kyoko() {
      const snack = pick(["an apple", "a stick of Pocky", "a taiyaki", "half a bag of crisps"]);
      print("KYOKO> Hey—食うかい？ Want one?", "red");
      print(`She nudges ${snack} straight toward you.`);
      print("(Take it—and whatever you do, don't drop a single crumb where she can see.)", "dim");
      found("kyoko");
    },
    madoka() {
      print("魔法少女まどか☆マギカ", "pink");
      print("MADOKA> If anyone tells you it's a mistake to hope... I'll tell them they're wrong, every single time!");
      print("Being Meguca is suffering...", "err");
      found("madoka");
    },
    walpurgis() {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      let night = new Date(now.getFullYear(), 3, 30);
      if (night < today) night = new Date(now.getFullYear() + 1, 3, 30);
      const days = Math.round((night - today) / 86400000);
      print(days ? (days === 1 ? `Walpurgisnacht touches down in ${days} day.` : `Walpurgisnacht touches down in ${days} days.`) : "Walpurgisnacht is overhead TONIGHT.", "err");
      print("(April 30. Spinning upside-down above the skyline in a storm of gears and carnival laughter.)", "dim");
      found("walpurgis");
    },
    labyrinth() {
      print("The borders warp and snap shut—you just stepped straight into a Witch's Labyrinth!", "err");
      print("Paper cutouts whirl past scissors, floating roses, and jagged runes nobody alive can read.");
      print("(The barrier spits you back out after a heartbeat. Most visitors aren't that lucky.)", "dim");
      found("labyrinth");
    },
    entropy() {
      const text = cmdHistory.join(" ");
      const counts = {};
      for (const ch of text) counts[ch] = (counts[ch] || 0) + 1;
      const size = [...text].length;
      const bits = Object.values(counts).reduce((sum, c) => sum - (c / size) * Math.log2(c / size), 0);
      print(`Session log: ${size} characters at ${bits.toFixed(2)} bits of entropy apiece.`);
      print("KYUBEY> Entropy always marches upward—yet human emotion defies the curve so marvelously. Yours is wonderfully efficient.");
      print("(High praise from an Incubator. That should probably worry you.)", "dim");
      found("entropy");
    },
    lawofcycles() {
      if (!foundEggs.has("lawofcycles")) return print("Only soft silence answers. (This one comes for you at the very end—keep watch on your `soulgem`.)", "dim");
      print("円環の理", "pink");
      print("(No name left in anyone's memory—only the promise that no magical girl ever faces the end alone.)", "dim");
    },
    charlotte() {
      const cheese = /\b(pizza|cheese)\b/i.test(cmdHistory.slice(0, -1).join(" "));
      print("A tiny stitched doll of a witch perches on a towering throne inside a hall of frosting and cakes.");
      print(cheese ? "Wait—she caught the scent of the pizza you ordered earlier! Eyes locked. Back away *very* slowly." : "Infinite cakes, macarons, and frosting—yet not a shred of what she actually craves. Got any cheese?", cheese ? "err" : undefined);
      print("(Adorable little ribbon—whatever you do, don't lose your head around her.)", "dim");
      found("charlotte");
    },
  };

  /* ---------- What each secret does on screen ----------
     Keyed by the secret's function. Each gets the rows that secret just printed, in order
     (its "Secret found" line last, the first time). Only called with motion on. */
  const NOTES = ["♪", "♫", "♩"];
  /* A light that circles a point: a will-o'-the-wisp, a moon, a thought. */
  const orbit = (cls, cx, cy, rad, duration, phase = 0, turns = 3) =>
    mote(`fx-dot ${cls}`, "", Array.from({ length: 37 }, (_, i) => {
      const a = phase + (i / 36) * Math.PI * 2 * turns;
      return kf(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.45, i === 0 || i === 36 ? 0 : 1);
    }), { duration, easing: "linear" });
  const ANIM = {
    /* Terminal */
    yuki(r) {
      typeOut(r[0]);
      sweep("fx-green", { down: true, peak: 0.12, duration: 900 });
    },
    hello(r) {
      typeOut(r[0], 800);
      stagger(r.slice(1), 900);
    },
    sudo(r) {
      shake(4);
      kanji("否", "fx-red", { peak: 0.14, duration: 800 });
      if (r[0]) nope(r[0]);
    },
    kamimashita(r) {
      const s = spot(r[0]);
      hop(r[0]);
      burst("fx-pink", ["!", "！", "·"], 8, s.left + 60, s.y, { reach: 70, duration: 600 });
      stagger(r.slice(1), 400, 200);
    },
    moon(r) {
      const s = spot();
      grow(r[0], "●", "○");
      kanji("月", "fx-white", { peak: 0.1, duration: 2200, at: [s.w * 0.78, s.h * 0.42] });
      wash("fx-white", { peak: 0.12, duration: 2400, hold: 0.5, at: [78, 30] });
    },
    arcana(r) {
      const s = spot(r[0]);
      scramble(r[0], 500);
      r[0].style.transformOrigin = "0 50%";
      r[0].animate([{ transform: "rotateX(90deg)" }, { transform: "rotateX(-20deg)", offset: 0.6 }, { transform: "none" }], { duration: 520, easing: "ease-out" });
      later(520, () => ring("fx-gold", s.left + 40, s.y, { size: 130, duration: 700 }));
    },
    red(r) {
      stamp(r[0], 1.6);
      cut("fx-red", spot(r[0]).y, 0);
      wash("fx-red", { peak: 0.16, duration: 900 });
    },
    loop(r) {
      const text = r[0].textContent;
      const n = Number((text.match(/Loop #(\d+)/) || [0, 1])[1]);
      play(r[0], Array.from({ length: Math.min(n, 9) }, (_, i) => text.replace(/Loop #\d+/, `Loop #${n - Math.min(n, 9) + 1 + i}`)), 70);
    },

    /* Star Rail */
    warp(r) {
      const pulls = r.filter((row) => row.textContent.startsWith("  ✦"));
      const best = pulls.some((row) => row.classList.contains("gold")) ? "fx-gold" : pulls.some((row) => row.classList.contains("blue")) ? "fx-blue" : "fx-white";
      const s = spot();
      const y = s.h * 0.12;
      // the star crosses first; the pulls come in behind it, one at a time
      mote(`fx-streak ${best}`, "", [kf(-160, y, 0, "rotate(10deg)"), { ...kf(s.w * 0.1, y + s.w * 0.03, 1, "rotate(10deg)"), offset: 0.15 }, kf(s.w + 20, y + s.w * 0.18, 1, "rotate(10deg)")], {
        duration: 560,
        easing: "cubic-bezier(0.5, 0, 0.9, 0.4)",
      });
      stagger(r, 480, pulls.length > 1 ? 90 : 140);
      if (best === "fx-gold") {
        later(560, () => {
          ring("fx-gold", s.w / 2, s.h / 2, { size: s.w, duration: 900 });
          sweep("fx-gold", { peak: 0.24, duration: 700 });
          kanji("星", "fx-gold", { peak: 0.16, duration: 1500 });
          confetti(24, ["fx-gold", "fx-white"]);
        });
      } else if (best === "fx-blue") later(560, () => sweep("fx-blue", { peak: 0.14, duration: 700 }));
    },
    power(r) {
      grow(r[0], "█", "░");
      sweep("fx-gold", { peak: 0.12, duration: 800 });
    },
    express(r) {
      fly("fx-white", ["✦ · ═[▓▓]═[▓▓]═[▓▓]═[▓▓▶"], { y: spot(sosLog).top - 13, duration: 2400, pad: 300 });
      stagger(r.slice(1), 200, 160);
    },
    pompom(r) {
      const s = spot(r[0]);
      hop(r[0], 7);
      burst("fx-white", ["!", "✦", "·"], 7, s.left + 50, s.y, { reach: 70, duration: 600 });
      later(320, () => r[1] && hop(r[1], 7));
    },
    trashcan(r) {
      const can = deco(["  ╭┴──┴╮", "  │ ║║ │", "  ╰────╯"].join("\n"), "art", r[0]);
      can.animate([0, -3, 3, -3, 2, -1, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 620 });
      stagger(r.slice(1), 620, 120);
    },
    coffee(r) {
      const s = spot(r[0]);
      rise("fx-white", ["~", "∽", "˜"], 6, { from: { x: s.left + 60, y: s.top }, spread: 50, lift: 46, wait: 900 });
    },
    hack(r) {
      scramble(r[0], 600);
      if (r[1]) scramble(r[1], 900);
      fall("fx-green", ["0", "1", "0", "1", "ｱ", "ｶ", "ﾐ"], 26, { fast: 700, slow: 1500, wait: 900, trail: 2 });
      chroma(300);
    },
    listen: (r) => typeOut(r[0]),

    /* Star Rail, Penacony */
    dream: () => rise("fx-white", ["○", "◯", "∘", "°"], 18, { fast: 1800, slow: 3400, wait: 1400 }),
    sunday() {
      const s = spot();
      [0, 500, 1000].forEach((delay) => ring("fx-gold", s.x, s.y - 2, { size: 70, duration: 1400, delay }));
    },
    wake(r) {
      if (r[0].textContent.startsWith("Because")) tint("brightness(1.9)", 800);
    },
    clockie(r) {
      const face = deco("", "art gold", r[0]);
      play(face, Array.from({ length: 16 }, (_, i) => `  ( ${"|/—\\"[i % 4]} )`).concat("  ( ✦ )"), 80);
      hop(r[0]);
      stagger(r.slice(1), 700, 120);
    },
    goldenhour(r) {
      const now = new Date();
      const start = now.getHours() * 60 + now.getMinutes();
      const gap = (1439 - start + 1440) % 1440;
      const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      const dial = deco("", "art gold", r[0]);
      play(dial, Array.from({ length: 15 }, (_, i) => `  ▸ ${clock(start + Math.round((gap * i) / 14))}`), 60);
      stagger(r.slice(1), 900, 120);
    },
    button(r) {
      const btn = deco("  [ ● ]", "art red", r[0]);
      btn.animate([{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }], { duration: 700, iterations: 3 });
    },
    press(r) {
      if (r.length < 2) return;
      shake(5);
      fall(["fx-gold", "fx-white", "fx-pink", "fx-green"], ["✦", "▪", "▮", "·", "▬", "◆"], 70, { spin: 540, slow: 2400, wait: 700 });
      stagger(r.slice(1), 250, 150);
    },
    allin(r) {
      if (r[1].classList.contains("dim")) return hop(r[1]);
      const won = r[1].classList.contains("gold");
      const chip = deco("", "art gold", r[0]);
      stagger(r.slice(1), 17 * 65, 110);
      play(chip, Array.from({ length: 16 }, (_, i) => `  ${"◐◓◑◒"[i % 4]}`).concat(won ? "  ✦ ✦" : "  ·"), 65, () =>
        won ? fall("fx-gold", ["◉", "✦"], 22, { spin: 360 }) : shake(4)
      );
    },
    boothill(r) {
      // the filter catches up with him a beat late
      const text = r[0].textContent;
      const raw = text.replace(/muddle-fudging|fudge|fork/g, (w) => "█".repeat(w.length));
      play(r[0], [raw, raw, raw, raw, raw, text], 160);
    },
    acheron(r) {
      const s = spot();
      tint("grayscale(1) contrast(1.3)", 1700);
      wash("fx-red", { peak: 0.3, duration: 1500, delay: 380, at: [50, 55] });
      cut("fx-red", s.h * 0.55, -6, 380);
      later(800, () => fall("fx-red", ["·", "✦", "˙"], 9, { slow: 2400, trail: 1 }));
      stagger(r.slice(1), 900, 120);
    },
    firefly() {
      const s = spot();
      wash("fx-firefly", { peak: 0.16, duration: 5200, hold: 0.5, at: [(s.x / s.w) * 100, (s.y / s.h) * 100] });
      for (let i = 0; i < Math.round(14 * big()); i++) {
        const stays = i === 0; // one of them lands on the prompt, and stays a while
        const p = Array.from({ length: 4 }, () => [rnd(0, s.w), rnd(0, s.h)]);
        const [x, y] = stays ? [s.x, s.y - 2] : [s.x + rnd(-46, 46), s.y + rnd(-20, 8)];
        const path = [kf(p[0][0], p[0][1], 0), kf(p[1][0], p[1][1], 1), kf(p[2][0], p[2][1], 0.25), kf(p[3][0], p[3][1], 1), kf(x, y, 0.4), kf(x, y, 1)];
        if (stays) path.push(kf(x, y, 0.3), kf(x, y, 1), kf(x, y, 0.3), kf(x, y, 1));
        path.push(kf(x, y - (stays ? 0 : 12), 0));
        mote("fx-dot fx-firefly", "", path, { duration: stays ? 6500 : rnd(2600, 4000), delay: rnd(0, 600), easing: "ease-in-out" });
      }
      later(3300, () => ring("fx-firefly", s.x, s.y, { size: 90, duration: 900 }));
      // high above, the armour: embers come down a while after
      later(1600, () => fall("fx-firefly", ["·", "˙", "✦"], 10, { slow: 2800, wait: 1600 }));
    },
    ratio(r) {
      const s = spot(r[1]);
      const x = s.left + 40;
      mote("fx-white", "▬", [
        kf(x + 90, -12, 1, "rotate(0deg)"),
        { ...kf(x, s.top, 1, "rotate(200deg)"), offset: 0.45 },
        { ...kf(x - 50, s.top - 26, 1, "rotate(420deg)"), offset: 0.65 },
        kf(x - 110, s.h + 10, 0, "rotate(700deg)"),
      ], { duration: 1100, easing: "linear" });
      later(480, () => hop(r[1], 6));
    },
    soulglad(r) {
      const bar = deco("", "art", r[0]);
      play(bar, [38, 33, 28, 24, 20, 17, 14, 11, 9, 7, 5, 4, 3, 2, 2].map((n) => `${" ".repeat(n)}╿▒╿`), 55, () => {
        const s = spot(bar);
        rise("fx-white", ["°", "∘"], 5, { from: { x: s.left + 22, y: s.top }, spread: 6, lift: 40, wait: 700 });
      });
    },
    robin() {
      const s = spot();
      rise("fx-pink fx-big", NOTES, 18, { from: { x: s.w * 0.3, y: s.y - 8 }, spread: s.w * 0.28, lift: s.h, fast: 1800, slow: 3000, wait: 3000 });
    },
    origami(r) {
      hop(r[0], 6);
      fly("fx-white", ["~v~", "-^-"], { y: spot(sosLog).top + 16, duration: 2600, wave: 12, pad: 60 });
    },

    /* Star Rail, Amphoreus */
    flamechase(r) {
      grow(r[0], "▲", "△");
      rise(["fx-gold", "fx-red"], ["·", "˙", "▴"], 18, { slow: 2400, wait: 800 });
      wash("fx-gold", { peak: 0.14, duration: 1800, at: [50, 100] });
    },
    kephale() {
      tint("brightness(1.9)", 900);
      kanji("暁", "fx-gold", { peak: 0.16, duration: 1800 });
      wash("fx-gold", { peak: 0.3, duration: 1800, at: [50, 0] });
      sweep("fx-gold", { down: true, peak: 0.16, duration: 1200 });
    },
    mem(r) {
      const s = spot(r[0]);
      hop(r[0], 8);
      burst("fx-pink", ["✦", "♡", "·"], 8, s.left + 40, s.y, { reach: 80, duration: 700 });
    },
    mydei(r) {
      r[0].animate([{ transform: "none", opacity: 1 }, { transform: "translateY(7px)", opacity: 0.25, offset: 0.3 }, { transform: "translateY(7px)", opacity: 0.25, offset: 0.6 }, { transform: "none", opacity: 1 }], { duration: 1300 });
      stagger(r.slice(1), 1050, 120);
    },
    cycle(r) {
      const text = r[0].textContent;
      play(r[0], Array.from({ length: 12 }, () => text.replace(/[\d,]+/, () => Math.floor(rnd(1e7, 9.9e7)).toLocaleString("en-US"))).concat(text), 50);
    },
    tribbie: (r) => stagger(r, 0, 330),
    thread() {
      const s = spot();
      const t = `translate(${s.x.toFixed(1)}px, ${(s.y + 11).toFixed(1)}px)`;
      mote("fx-bar fx-gold", "", [{ transform: `${t} scaleX(0)`, opacity: 1 }, { transform: `${t} scaleX(1)`, opacity: 1, offset: 0.6 }, { transform: `${t} scaleX(1)`, opacity: 0 }], { duration: 1600, easing: "ease-out" });
    },
    khaslana(r) {
      stamp(r.find((row) => row.classList.contains("gold")), 1.5);
      wash("fx-gold", { peak: 0.3, duration: 3000, hold: 0.4, at: [50, 100] });
      rise("fx-gold fx-big", ["✦", "·", "˙", "▴"], 34, { fast: 1200, slow: 2400, wait: 900 });
    },
    cyrene(r) {
      typeOut(r[0]);
      fall("fx-pink", ["✦", "·"], 8, { slow: 2600, wait: 1200 });
    },
    ely: (r) => typeOut(r[0], 1400),
    written(r) {
      stamp(r[0], 1.5);
      if (r[1]) typeOut(r[1], 1500);
      kanji("書", "fx-white", { peak: 0.1, duration: 2000 });
    },
    ripples(r) {
      const s = spot(r[0]);
      const x = s.left + 96;
      [0, 220, 440].forEach((delay) => ring("fx-pink", x, s.y, { size: 240, duration: 1300, delay }));
      [1300, 1520, 1740].forEach((delay) => ring("fx-white", x, s.y, { size: 240, duration: 1300, delay, inward: true }));
      stagger(r.slice(1), 1300, 120);
    },
    codes: (r) => scramble(r[0], 500),
    aglaea(r) {
      const s = spot();
      [-4, 3, -2].forEach((angle, i) => slash("fx-gold", s.h * (0.3 + 0.18 * i), angle, i * 180));
      typeOut(r[0], 1000);
      stagger(r.slice(1), 1100, 450);
    },
    castorice(r) {
      wash("fx-white", { peak: 0.12, duration: 5200, hold: 0.6, at: [50, 0] });
      fall("fx-white", ["·", "*", "❄", "˙"], 30, { fast: 2600, slow: 4400, wait: 2600, spin: 120 });
      stagger(r, 0, 650);
    },
    cipher(r) {
      const s = spot();
      fly("fx-gold fx-big", ["=^..^=", "=^. .^="], { y: s.y - 14, duration: 650, pad: 140 });
      later(200, () => shake(3));
      if (r[1] && r[1].className === "gold") later(500, () => burst("fx-gold", ["◉", "·"], 12, s.x, s.y, { reach: 110, duration: 900 }));
      stagger(r.slice(1), 450, 300);
    },
    hyacine(r) {
      wash("fx-gold", { peak: 0.2, duration: 3600, hold: 0.5, at: [50, 0] });
      rise(["fx-pink", "fx-white"], ["✚", "+", "·"], 22, { slow: 3000, wait: 1600 });
      stagger(r, 0, 260);
    },
    cerydra(r) {
      const rank = PIECES.findIndex((piece) => r[1].textContent.includes(` ${piece[1]}. `));
      stamp(r[0], 1.3);
      const text = r[1].textContent.slice(0, -1);
      later(700, () => play(r[1], PIECES.slice(0, Math.max(0, rank) + 1).map((piece) => text + piece[2]), 220));
      stagger(r.slice(1), 600, 450);
    },
    hysilens(r) {
      const s = spot();
      wash("fx-blue", { peak: 0.3, duration: 4400, hold: 0.5, at: [50, 100] });
      slash("fx-white", s.h * 0.4, -10);
      slash("fx-white", s.h * 0.4, 10, 140);
      rise("fx-blue", NOTES, 24, { slow: 3400, wait: 2000 });
      stagger(r, 0, 500);
    },
    evernight(r) {
      const s = spot();
      wash("fx-red", { peak: 0.22, duration: 4600, hold: 0.55, at: [50, 0] });
      typeOut(r[0], 1100);
      stagger(r.slice(1), 1200, 500);
      const y = s.h * 0.55;
      mote("fx-white fx-big", "◠", Array.from({ length: 9 }, (_, i) => kf(s.w * (0.15 + 0.08 * i), y - Math.abs(Math.sin(i * 0.8)) * 46, i === 0 || i === 8 ? 0 : 0.9)), { duration: 4200, delay: 1400, easing: "ease-in-out" });
      fall(["fx-red", "fx-white"], ["·", "˙"], 18, { fast: 2400, slow: 4200, wait: 2400 });
    },
    danheng(r) {
      const s = spot();
      shake(8);
      later(380, () => {
        wash("fx-green", { peak: 0.2, duration: 3200, hold: 0.5, at: [50, 100] });
        ring("fx-gold", s.left + 20, s.y, { size: 420, duration: 1400 });
      });
      stagger(r, 380, 450);
    },
    heirs(r) {
      stagger(r, 0, 110);
      rise("fx-gold", ["▲", "△"], 12, { slow: 3000, wait: 1500 });
    },

    /* Star Rail, Planarcadia */
    coin(r) {
      const s = spot(r[0]);
      const x = s.left - 17;
      mote("fx-gold", "◉", [kf(x, s.top, 1, "scaleX(1)"), kf(x, s.top - 30, 1, "scaleX(-1)"), kf(x, s.top - 42, 1, "scaleX(1)"), kf(x, s.top - 30, 1, "scaleX(-1)"), kf(x, s.top, 0, "scaleX(1)")], {
        duration: 800,
        easing: "ease-in-out",
      });
    },
    arcade(r) {
      const reels = r.find((row) => row.classList.contains("art"));
      if (!reels) return r[0].animate([{ opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }], { duration: 400, iterations: 3 });
      const final = reels.textContent.match(/\[ (.) \| (.) \| (.) \]/).slice(1);
      // each reel stops in turn, left to right
      const frames = Array.from({ length: 19 }, (_, i) => `  [ ${final.map((c, k) => (i >= 8 + k * 5 ? c : pick(["✦", "♪", "◯", "▲"]))).join(" | ")} ]`);
      stagger(r.slice(r.indexOf(reels) + 1), 19 * 70, 110);
      play(reels, frames, 70, () => {
        if (new Set(final).size > 1) return;
        fall("fx-gold", ["◉", "✦"], 28, { spin: 360 });
        shake(3);
      });
    },
    phantasmoon(r) {
      const lit = Math.round(moonNow().lit * 8);
      const dial = deco("", "art gold", r[0]);
      const sweep = [...Array(9).keys(), ...Array.from({ length: 8 - lit }, (_, i) => 7 - i)];
      play(dial, sweep.map((k) => `  ${"●".repeat(k)}${"○".repeat(8 - k)}`), 70);
    },
    instant(r) {
      stamp(r[0], 2.4);
      const s = spot();
      for (let i = 0; i < 9; i++) {
        const x = rnd(20, s.w - 60);
        const y = rnd(10, s.h - 30);
        mote("fx-gold", pick(["HA", "ha", "Ha!", "aha"]), [kf(x, y, 0, "scale(0.2)"), kf(x, y, 1, "scale(1.3)"), kf(x, y - 6, 1, "scale(1)"), kf(x, y - 14, 0, "scale(1)")], { duration: 900, delay: i * 90 });
      }
    },
    mask: () => sosPrompt.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: 220, easing: "ease-out" }),
    mourning() {
      const s = spot(sosLog);
      for (let i = 0; i < 10; i++) {
        const x = s.w - rnd(30, 70);
        mote("fx-blue", pick(["╎", "'", "·"]), [kf(x, s.top + 8, 0), kf(x, s.top + 18, 1), kf(x, s.top + 78, 0)], { duration: 1100, delay: i * 260, easing: "ease-in" });
      }
    },
    imagenae(r) {
      const box = deco("", "art", r[0]);
      const line = (k) => {
        const cells = [..."  │       │              "];
        [..."▓▓▓▓▓"].forEach((c, i) => { cells[4 + k + i] = c; });
        return cells.join("").trimEnd();
      };
      play(box, Array.from({ length: 14 }, (_, k) => `  ┌───────┐\n${line(k)}\n  └───────┘`), 90);
      stagger(r.slice(1), 14 * 90, 120);
    },

    /* Monogatari */
    weight: () => fly("fx-red", ["V(;,;)V", "v(;,;)v"], { y: spot().y - 34, duration: 2600, back: true, pad: 80 }),
    stapler(r) {
      const s = spot(r[0]);
      shake(7);
      stamp(r[0], 2);
      burst("fx-white", ["⊏", "⊐", "'", "·"], 12, s.left + 50, s.y, { reach: 110, duration: 700, gravity: 0.7 });
    },
    snail: () => fly("fx-white", ["__@ﾉ", "_.@ﾉ"], { y: spot().y - 30, duration: 14000, pad: 50 }),
    wish(r) {
      if (r.length >= 3) scramble(r[1], 500);
    },
    snake: (r) => play(r[0], Array.from({ length: 11 }, (_, k) => `${" ".repeat(k)}${(k % 2 ? "-~" : "~-").repeat(8)}:>`).concat(`${" ".repeat(10)}~~~~~~~~~~~~~~~~:>`), 110),
    donut(r) {
      // it lasts about as long as it would
      const lines = r[0].textContent.split("\n");
      hop(r[1]);
      later(900, () => play(r[0], [0, 2, 4, 6, 8, 10].map((cut) => lines.map((l) => l.slice(0, Math.max(0, 11 - cut))).join("\n")).concat("\n     · .\n"), 130));
    },
    kaiki(r) {
      stamp(r[1], 1.4);
      stagger(r.slice(2), 1000, 150);
      later(1000, () => {
        r[1].style.textDecoration = "line-through";
        r[1].style.opacity = "0.5";
      });
    },
    yokoku: (r) => stagger(r, 0, 380),
    tore(r) {
      stamp(r[0], 2.4);
      cut("fx-red", spot(r[0]).y + 6, -4);
      shake(5);
    },

    /* Persona 5 Royal */
    // the room goes dark, stays dark for a breath, and comes back the next morning
    sleep() {
      sosTerm.animate([{ filter: "brightness(1)" }, { filter: "brightness(0.04)", offset: 0.45 }, { filter: "brightness(0.04)", offset: 0.8 }, { filter: "brightness(1)" }], { duration: 3400, easing: "ease-in-out" });
      later(700, () => rise("fx-white", ["z", "Z", "z"], 5, { from: { x: spot().x + 40, y: spot().y - 10 }, spread: 30, lift: 150, slow: 2000 }));
    },
    // the room warps on the way in, and settles once you have arrived
    nav(r) {
      if (r.length < 2) return;
      scramble(r[1], 800);
      later(250, () => glitch(800));
      later(300, () => wash("fx-red", { peak: 0.22, duration: 900 }));
    },
    callingcard(r) {
      r[0].style.transformOrigin = "20% 50%";
      r[0].animate([{ transform: "rotate(-9deg) scale(0.2)", opacity: 0 }, { transform: "rotate(3deg) scale(1.04)", opacity: 1, offset: 0.7 }, { transform: "rotate(-1.5deg) scale(1)", opacity: 1 }], {
        duration: 520,
        fill: "forwards",
        easing: "ease-out",
      });
    },
    allout(r) {
      const s = spot();
      wash("fx-red fx-flat", { peak: 0.5, duration: 900, hold: 0.45 });
      shake(7);
      stamp(r[0], 2);
      [[-12, 0.35, 60], [8, 0.6, 150], [-3, 0.5, 240]].forEach(([angle, at, delay]) => slash("fx-red", s.h * at, angle, delay));
      stagger([r[1]], 350);
      stamp(r[2], 2, 650);
    },
    onemore(r) {
      stamp(r[0], 2);
      sweep("fx-gold", { peak: 0.2, duration: 500 });
      shake(4);
    },
    security(r) {
      grow(r[0], "█", "░");
      if (r[0].classList.contains("err") || /[6-9]\d%|100%/.test(r[0].textContent)) {
        wash("fx-red", { peak: 0.2, duration: 1300 });
        later(500, () => flicker(300));
      }
    },
    showtime(r) {
      const s = spot();
      stamp(r[0], 2.2);
      spotlight(s.w / 2, s.h * 0.4, { r: 220, duration: 1600 });
      later(500, () => confetti(30, ["fx-red", "fx-white", "fx-gold"]));
    },

    /* Persona 3 Portable */
    darkhour() {
      tint("brightness(0.5) saturate(1.9)", 2200);
      wash("fx-green", { peak: 0.22, duration: 2600, hold: 0.5, at: [50, 0] });
    },
    evoker(r) {
      stagger(r.slice(1), 350, 260);
      later(350, () => {
        const s = spot(r[1]);
        burst("fx-blue", ["◆", "◇", "▴", "▾"], 18, s.left + 40, s.y, { reach: 150 });
        tint("brightness(2.2)", 300);
        shake(4);
      });
    },
    contract(r) {
      typeOut(r[0], 1100);
      stagger(r.slice(1), 1200, 300);
    },
    marinkarin(r) {
      const s = spot();
      [0, 800].forEach((delay) => mote("fx-pink", "♥", [kf(s.x, s.y, 1), kf(s.w * 0.5, s.y - 60 - rnd(0, 20), 1), kf(s.w + 20, s.y - 24, 1)], { duration: 900, delay, easing: "ease-in" }));
      stagger(r.slice(1), 900, 120);
    },
    koromaru(r) {
      const s = spot(r[0]);
      hop(r[0], 8);
      burst("fx-white", ["!", "·"], 6, s.left + 50, s.y, { reach: 60, duration: 600 });
    },

    /* Persona 4 Golden */
    tv(r) {
      mote("fx-static", "", [{ opacity: 0 }, { opacity: 0.85, offset: 0.1 }, { opacity: 0.85, offset: 0.8 }, { opacity: 0 }], { duration: 900 });
      stagger(r, 500, 150);
    },
    glasses: () => sosLog.animate([{ filter: "blur(5px)", opacity: 0.4 }, { filter: "blur(0)", opacity: 1 }], { duration: 1300, easing: "ease-out" }),
    junes(r) {
      const s = spot(r[0]);
      rise("fx-pink", NOTES, 6, { from: { x: s.left + 80, y: s.top }, spread: 70, lift: 50, wait: 1200 });
    },
    mysteryfood(r) {
      stagger(r.slice(1), 300, 520);
      sosTerm.animate([{ opacity: 1 }, { opacity: 0.3, offset: 0.4 }, { opacity: 0.3, offset: 0.7 }, { opacity: 1 }], { duration: 2600 });
    },
    teddie(r) {
      const s = spot(r[0]);
      hop(r[0], 7);
      burst("fx-gold", ["★", "☆", "·"], 8, s.left + 50, s.y, { reach: 80, duration: 700 });
    },
    marie: (r) => typeOut(r[0], 1500),
    weather(r) {
      const text = r[0].textContent;
      if (/rain/i.test(text)) fall("fx-blue", ["│", "╎", "|"], 40, { fast: 450, slow: 800, wait: 1600, lean: -40 });
      else if (/fog/i.test(text)) sosLog.animate([{ filter: "blur(0)" }, { filter: "blur(3px)", offset: 0.4 }, { filter: "blur(3px)", offset: 0.6 }, { filter: "blur(0)" }], { duration: 2400 });
      else [0, 400, 800].forEach((delay) => ring("fx-gold", spot().w - 60, 40, { size: 120, duration: 1600, delay }));
    },

    /* Code Geass */
    geass(r) {
      if (!r[0].classList.contains("red")) return;
      const s = spot();
      ring("fx-red", s.x, s.y, { size: s.w * 1.2, duration: 900 });
      ring("fx-red", s.x, s.y, { size: s.w * 0.6, duration: 900, delay: 120 });
      tint("hue-rotate(-140deg) saturate(1.7)", 900);
      kanji("命", "fx-red", { peak: 0.16, duration: 1300 });
      sweep("fx-red", { peak: 0.2, duration: 600 });
      stamp(r[0], 1.4);
    },
    orange(r) {
      const s = spot(r[0]);
      stamp(r[0], 1.6);
      burst("fx-gold", ["●", "◉", "·"], 10, s.left + 60, s.y, { reach: 110, duration: 900, gravity: 0.8 });
      wash("fx-gold", { peak: 0.16, duration: 1000 });
    },
    live() {
      const s = spot();
      ring("fx-red", s.x, s.y, { size: 260, duration: 1000 });
      kanji("生", "fx-red", { peak: 0.18, duration: 1600 });
      spotlight(s.x, s.y, { r: 150, duration: 1600, peak: 0.7 });
      },
    chess(r) {
      later(500, () => play(r[0], [r[0].textContent, "  ♜ ♞ ♝ ♛   ♝ ♞ ♜\n          ♚"], 10));
      stagger(r.slice(1), 700, 150);
    },
    hail(r) {
      stamp(r[0], 2.4);
      shake(6);
      sweep("fx-red", { peak: 0.22, duration: 600 });
      kanji("皇", "fx-red", { peak: 0.14, duration: 1400 });
      stagger(r.slice(1), 500, 280);
    },
    requiem(r) {
      const s = spot();
      cut("fx-red", s.h * 0.5, 0);
      kanji("零", "fx-red", { peak: 0.16, duration: 2000, delay: 200 });
      wash("fx-white", { peak: 0.2, duration: 2600, hold: 0.5, delay: 400 });
      stagger(r, 300, 260);
    },
    arthur: () => fly("fx-white", ["=^..^=", "=^.-^="], { y: spot().y - 34, duration: 1200, pad: 70 }),
    crane: () => fly("fx-white", ["~v~", "-^-"], { y: spot().y - 30, duration: 3200, wave: 8, climb: 80, pad: 60 }),
    guren(r) {
      const charged = r[1].textContent;
      play(r[1], Array.from({ length: 11 }, (_, k) => `  ${"▓".repeat(k)}`).concat(charged), 60, () => {
        const s = spot();
        ring("fx-red", s.x, s.y, { size: s.w * 1.4, duration: 800 });
        beam("fx-red", s.x, s.y, s.w + 20, s.y - s.h * 0.12, { duration: 700, width: 6 });
        wash("fx-red", { peak: 0.3, duration: 1100, at: [100, 40] });
        shake(8);
      });
    },

    /* Mahou Shoujo ni Akogarete */
    transmagia(r) {
      const s = spot();
      if (!sosTerm.classList.contains("baiser")) return typeOut(r[0]);
      stamp(r[0], 2.2);
      burst("fx-white fx-big", ["✦", "✧", "·"], 26, s.x, s.y - 30, { reach: 260, duration: 1100 });
      ring("fx-white", s.x, s.y, { size: s.w, duration: 900 });
      stagger(r.slice(1), 450, 160);
    },
    akogare(r) {
      const s = spot(r[0]);
      typeOut(r[0]);
      rise("fx-pink fx-big", ["♥", "✦", "♡"], 12, { from: { x: s.left + 160, y: s.top }, spread: 160, lift: 70, wait: 1400 });
    },
    whip(r) {
      const s = spot(r[0]);
      slash("fx-white", s.y, -4);
      shake(5);
      const thing = deco("", "art", r[0]);
      play(thing, ["  [ ▓▓▓▓ ]", "  [ ▓▓▓▓ ]", "  [ ▓▓▓▓ ]", "  [ ◉▓▓▓ ]", "  [ ◉▓▓◉ ]", " \\[ ◉▓▓◉ ]/", "  [ ◉▓▓◉ ]", " \\[ ◉▓▓◉ ]/"], 170, () => hop(thing, 7));
      stagger(r.slice(1), 650, 250);
    },
    venalita(r) {
      typeOut(r[0]);
      stagger(r.slice(1), 1300, 500);
    },
    tresmagia(r, arg, who) {
      const s = spot();
      if (who === "magenta") {
        ring("fx-pink", s.x, s.y, { size: 300, duration: 1200 });
        return rise("fx-pink", ["+", "✦"], 12, { fast: 1400, slow: 2400, wait: 800 });
      }
      if (who === "azure") {
        tint("hue-rotate(55deg) brightness(1.25)", 2000);
        return fall("fx-white", ["✦", "·", "˙", "*"], 30, { slow: 2800, wait: 1400 });
      }
      if (who === "sulfur") {
        shake(8);
        return tint("brightness(2)", 280);
      }
      ["fx-pink", "fx-blue", "fx-gold"].forEach((cls, i) => {
        stamp(r[i], 2, i * 330);
        const at = spot(r[i]);
        ring(cls, at.left + 60, at.y, { size: 260, duration: 900, delay: i * 330 });
      });
      stagger(r.slice(3), 1150, 200);
    },
    leopard(r) {
      stagger(r.slice(1), 900, 120);
      later(900, () => {
        const s = spot(r[1]);
        burst(["fx-gold fx-big", "fx-red fx-big", "fx-white"], ["✦", "▪", "·", "◆"], 34, s.left + 30, s.y, { reach: 320, duration: 1000 });
        tint("brightness(2.4)", 260);
        shake(9);
      });
    },
    alice(r) {
      // the log shrinks to the size of a toy, and is let go again
      sosLog.style.transformOrigin = "0 100%";
      later(600, () =>
        sosLog.animate([{ transform: "scale(1)" }, { transform: "scale(0.62)", offset: 0.25 }, { transform: "scale(0.62)", offset: 0.8 }, { transform: "scale(1)" }], { duration: 3200, easing: "ease-in-out" })
      );
      stagger(r.slice(1), 500, 500);
    },
    locomusica(r) {
      const s = spot();
      stamp(r[0], 1.6);
      [0, 200, 400, 600].forEach((delay) => ring("fx-pink", s.x, s.y, { size: s.w * 0.9, duration: 1000, delay }));
      rise("fx-pink fx-big", NOTES, 10, { from: { x: s.w * 0.3, y: s.y - 8 }, spread: s.w * 0.25, lift: s.h, wait: 900 });
      later(300, () => shake(6));
    },
    enormita(r) {
      const s = spot(r[1] || r[0]);
      if (r[1]) grow(r[1], "✦", "✧", 900);
      stamp(r[0], 1.5);
      later(900, () => burst("fx-white", ["✦", "✧"], 10, s.left + 50, s.y, { reach: 100, duration: 900 }));
    },
    merch(r) {
      hop(r[0], 6);
      countUp(r[0], 600);
    },
    yogumo(r) {
      if (r.length < 3) return;
      // a web opens from the top corner: spokes first, then the rings between them
      const s = spot();
      [100, 115, 131, 148, 164, 178].forEach((angle, i) => {
        const t = `translate(${s.w.toFixed(1)}px, 0px) rotate(${angle}deg)`;
        mote("fx-bar fx-white", "", [
          { transform: `${t} scaleX(0)`, opacity: 0.7 },
          { transform: `${t} scaleX(0.55)`, opacity: 0.7, offset: 0.2 },
          { transform: `${t} scaleX(0.55)`, opacity: 0.7, offset: 0.8 },
          { transform: `${t} scaleX(0.55)`, opacity: 0 },
        ], { duration: 3600, delay: i * 60, easing: "ease-out" });
      });
      [0.22, 0.42, 0.64, 0.88].forEach((k, i) => {
        const scale = `scale(${((s.w * k) / 400).toFixed(3)})`;
        mote("fx-ring fx-white", "", [kf(s.w, 0, 0.6, "scale(0.03)"), { ...kf(s.w, 0, 0.6, scale), offset: 0.2 }, { ...kf(s.w, 0, 0.6, scale), offset: 0.8 }, kf(s.w, 0, 0, scale)], {
          duration: 3200,
          delay: 400 + i * 110,
          easing: "ease-out",
        });
      });
      stamp(r[0], 2.2);
      stagger(r.slice(1), 500, 200);
    },
    verita(r) {
      stagger(r.slice(1), 250, 260);
    },
    giveup: (r) => typeOut(r[0]),
    majiyabe(r) {
      stamp(r[0], 1.8);
      shake(5);
      kanji("魔", "fx-pink", { peak: 0.14, duration: 1200 });
    },
    lord(r) {
      const stars = deco("", "art gold", r[0]);
      play(stars, ["  ✦ ✦ ✦ ✦", "  ✦ ✦ ✦ ✦", "  ✦ ✦ ✦ ✦", "  ✦ ✦ ✦ ✧", "  ✦ ✦ ✧ ✧", "  ✦ ✧ ✧ ✧", "  ✧ ✧ ✧ ✧"], 240, () => fall("fx-gold fx-big", ["✦"], 4, { slow: 1400, spin: 200 }));
      stagger(r.slice(1), 1500, 150);
    },
    starfall(r) {
      // four stars are counted out, then they come down, and hers come out
      const row = deco("", "art gold", r[0]);
      stagger(r.slice(1), 1750, 260);
      play(row, ["  ✦", "  ✦ ✦", "  ✦ ✦ ✦", "  ✦ ✦ ✦ ✦", "  ✦ ✦ ✦ ✦", "  ✧ ✧ ✧ ✧"], 380, () => {
        const s = spot(row);
        const p = spot();
        [0, 1, 2, 3].forEach((i) => {
          const x = s.left + 16 + i * 15;
          mote("fx-gold fx-big", "✦", [kf(x, s.top, 1, "rotate(0deg) scale(1)"), kf(x + 40 + i * 30, p.h + 20, 1, `rotate(${200 + i * 60}deg) scale(1.8)`)], { duration: 700 + i * 110, delay: i * 90, easing: "ease-in" });
        });
        later(800, () => {
          shake(7);
          burst("fx-white fx-big", ["✦", "✧"], 24, p.x, p.y - 20, { reach: 340, duration: 1300 });
        });
      });
    },
    gigant() {
      sosLog.style.transformOrigin = "0 100%";
      sosLog.animate([{ transform: "scale(1)" }, { transform: "scale(1.4)", offset: 0.35 }, { transform: "scale(1.4)", offset: 0.6 }, { transform: "scale(0.8)", offset: 0.82 }, { transform: "scale(1)" }], { duration: 2600, easing: "ease-in-out" });
      later(700, () => shake(6));
    },
    leberblume: () => (theme() === "paper" ? tint("brightness(2)", 900) : tint("brightness(0.25)", 1800)),
    voixforte(r) {
      const s = spot();
      stamp(r[0], 1.8);
      for (let i = 0; i < 7; i++) {
        const y = rnd(20, s.h - 60);
        mote("fx-pink", pick(NOTES), [kf(-40, y, 1, "scale(1)"), kf(s.w * 0.5, y + rnd(-20, 20), 1, "scale(4.5)"), kf(s.w + 60, y, 1, "scale(6)")], { duration: 900, delay: i * 150, easing: "ease-in" });
      }
      [300, 700, 1100].forEach((ms) => later(ms, () => shake(7)));
    },
    deadlybomber(r) {
      const s = spot();
      [0, 180, 360, 540, 720].forEach((ms) =>
        later(ms, () => {
          burst(["fx-gold fx-big", "fx-red fx-big", "fx-white"], ["✦", "▪", "·", "◆"], 18, rnd(60, s.w - 60), rnd(30, s.h - 40), { reach: 200, duration: 800 });
          shake(8);
        })
      );
      later(720, () => tint("brightness(2.4)", 260));
      stagger(r.slice(1), 900, 150);
    },
    gunpla(r) {
      const kit = deco("", "art", r[0]);
      play(kit, ["  [ ::::: ]", "  [ ::::: ]", "  [ ::. ]  |", "  [ . ]  |o|", "         |o|/", "        \\|o|/", "        \\|o|/"], 220, () => hop(kit, 6));
    },
    roboko(r) {
      scramble(r[0], 800);
      stagger(r.slice(1), 900, 150);
    },
    vatz(r) {
      const s = spot(r[0]);
      hop(r[0], 7);
      rise("fx-pink", ["♥", "♡"], 6, { from: { x: s.left + 60, y: s.top }, spread: 50, lift: 50, wait: 800 });
    },
    otaku(r) {
      const s = spot(r[0]);
      stamp(r[0], 2);
      rise("fx-pink", ["♡", "♥", "✦"], 10, { from: { x: s.left + 70, y: s.y }, spread: 90, lift: 170 });
    },
    mahoako(r) {
      stamp(r[0], 1.8);
      fall(["fx-white", "fx-pink"], ["★", "☆", "·"], 18, { slow: 2600, wait: 1000, spin: 200 });
      stagger(r.slice(1), 350, 220);
    },

    /* KonoSuba */
    explosion(r) {
      if (!r[1].classList.contains("red")) return hop(r[0]);
      // the mana gathers, then everything goes at once: the terminal, and the page under it
      const s = spot();
      const x = s.w * 0.55;
      const y = s.h * 0.45;
      typeOut(r[0], 1000);
      [0, 250, 500, 750].forEach((delay) => ring(delay % 500 ? "fx-gold" : "fx-red", x, y, { size: 520, duration: 620, delay, inward: true }));
      stamp(r[1], 3, 1250);
      stagger(r.slice(2), 2300, 300);
      later(1250, () => {
        tint("brightness(3.2)", 420);
        burst(["fx-gold fx-big", "fx-red fx-big", "fx-white fx-big"], ["✦", "◆", "▪", "·", "▬"], 70, x, y, { reach: 620, duration: 1500 });
        [0, 120, 260].forEach((delay, i) => ring(i === 1 ? "fx-gold" : "fx-red", x, y, { size: s.w * (1.1 + i * 0.4), duration: 1000, delay }));
        shake(16);
        kanji("爆", "fx-red", { peak: 0.55, duration: 900, from: 2.2 });
        ripple(y, 16);
        later(380, () => shake(10));
        sosTerm.animate([0, -14, 12, -9, 7, -4, 2, 0].map((d) => ({ transform: `translate(${d}px, ${-d * 0.6}px)` })), { duration: 700 });
        wash("fx-white fx-flat", { peak: 0.85, duration: 520, hold: 0.1 });
        wash("fx-red", { peak: 0.4, duration: 2600, delay: 300, hold: 0.3 });
      });
      later(1900, () => rise("fx-white", ["·", "˙", "°"], 22, { fast: 1800, slow: 3200, wait: 900 }));
    },
    carry(r) {
      if (r.length < 3) return;
      const steps = deco("", "art", r[0]);
      play(steps, Array.from({ length: 9 }, (_, i) => `  ${". ".repeat(i + 1)}`).concat("  . . . . . . . . .  home"), 230);
      stagger(r.slice(1), 600, 700);
    },
    score(r) {
      if (r.length < 4) return;
      const text = r[0].textContent;
      play(r[0], Array.from({ length: 12 }, () => text.replace(/\d+ points/, `${Math.floor(rnd(40, 100))} points`).replace(/(points)\. .*/, "$1. …")).concat(text), 70);
      stamp(r[1], 1.8, 1000);
      stamp(r[2], 2.2, 1500);
      stagger(r.slice(3), 2000, 150);
    },
    walk(r) {
      const steps = deco("", "art", r[0]);
      play(steps, Array.from({ length: 8 }, (_, i) => `  ${"· ·   ".repeat(i + 1)}`), 220);
      stagger(r.slice(1), 500, 600);
    },
    confess(r) {
      const s = spot(r[0]);
      typeOut(r[0], 1500);
      stagger(r.slice(1), 2200, 900);
      later(2200, () => shake(3));
      later(1500, () => rise("fx-red", ["♥"], 1, { from: { x: s.left + 190, y: s.top }, lift: 60, wait: 0 }));
    },
    morethanfriends(r) {
      // two stars come almost together, and stop there
      const s = spot(r[0]);
      const y = s.top - 14;
      const mid = s.left + 150;
      [-1, 1].forEach((side) =>
        mote(side < 0 ? "fx-gold fx-big" : "fx-red fx-big", "✦", [kf(mid + side * 170, y, 0), kf(mid + side * 60, y, 1), kf(mid + side * 9, y, 1), { ...kf(mid + side * 9, y, 1), offset: 0.85 }, kf(mid + side * 9, y, 0)], { duration: 3600, easing: "ease-out" })
      );
      typeOut(r[0], 1200);
      stagger(r.slice(1), 1500, 200);
    },
    wagana(r) {
      stamp(r[0], 2.4);
      tint("brightness(2)", 260);
      shake(4);
      stagger(r.slice(1), 450, 300);
    },
    kazuma: (r) => typeOut(r[0]),
    steal(r) {
      const s = spot();
      stamp(r[0], 2);
      mote("fx-gold fx-big", r[1].textContent.includes("Pixcoin") ? "◉" : ">", [kf(s.x + 20, s.y - 8, 1, "rotate(0deg)"), kf(s.w * 0.5, s.y - 120, 1, "rotate(360deg)"), kf(s.w + 20, 10, 0, "rotate(720deg)")], { duration: 900, easing: "ease-in" });
    },
    aqua(r) {
      const s = spot(r[0]);
      hop(r[0], 6);
      for (let i = 0; i < 14; i++) {
        const x = s.left + rnd(10, 260);
        mote("fx-blue", pick(["╎", "'", "·"]), [kf(x, s.top + 6, 0), kf(x, s.top + 16, 1), kf(x, s.top + 80, 0)], { duration: 900, delay: i * 130, easing: "ease-in" });
      }
    },
    partytrick() {
      const s = spot();
      [0.25, 0.5, 0.75].forEach((k, i) =>
        later(i * 200, () => rise("fx-blue fx-big", ["∘", "°", "·", "˚"], 12, { from: { x: s.w * k, y: s.h - 10 }, spread: 26, lift: s.h * 0.8, fast: 900, slow: 1700, wait: 700 }))
      );
    },
    darkness(r, arg, lalatina) {
      if (lalatina) {
        stamp(r[0], 1.8);
        return shake(5);
      }
      slash("fx-white", 30, 9); // high, wide, and nowhere near the prompt
      stagger(r.slice(1), 600, 300);
    },
    toad(r) {
      const frog = deco("", "art", r[0]);
      play(frog, ["  ( o‿o )           A", "  ( o‿o )           A", "  ( o‿o )~~~~~~~~~~~A", "  ( o‿o )~~~~~~~A", "  ( o‿o )~~~A", "  ( o‿A )", "  ( o‿o )  *gulp*"], 260, () => hop(frog, 5));
      stagger(r.slice(1), 1700, 150);
    },
    cabbages() {
      const s = spot();
      for (let i = 0; i < 12; i++) fly("fx-green fx-big", ["(@)", "(@)~"], { y: rnd(20, s.h - 50), duration: rnd(1400, 2600), delay: i * 140, wave: rnd(4, 14), back: i % 3 === 0, pad: 60 });
    },
    tractor: () => fly("fx-white", ["[▓▓]=o", "[▓▓]=O"], { y: spot().y - 34, duration: 9000, pad: 80 }),
    blessing(r) {
      stamp(r[0], 2);
      rise("fx-gold fx-big", ["✦", "·"], 20, { fast: 1400, slow: 2600, wait: 900 });
    },
    vanir(r) {
      glitch(500);
      typeOut(r[0], 1200);
      stagger(r.slice(1), 1400, 200);
    },
    yunyun(r) {
      const s = spot(r[0]);
      hop(r[0], 5);
      bolt("fx-blue", s.left + 90, s.y, { delay: 150 });
      stagger(r.slice(1), 900, 200);
    },
    verdia(r) {
      const s = spot();
      stamp(r[0], 1.8);
      shake(8);
      bolt("fx-red", s.x + 80, s.y - 10);
      bolt("fx-red", s.w * 0.7, s.h * 0.5, { delay: 180 });
    },
    chomusuke: () => fly("fx-white", ["=^..^=~", "=^..^= ~"], { y: spot(sosLog).top + 20, duration: 3000, wave: 10, pad: 70 }),

    /* Re:Zero */
    returnbydeath(r) {
      sosLog.animate([{ opacity: 0, filter: "blur(6px) brightness(3)" }, { opacity: 1, filter: "blur(0) brightness(1)" }], { duration: 1200, easing: "ease-out" });
      kanji("死", "fx-red", { peak: 0.5, duration: 1100, from: 0.8 });
      sweep("fx-white", { down: true, back: true, peak: 0.2, duration: 900, delay: 200 });
      stagger(r.slice(1), 1100, 250);
    },
    tell(r) {
      const s = spot();
      stagger(r.slice(1), 700, 500);
      later(700, () => {
        tint("grayscale(1) brightness(0.45)", 2000);
        [0, 200, 400].forEach((delay) => ring("fx-white", s.x, s.y, { size: 420, duration: 900, delay, inward: true }));
        later(700, () => shake(5));
      });
    },
    rem(r) {
      r[0].animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0.1 }], { duration: 1700 });
      stagger(r.slice(1), 900, 500);
    },
    fromzero(r) {
      typeOut(r[0], 700);
      stagger(r.slice(1), 1100, 300);
      later(1100, () => typeOut(r[1], 1600));
    },
    emilia(r) {
      stamp(r[0], 2.2);
      fall("fx-white", ["✦", "*", "·"], 22, { slow: 2800, wait: 1400 });
      stagger(r.slice(1), 400, 250);
    },
    puck(r) {
      hop(r[0], 6);
      if (r[0].textContent.startsWith("PUCK")) fall("fx-white", ["*", "·"], 12, { slow: 2600, wait: 1000 });
    },
    door(r) {
      const door = deco("", "art", r[0]);
      const found = r[0].textContent.includes("bookshelves");
      play(door, ["  ┌──┐", "  ┌──┐", "  ┌─╱", "  ┌╱ ", found ? "  ┌╱  ✦" : "  ┌╱  ·"], 150);
      r[0].before(door);
      stagger(r, 600, 200);
      if (found) later(600, () => tint("brightness(1.7)", 600));
    },
    ram(r) {
      const s = spot(r[0]);
      stamp(r[0], 1.4);
      slash("fx-white", s.y + 10, -3);
      slash("fx-white", s.y - 8, 2, 90);
    },
    sloth(r) {
      glitch(900);
      shake(6);
      stagger(r.slice(1), 900, 200);
      later(900, () => stamp(r[1], 1.5));
    },
    whale: () => sosLog.animate([{ filter: "blur(0)" }, { filter: "blur(3px) brightness(1.4)", offset: 0.35 }, { filter: "blur(3px) brightness(1.4)", offset: 0.6 }, { filter: "blur(0)" }], { duration: 2400 }),
    reinhard(r) {
      stamp(r[0], 1.8);
      slash("fx-gold", spot().h * 0.5, -3, 150);
      later(250, () => tint("brightness(2.2)", 320));
      stagger(r.slice(1), 700, 250);
    },
    roswaal: (r) => typeOut(r[0], 2600),
    appa(r) {
      const s = spot(r[0]);
      const x = s.left - 17;
      mote("fx-red", "●", [kf(x, s.top, 1), kf(x, s.top - 32, 1), kf(x, s.top - 44, 1), kf(x, s.top - 32, 1), kf(x, s.top, 0)], { duration: 800, easing: "ease-in-out" });
    },
    satella(r) {
      const s = spot();
      stagger(r, 0, 420);
      tint("brightness(0.4)", 2600);
      wash("fx-pink", { peak: 0.2, duration: 2800, hold: 0.5, at: [(s.x / s.w) * 100, (s.y / s.h) * 100] });
      [600, 1000, 1400].forEach((delay) => ring("fx-pink", s.x, s.y, { size: 460, duration: 1000, delay, inward: true }));
    },
    echidna(r) {
      const s = spot(r[0]);
      rise("fx-white", ["~", "∽", "˜"], 6, { from: { x: s.left + 60, y: s.top }, spread: 50, lift: 46, wait: 900 });
    },
    subaru(r) {
      stamp(r[0], 1.7);
      ring("fx-gold", spot().w * 0.5, 0, { size: 300, duration: 1200 });
    },
    otto() {
      const y = spot().y - 30;
      fly("fx-green", ["·ˑ·", "ˑ·ˑ"], { y, duration: 5000, pad: 40 });
      fly("fx-green", ["ˑ·", "·ˑ"], { y: y - 40, duration: 6500, back: true, pad: 40 });
    },
    checkpoint(r) {
      const s = spot();
      typeOut(r[0]);
      ring("fx-white", s.x, s.y, { size: 200, duration: 900, inward: true });
      later(800, () => pulse(sosPrompt, 1.3));
    },

    /* Umineko */
    seagulls(r) {
      const y = spot().h * 0.3;
      typeOut(r[0], 900);
      [0, 500, 1100].forEach((delay, i) => fly("fx-white", ["~v~", "-v-"], { y: y + i * 26, duration: 3600 + i * 500, wave: 8, delay, pad: 60 }));
      stagger(r.slice(1), 900, 300);
    },
    epitaph(r) {
      stamp(r[0], 1.5);
      typeOut(r[1], 900);
      // by number, so the lines themselves can be reworded freely
      const n = Number((r[0].textContent.match(/\d+/) || [0])[0]);
      if (n === 10) rise("fx-gold", ["ж", "ж", "·"], 30, { slow: 3400, wait: 1600 });
      else if (n === 9) tint("brightness(0.4)", 1800);
    },
    goldenland(r) {
      tint("sepia(0.6) brightness(1.4)", 2800);
      wash("fx-gold", { peak: 0.32, duration: 4600, hold: 0.5, at: [50, 100] });
      rise("fx-gold", ["ж", "ж", "ж", "·"], 44, { slow: 3800, wait: 2000 });
      stagger(r.slice(1), 700, 500);
    },
    ingot(r) {
      if (r[0].className !== "gold") return;
      const s = spot(r[0]);
      stamp(r[0], 1.8);
      burst("fx-gold", ["✦", "·"], 14, s.left + 60, s.top, { reach: 90 });
    },
    beatrice(r) {
      const s = spot();
      typeOut(r[0], 1500);
      stagger(r.slice(1), 1500, 400);
      later(1500, () =>
        mote("fx-gold", "ж", [kf(s.w * 0.7, 20, 0), kf(s.w * 0.5, s.y - 70, 1), kf(s.left + 60, s.y - 30, 1), kf(s.left + 16, s.y - 10, 1), kf(s.left + 16, s.y - 10, 1), kf(s.left + 16, s.y - 10, 0)], {
          duration: 3200,
          easing: "ease-in-out",
        })
      );
    },
    ahaha(r) {
      typeOut(r[0], 900);
      later(900, () => {
        shake(7);
        r[0].style.transformOrigin = "0 60%";
        r[0].animate([{ transform: "scale(1)" }, { transform: "scale(1.3)" }, { transform: "scale(1)" }], { duration: 520 });
      });
    },
    useless(r) {
      stamp(r[0], 2);
      shake(5);
      stamp(r[1], 1.6, 350);
      stagger(r.slice(2), 700, 200);
    },
    flip: () =>
      sosLog.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(180deg)", offset: 0.25 }, { transform: "rotate(180deg)", offset: 0.75 }, { transform: "rotate(360deg)" }], {
        duration: 2800,
        easing: "ease-in-out",
      }),
    closedroom(r) {
      const s = spot();
      stagger(r, 0, 600);
      stamp(r[1], 1.5, 600);
      ring("fx-red", s.x, s.y, { size: 520, duration: 900, delay: 500, inward: true });
    },
    blue(r) {
      if (!r[1] || r[1].className !== "red") return;
      stamp(r[1], 1.7, 300);
      slash("fx-red", spot(r[0]).top + 8, 0, 300);
      later(350, () => shake(4));
      stagger(r.slice(2), 700, 200);
    },
    devilsproof(r) {
      if (r[1]) scramble(r[1], 800);
      kanji("証", "fx-red", { peak: 0.12, duration: 1600 });
      rise("fx-gold", ["ж", "·"], 8, { slow: 3200, wait: 1000 });
    },
    withoutlove(r) {
      typeOut(r[0], 1100);
      kanji("愛", "fx-red", { peak: 0.16, duration: 2400 });
      rise("fx-gold", ["ж", "·", "˙"], 12, { slow: 3400, wait: 1400 });
      stagger(r.slice(1), 1100, 400);
    },
    knox(r) {
      stamp(r[0], 1.5);
      slash("fx-red", spot(r[0]).top + 8, 0, 120);
    },
    dlanor(r) {
      const h = spot().h;
      wash("fx-red", { peak: 0.28, duration: 1300, delay: 200, at: [30, 40] });
      wash("fx-blue", { peak: 0.28, duration: 1300, delay: 420, at: [70, 55] });
      stamp(r[0], 2);
      cut("fx-red", h * 0.4, -12, 200);
      slash("fx-blue", h * 0.55, 12, 420);
      kanji("死", "fx-red", { peak: 0.14, duration: 1500, delay: 200 });
      later(450, () => shake(7));
      stagger(r.slice(1), 700, 300);
    },
    erika(r) {
      const s = spot();
      [0.25, 0.5, 0.75].forEach((k, i) => slash("fx-white", s.h * k, i % 2 ? 4 : -4, 500 + i * 160));
      stagger(r.slice(1), 500, 700);
    },
    bernkastel(r) {
      const text = r[0].textContent;
      const m = text.match(/[\d,]+/);
      if (m) {
        const n = Number(m[0].replace(/,/g, ""));
        play(r[0], Array.from({ length: 16 }, (_, k) => text.replace(m[0], Math.round((n * (k + 1)) / 16).toLocaleString("en-US"))), 60);
      }
      stagger(r.slice(1), 1100, 400);
    },
    lambdadelta(r) {
      stamp(r[0], 1.8);
      fall(["fx-pink", "fx-gold", "fx-white"], ["●", "◆", "✦", "o"], 30, { slow: 2200, spin: 200 });
    },
    featherine(r) {
      typeOut(r[0], 1200);
      stagger(r.slice(1), 1200, 300);
      later(1300, () => scramble(r[1], 700));
    },
    ange(r) {
      typeOut(r[0], 1400);
      wash("fx-blue", { peak: 0.16, duration: 3600, hold: 0.55, at: [50, 0] });
      fall("fx-white", ["'", "`", "·"], 12, { slow: 4200, fast: 2600, wait: 1800, spin: 240 });
      stagger(r.slice(1), 1600, 700);
    },
    maria(r) {
      hop(r[0], 7);
      later(520, () => hop(r[0], 7));
      stagger(r.slice(1), 700, 300);
    },
    sakutarou(r) {
      const s = spot(r[0]);
      hop(r[0], 9);
      rise("fx-gold", ["♪", "✦"], 5, { from: { x: s.left + 110, y: s.top }, spread: 30, lift: 40, wait: 500 });
    },
    stakes(r) {
      const s = spot();
      stagger(r, 0, 250);
      // seven stakes, one after another, into the prompt
      for (let i = 0; i < 7; i++) beam("fx-red", s.w * (0.08 + i * 0.14), -10, s.x + (i - 3) * 14, s.y, { duration: 420, delay: 300 + i * 90, width: 3 });
      later(300 + 6 * 90 + 120, () => {
        shake(7);
        burst("fx-red", ["▼", "·", "˙"], 12, s.x, s.y, { reach: 120, duration: 800 });
      });
      kanji("杭", "fx-red", { peak: 0.13, duration: 1700 });
      stamp(r[2], 1.5, 800);
    },
    chiester(r) {
      const s = spot();
      stagger(r, 0, 450);
      later(900, () => {
        mote("fx-gold fx-big", "✦", [kf(-20, 40, 1), kf(s.w * 0.7, 40, 1), kf(s.w * 0.7, s.h * 0.55, 1), kf(s.w * 0.3, s.h * 0.55, 1), kf(s.left + 20, s.y - 8, 1), kf(s.left + 20, s.y - 8, 0)], {
          duration: 1100,
          easing: "linear",
        });
        ring("fx-gold", s.left + 20, s.y, { size: 180, duration: 700, delay: 1000 });
      });
    },
    ronove(r) {
      const s = spot(r[0]);
      typeOut(r[0], 1100);
      rise("fx-white", ["~", "∽"], 5, { from: { x: s.left + 90, y: s.top }, spread: 40, lift: 40, wait: 1400 });
    },
    gaap(r) {
      const moved = r[1] && r[1].nextElementSibling;
      if (!moved || moved === r[2]) return;
      const s = spot(moved);
      ring("fx-pink", s.left + 40, s.top - 110, { size: 120, duration: 700 });
      moved.animate([{ transform: "translateY(-120px)", opacity: 0 }, { transform: "translateY(5px)", opacity: 1, offset: 0.8 }, { transform: "none", opacity: 1 }], {
        duration: 700,
        delay: 400,
        fill: "backwards",
        easing: "ease-in",
      });
      ring("fx-pink", s.left + 40, s.top + 8, { size: 120, duration: 700, delay: 900 });
    },
    mackerel: () => fly("fx-blue", ["><(((º>", "><(((°>"], { y: spot().h * 0.45, duration: 3200, wave: 10, pad: 90 }),
    furniture(r) {
      typeOut(r[0], 1200);
      stamp(r[1], 1.6, 1500);
      later(1500, () => shake(3));
      stagger(r.slice(2), 2100, 300);
    },
    kinzo(r) {
      typeOut(r[0], 1000);
      later(1000, () => shake(9));
      stagger(r.slice(1), 1300, 300);
    },
    rokkenjima(r) {
      stagger(r, 0, 220);
      fall("fx-blue", ["╱", "/"], 46, { fast: 450, slow: 900, wait: 2000, lean: -70 });
    },
    candy(r) {
      stagger(r, 0, 700);
      later(1400, () => {
        const s = spot(r[1]);
        burst("fx-gold", ["✦", "·"], 10, s.left + 60, s.top, { reach: 60 });
      });
    },
    candyAnswer(r) {
      if (r.length < 2) return;
      stamp(r[0], 1.6);
      if (r[0].className === "gold") rise("fx-gold", ["ж", "✦", "·"], 22, { slow: 3200, wait: 1200 });
      else tint("grayscale(1)", 1800);
      stagger(r.slice(1), 500, 400);
    },
    will(r) {
      const s = spot();
      stamp(r[0], 1.5);
      burst("fx-gold", ["ж", "·"], 18, s.w * 0.5, s.h * 0.4, { reach: 220, duration: 1500 });
      stagger(r.slice(1), 500, 300);
    },

    /* Nekopara */
    nekopara(r) {
      const s = spot();
      typeOut(r[0], 600);
      stamp(r[1], 1.6, 700);
      stagger(r.slice(2), 1100, 300);
      // paw prints cross the screen, left foot then right
      for (let i = 0; i < 9; i++) {
        const x = s.w * (0.12 + i * 0.09);
        const y = s.h * (0.82 - i * 0.05) + (i % 2 ? 16 : 0);
        mote("fx-pink fx-big", "∴", [kf(x, y, 0), kf(x, y, 1), kf(x, y, 1), kf(x, y, 0)], { duration: 1900, delay: 300 + i * 230 });
      }
    },
    lasoleil(r) {
      stamp(r[0], 1.4);
      stagger(r.slice(1), 200, 180);
    },
    cake(r) {
      const dropped = r.find((row) => row.className === "err");
      hop(r[0]);
      if (dropped) {
        stamp(dropped, 2, 600);
        later(600, () => shake(8));
      } else if (r[1] && r[1].className !== "dim") {
        const s = spot(r[0]);
        burst("fx-gold", ["✦", "·"], 10, s.left + 80, s.top, { reach: 70 });
      }
    },
    chocola(r) {
      const s = spot(r[0]);
      hop(r[0], 8);
      later(520, () => hop(r[0], 8));
      rise("fx-pink", ["♥", "✦"], 6, { from: { x: s.left + 140, y: s.top }, spread: 70, lift: 70, wait: 700 });
    },
    vanilla(r) {
      typeOut(r[0], 1500);
      later(700, () => sweep("fx-green", { peak: 0.14, duration: 700 }));
    },
    box(r) {
      const b = deco("", "art", r[0]);
      play(b, ["  ┌───────┐", "  ┌───────┐  …", "  ┌───^─^─┐", "  ┌─^─^───┐", "  /\\_/\\  /\\_/\\"], 420);
      stagger(r.slice(1), 600, 700);
    },
    bell(r) {
      if (!r[0].textContent.includes("Chirin")) return stamp(r[0], 1.4);
      const s = spot(r[0]);
      hop(r[0], 8);
      [0, 260].forEach((delay) => ring("fx-gold", s.left + 30, s.top + 8, { size: 150, duration: 900, delay }));
    },
    answer(r) {
      if (r[0].className === "gold") {
        const s = spot(r[1] || r[0]);
        wash("fx-gold", { peak: 0.3, duration: 2400, hold: 0.4 });
        fall("fx-gold", ["✦", "·", "˙"], 22, { slow: 2400, wait: 900 });
        [300, 560].forEach((delay) => ring("fx-gold", s.left + 30, s.top + 8, { size: 150, duration: 900, delay }));
        stagger(r.slice(1), 400, 400);
      } else if (r[0].textContent.includes("Spot on")) hop(r[0], 7);
      else if (r[0].textContent.includes("not quite")) shake(3);
    },
    pat(r) {
      const s = spot(r[0]);
      grow(r[1], "▮", "▯", 500);
      rise("fx-pink", ["♥"], 2, { from: { x: s.left + 50, y: s.top }, spread: 24, lift: 44, wait: 300 });
    },
    azuki(r) {
      const s = spot(r[0]);
      stamp(r[0], 1.6);
      shake(3);
      burst("fx-red", ["!", "#", "·"], 7, s.left + 50, s.y, { reach: 70, duration: 600 });
    },
    coconut(r) {
      const s = spot();
      typeOut(r[0], 800);
      stamp(r[1], 2, 900);
      stagger(r.slice(2), 1300, 200);
      later(900, () => {
        shake(8);
        burst("fx-white", ["▪", "◆", "·"], 14, s.w * 0.5, s.h * 0.6, { reach: 90 });
      });
    },
    catfight(r) {
      const s = spot();
      stagger(r, 0, 500);
      [300, 700, 1100].forEach((delay) =>
        later(delay, () => {
          burst(["fx-white", "fx-pink"], ["*", "✦", "#", "!"], 16, s.w * 0.6, s.h * 0.5, { reach: 110, duration: 700 });
          shake(5);
        })
      );
    },
    maple(r) {
      const s = spot(r[0]);
      typeOut(r[0], 1000);
      rise("fx-gold", NOTES, 8, { from: { x: s.left + 120, y: s.top }, spread: 90, lift: 90, wait: 1200 });
    },
    cinnamon(r) {
      const s = spot(r[0]);
      typeOut(r[0], 1400);
      rise("fx-pink", ["○", "°", "。"], 6, { from: { x: s.left + 120, y: s.top }, spread: 70, lift: 70, wait: 1500 });
    },
    shigure(r) {
      typeOut(r[0], 900);
      stagger(r.slice(1), 1000, 300);
      later(1000, () => wash("fx-white fx-flat", { peak: 0.7, duration: 260, hold: 0.05 }));
    },
    cacao: (r) => stagger(r, 0, 500),
    kashou: (r) => typeOut(r[0], 900),
    nya(r) {
      const s = spot(r[0]);
      hop(r[0], 6);
      rise("fx-pink", ["♪", "♡"], 5, { from: { x: s.left + 50, y: s.y }, spread: 50, lift: 120 });
    },
    catnip() {
      sosLog.animate([0, 2, -2, 1.5, -1.5, 1, -1, 0].map((k) => ({ transform: `rotate(${k}deg)` })), { duration: 3200, easing: "ease-in-out" });
      rise("fx-green", ["✿", "˚", "·"], 16, { slow: 3000, wait: 1400 });
    },
    laser(r) {
      const s = spot();
      const pts = Array.from({ length: 10 }, () => [rnd(s.w * 0.08, s.w * 0.92), rnd(s.h * 0.14, s.h * 0.9)]);
      stagger(r.slice(1), 600, 500);
      mote("fx-dot fx-red", "", pts.map(([x, y]) => kf(x, y, 1)), { duration: 4600, easing: "ease-in-out" });
      // and two of them go after it, a beat behind
      mote("fx-white fx-big", "=^..^=", pts.map(([x, y]) => kf(x - 46, y + 16, 1)), { duration: 4600, delay: 300, easing: "ease-in-out" });
      mote("fx-pink fx-big", "=^..^=", pts.map(([x, y]) => kf(x + 10, y + 34, 1)), { duration: 4600, delay: 560, easing: "ease-in-out" });
    },
    yarn() {
      const y = spot().h * 0.8;
      fly("fx-pink fx-big", ["(@)~~", "(@)~-", "(@)-~"], { y, duration: 3000, pad: 90 });
      later(450, () => fly("fx-white fx-big", ["=^..^=", "=^.-^="], { y: y - 4, duration: 3000, pad: 90 }));
    },
    emote() {
      [...sosLog.children].slice(-40).forEach((row, i) =>
        row.animate([0, -3, 0, 3, 0].map((k) => ({ transform: `translateY(${k}px)` })), { duration: 1400, iterations: 3, delay: i * 60, easing: "ease-in-out" })
      );
    },
    sayori(r) {
      stamp(r[0], 1.4);
      sweep("fx-pink", { peak: 0.16, duration: 800 });
    },

    /* Tomodachi Game */
    tomodachi(r) {
      stamp(r[0], 1.8);
      typeOut(r[1], 1200);
      stagger(r.slice(2), 1300, 500);
    },
    debt(r) {
      const text = r[0].textContent;
      const m = text.match(/[\d,]+/);
      const n = Number(m[0].replace(/,/g, ""));
      play(r[0], Array.from({ length: 18 }, (_, k) => text.replace(m[0], Math.round((n * (k + 1)) / 18).toLocaleString("en-US"))), 50);
      wash("fx-red", { peak: 0.2, duration: 1800, at: [20, 15] });
      stagger(r.slice(1), 950, 300);
    },
    pay(r) {
      const s = spot(r[0]);
      hop(r[0]);
      burst("fx-gold", ["◉", "¥", "·"], 6, s.left + 50, s.y, { reach: 70, duration: 700, gravity: 0.8 });
    },
    kokkuri(r) {
      const s = spot(r[1]);
      const no = r[2].className === "err";
      const y = s.top + 22;
      const mid = s.left + 100;
      const end = s.left + (no ? 172 : 28);
      stagger(r.slice(2), 2300, 400);
      mote("fx-gold fx-big", "◎", [kf(mid, y, 0), kf(mid, y, 1), kf(mid - 8, y + 2, 1), kf(mid + 10, y - 2, 1), kf(mid - 4, y, 1), kf(end, y, 1), kf(end, y, 1), kf(end, y, 0)], { duration: 3600, easing: "ease-in-out" });
      if (no) later(2300, () => { shake(6); wash("fx-red", { peak: 0.25, duration: 1400 }); });
    },
    kageguchi(r) {
      stagger(r, 0, 500);
      later(500, () => typeOut(r[1], 1300));
    },
    hideandseek: (r) => stagger(r, 0, 350),
    seek(r) {
      if (r[0].className !== "gold") return hop(r[0], 4);
      const s = spot(r[0]);
      stamp(r[0], 2);
      ring("fx-gold", s.left + 20, s.top + 8, { size: 200, duration: 900 });
      stagger(r.slice(1), 500, 400);
    },
    yuichi(r) {
      typeOut(r[0], 1200);
      stamp(r[1], 1.8, 1700);
      stagger(r.slice(2), 2500, 300);
      later(1700, () => {
        tint("brightness(0.45) contrast(1.4)", 2400);
        wash("fx-red", { peak: 0.28, duration: 2400, at: [50, 50] });
      });
    },
    manabu(r) {
      hop(r[0], 8);
      later(520, () => hop(r[0], 8));
      stagger(r.slice(1), 400, 300);
      fall(["fx-gold", "fx-pink", "fx-white"], ["✦", "●", "◆"], 16, { slow: 2200, spin: 200 });
    },
    betray(r) {
      const verdict = r.find((row) => row.className === "err");
      stagger(r, 0, 220);
      if (!verdict) return;
      stamp(verdict, 1.7, r.length * 220);
      later(r.length * 220, () => slash("fx-red", spot(verdict).top + 8, 0));
    },
    five: (r) => stagger(r, 0, 220),
    shibe(r) {
      stamp(r[0], 1.6);
      shake(3);
      const s = spot();
      spotlight(s.x, s.y, { r: 120, duration: 1400, peak: 0.6 });
    },

    /* Toilet-Bound Hanako-kun */
    knock(r) {
      const answer = r.find((row) => row.className === "gold");
      shake(2);
      if (!answer) return;
      const s = spot();
      stagger(r.slice(1), 300, 600);
      later(900, () => {
        wash("fx-white", { peak: 0.22, duration: 3200, hold: 0.5, at: [(s.x / s.w) * 100, (s.y / s.h) * 100] });
        orbit("fx-white", s.x, s.y, 70 * Math.min(1.8, big()), 4200, 0);
        orbit("fx-white", s.x, s.y, 70 * Math.min(1.8, big()), 4200, Math.PI);
        fall("fx-red", ["✿", "❀"], 12, { slow: 3200, wait: 1500, spin: 180 });
      });
    },
    grant(r) {
      typeOut(r[0], 900);
      stamp(r[1], 1.5, 1100);
      stagger(r.slice(2), 1700, 300);
    },
    mokke() {
      const s = spot();
      const n = Math.min(7, Number(store.get("vvkami-mokke")) || 1);
      for (let i = 0; i < n; i++) fly("fx-pink fx-big", ["(\\_/)", "(\\^/)"], { y: s.h * (0.55 + (i % 3) * 0.1), duration: 2600 + i * 240, wave: 14, delay: i * 260, pad: 80, back: i % 2 === 1 });
    },
    mermaid() {
      const s = spot();
      wash("fx-blue", { peak: 0.3, duration: 4800, hold: 0.6, at: [50, 100] });
      fall("fx-blue", ["·", "˙", "o"], 30, { slow: 2000, wait: 1200 });
      rise("fx-white", ["○", "°", "o"], 14, { slow: 3200, wait: 2400 });
      fly("fx-blue fx-big", ["><(((°>", "><(((º>"], { y: s.h * 0.6, duration: 4200, wave: 16, delay: 900, pad: 100 });
    },
    daikon(r) {
      stamp(r[1], 2.2, 600);
      later(600, () => shake(7));
      stagger(r.slice(2), 1000, 300);
    },
    sevenwonders(r) {
      const tonight = r.find((row) => row.className === "gold");
      stagger(r, 0, 150);
      if (tonight) later(r.length * 150, () => hop(tonight, 6));
    },
    rumor(r) {
      typeOut(r[0], 500);
      stagger(r.slice(1), 600, 400);
    },
    kou(r) {
      const h = spot().h;
      stamp(r[0], 1.7);
      [[-28, 0.3, 500], [24, 0.45, 560], [-18, 0.6, 620]].forEach(([angle, at, delay]) => slash("fx-gold", h * at, angle, delay));
      later(520, () => {
        wash("fx-gold fx-flat", { peak: 0.5, duration: 320, hold: 0.1 });
        shake(8);
      });
      stagger(r.slice(1), 700, 300);
    },
    tsukasa(r) {
      typeOut(r[0], 700);
      tint("brightness(0.35) contrast(1.3)", 2600);
      stagger(r.slice(1), 1200, 300);
    },
    fouroclock(r) {
      stagger(r, 0, 400);
      if (r[0].className !== "gold") return;
      wash("fx-gold", { peak: 0.22, duration: 4000, hold: 0.5, at: [50, 0] });
      fall("fx-white", ["▯", "▭", "·"], 22, { slow: 3400, wait: 1800, spin: 260 });
    },
    clockkeepers() {
      const s = spot();
      tint("sepia(0.8)", 1800);
      [0, 300, 600].forEach((delay) => ring("fx-gold", s.w * 0.5, s.h * 0.45, { size: 420, duration: 900, delay, inward: true }));
    },
    stairs(r) {
      if (r[0].className !== "err") return hop(r[0], 5);
      glitch(1000);
      shake(9);
      wash("fx-red", { peak: 0.35, duration: 2600, hold: 0.4 });
      tint("contrast(1.5) saturate(0.3)", 2600);
      stagger(r.slice(1), 800, 500);
    },
    hakujoudai() {
      const s = spot();
      const rad = 60 * Math.min(1.8, big());
      orbit("fx-white", s.x, s.y, rad, 6000, 0, 4);
      orbit("fx-white", s.x, s.y, rad, 6000, Math.PI, 4);
    },

    /* The 100 Girlfriends */
    hyakkano(r) {
      stamp(r[0], 1.6);
      const text = r[1].textContent;
      const cut = text.indexOf("Really");
      const reallys = ["Really", "Really, Really", "Really, Really, Really", "Really, Really, Really, Really", "Really, Really, Really, Really, Really Love You!"];
      play(r[1], reallys.map((part) => text.slice(0, cut) + part).concat(text), 260);
      rise("fx-pink", ["♥", "♡"], 26, { slow: 3200, wait: 1600 });
    },
    zing(r) {
      if (r.length < 3 || r[1].textContent !== "ZING!") return hop(r[0], 3);
      const s = spot(r[1]);
      stamp(r[1], 2.6, 250);
      later(250, () => {
        wash("fx-gold fx-flat", { peak: 0.55, duration: 380, hold: 0.1 });
        slash("fx-white", s.h * 0.2, 62);
        slash("fx-gold", s.h * 0.1, 71, 60);
        shake(9);
        bolt("fx-gold", s.left + 40, s.y);
        bolt("fx-pink", s.left + 90, s.y, { delay: 90 });
        burst("fx-pink", ["♥", "♡", "✦"], 18, s.left + 40, s.y, { reach: 180, duration: 1200 });
      });
      stagger(r.slice(2), 700, 300);
    },
    rentaro(r) {
      stagger(r, 0, 500);
      later(500, () => wash("fx-gold", { peak: 0.2, duration: 2400, hold: 0.4, at: [50, 100] }));
      rise("fx-pink", ["♥"], 20, { slow: 3400, wait: 2200 });
    },
    godoflove(r) {
      wash("fx-gold", { peak: 0.3, duration: 3200, hold: 0.5, at: [50, 0] });
      typeOut(r[0], 900);
      stagger(r.slice(1), 1000, 700);
      later(1900, () => shake(3));
    },
    hakari(r) {
      stagger(r, 0, 450);
      rise("fx-pink", ["♥", "♡"], 14, { slow: 3000, wait: 1600 });
    },
    karane(r) {
      shake(7);
      r[0].animate([{ filter: "none" }, { filter: "brightness(1.6)" }, { filter: "none" }], { duration: 500 });
      burst("fx-red", ["#", "!", "＃"], 10, spot(r[0]).left + 60, spot(r[0]).y, { reach: 110, duration: 700 });
    },
    shizuka(r) {
      stagger([r[0]], 0, 0);
      typeOut(r[1], 1400);
      fall("fx-white", ["▯", "▭"], 6, { slow: 3600, wait: 1500, spin: 200 });
    },
    nano(r) {
      const verdict = r[r.length - 2] && /^NANO> (Efficient|Acceptable|Inefficient)/.test(r[r.length - 2].textContent) ? r[r.length - 2] : r[1];
      stagger(r, 0, 90);
      stamp(verdict, 1.5, 320);
    },
    kusuri(r) {
      const potion = r[1] && r[1].dataset.potion;
      rise("fx-green", ["○", "°", "o"], 18, { slow: 2600, wait: 900 });
      if (!potion) return;
      const hold = { duration: 4200, easing: "ease-in-out" };
      if (potion === "small") sosLog.animate([{ transform: "none" }, { transform: "scale(0.55)", offset: 0.2 }, { transform: "scale(0.55)", offset: 0.8 }, { transform: "none" }].map((k) => ({ ...k, transformOrigin: "0 100%" })), hold);
      if (potion === "mirror") sosLog.animate([{ transform: "none" }, { transform: "scaleX(-1)", offset: 0.2 }, { transform: "scaleX(-1)", offset: 0.8 }, { transform: "none" }], hold);
      if (potion === "negative") sosTerm.animate([{ filter: "none" }, { filter: "invert(1) hue-rotate(180deg)", offset: 0.2 }, { filter: "invert(1) hue-rotate(180deg)", offset: 0.8 }, { filter: "none" }], hold);
      if (potion === "wobbly") sosLog.animate([0, 2, -2, 1.5, -1.5, 1, -1, 0].map((deg) => ({ transform: `rotate(${deg}deg) translateY(${Math.abs(deg) * 2}px)` })), hold);
    },
    kurumi(r) {
      stagger(r, 0, 300);
      if (r[1].className === "err") {
        later(300, () => shake(6));
        fall("fx-gold", ["●", "◆", "▲", "◗"], 14, { slow: 2200, wait: 900, spin: 200 });
      }
    },
    kakure(r) {
      r[1].animate([{ opacity: 1, transform: "none" }, { opacity: 1, transform: "none", offset: 0.35 }, { opacity: 0.12, transform: "translateX(14px)" }], { duration: 2200, fill: "forwards", easing: "ease-in" });
      stagger(r.slice(2), 1700, 300);
    },
    chiyo() {
      stagger([...sosLog.children].filter((row) => !row.hasAttribute("aria-hidden")), 0, 22);
    },
    naddy(r) {
      stamp(r[0], 1.5);
      rise(["fx-red", "fx-white", "fx-blue"], ["★", "☆"], 30, { slow: 2800, wait: 1400 });
    },

    /* Madoka Magica */
    kyubey(r) {
      const s = spot(r[0]);
      r[0].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: "ease-out" });
      ring("fx-white", s.left + 70, s.y, { size: 180, duration: 1200 });
      typeOut(r[1], 900);
      stagger(r.slice(2), 1100, 500);
    },
    qbaccept(r) {
      const s = spot(r[1]);
      wash("fx-white fx-flat", { peak: 0.6, duration: 700, hold: 0.15 });
      stagger(r, 0, 450);
      later(450, () => {
        ring("fx-gold", s.left + 30, s.y, { size: 260, duration: 1300 });
        burst("fx-gold", ["✦", "·", "◆"], 22, s.left + 30, s.y, { reach: 170, duration: 1300 });
      });
    },
    qbrefuse(r) {
      stagger(r, 0, 700);
      fall("fx-white", ["·"], 8, { slow: 3200, wait: 1600 });
    },
    soulgem(r) {
      if (!/^Soul Gem/.test(r[0].textContent)) return;
      const s = spot(r[0]);
      if (r[1] && r[1].className === "pink") {
        tint("grayscale(1) brightness(0.5)", 2600);
        stagger(r.slice(1), 1500, 700);
        later(1500, () => {
          wash("fx-pink", { peak: 0.55, duration: 3600, hold: 0.45, at: [50, 0] });
          rise(["fx-pink", "fx-white"], ["✦", "·", "❀"], 34, { slow: 3400, wait: 1800 });
          ring("fx-pink", s.w / 2, s.h * 0.4, { size: 520, duration: 2200 });
        });
        return;
      }
      grow(r[0], "█", "░");
      ring(r[0].className === "gold" ? "fx-gold" : "fx-red", s.left + 60, s.y, { size: 120, duration: 900 });
    },
    griefseed(r) {
      if (r.length < 3) return;
      const s = spot(r[1]);
      [0, 200, 400].forEach((delay) => ring("fx-white", s.left + 60, s.y, { size: 220, duration: 800, delay, inward: true }));
      later(700, () => {
        grow(r[1], "█", "░");
        burst("fx-gold", ["✦", "·"], 14, s.left + 60, s.y, { reach: 120, duration: 900 });
      });
    },
    homura(r) {
      const s = spot();
      tint("grayscale(1)", 2400);
      [0, 250, 500, 750].forEach((delay) => ring("fx-white", s.w * 0.5, s.h * 0.4, { size: 520, duration: 1000, delay, inward: true }));
      sosLog.animate([{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(40px)", opacity: 0.2, offset: 0.4 }, { transform: "translateY(0)", opacity: 1 }], { duration: 1400, easing: "ease-in-out" });
      rise("fx-white", ["·", "˙"], 24, { fast: 700, slow: 1300, wait: 600 });
      stagger(r, 900, 500);
    },
    mami(r) {
      const s = spot(r[0]);
      stamp(r[0], 2.4);
      [-14, -7, 0, 7, 14].forEach((angle, i) => slash("fx-gold", s.y + angle * 3, angle, i * 70));
      later(520, () => {
        wash("fx-gold fx-flat", { peak: 0.6, duration: 420, hold: 0.1 });
        shake(10);
        burst("fx-gold", ["✿", "✦", "〜"], 26, s.w * 0.7, s.y, { reach: 240, duration: 1400 });
      });
      later(900, () => fall("fx-gold", ["〜", "∽", "✿"], 16, { slow: 3000, wait: 1200, spin: 120 }));
      stagger(r.slice(1), 1000, 300);
    },
    sayaka(r) {
      wash("fx-blue", { peak: 0.28, duration: 3600, hold: 0.5, at: [50, 100] });
      rise("fx-blue", NOTES, 18, { slow: 3200, wait: 1800 });
      stagger(r, 0, 900);
    },
    kyoko(r) {
      const s = spot(r[0]);
      stamp(r[0], 1.6);
      slash("fx-red", s.y, -8, 100);
      burst("fx-red", ["●", "◆"], 10, s.left + 50, s.y, { reach: 110, duration: 800 });
      stagger(r.slice(1), 400, 300);
    },
    madoka(r) {
      stamp(r[0], 1.5);
      wash("fx-pink", { peak: 0.32, duration: 3800, hold: 0.5, at: [50, 0] });
      rise(["fx-pink", "fx-white"], ["✦", "·", "❀"], 30, { slow: 3400, wait: 2000 });
      stagger(r.slice(1), 500, 600);
    },
    walpurgis(r) {
      wash("fx-blue", { peak: 0.25, duration: 5200, hold: 0.6, at: [50, 0] });
      sosLog.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(180deg)", offset: 0.2 }, { transform: "rotate(180deg)", offset: 0.8 }, { transform: "rotate(360deg)" }], { duration: 5200, easing: "ease-in-out" });
      fall("fx-white", ["⚙", "✿", "▯", "·"], 26, { slow: 3200, wait: 2600, spin: 360, lean: 120 });
      const s = spot();
      [900, 1700, 3100].forEach((delay, i) => bolt("fx-blue", s.w * (0.25 + i * 0.25), s.h * rnd(0.45, 0.8), { delay }));
      later(900, () => shake(6));
    },
    labyrinth(r) {
      glitch(900);
      tint("sepia(0.8) contrast(1.4)", 4200);
      fall(["fx-white", "fx-red", "fx-gold"], ["✂", "❀", "✿", "☾", "❦", "ᚠ", "ᚱ", "ᛉ"], 34, { slow: 3800, wait: 2600, spin: 400, lean: -60 });
      fly("fx-white fx-big", ["✂", "✁"], { y: spot().h * 0.35, duration: 3600, wave: 22, delay: 600, pad: 80 });
      stagger(r, 0, 600);
    },
    entropy(r) {
      const s = spot();
      scramble(r[0], 900);
      chroma(500);
      ring("fx-white", s.w / 2, s.h / 2, { size: 420, duration: 1200, inward: true });
      stagger(r.slice(1), 1000, 500);
    },
    lawofcycles(r) {
      if (r[0].className !== "pink") return;
      const s = spot();
      stamp(r[0], 1.8);
      wash("fx-pink", { peak: 0.4, duration: 3600, hold: 0.5, at: [50, 0] });
      ring("fx-pink", s.w / 2, s.h * 0.4, { size: 520, duration: 2400 });
      rise(["fx-pink", "fx-white"], ["✦", "·"], 26, { slow: 3200, wait: 1600 });
    },
    charlotte(r) {
      stagger(r, 0, 500);
      fall(["fx-pink", "fx-white", "fx-gold"], ["●", "◆", "▲", "◗", "❀"], 24, { slow: 3000, wait: 2000, spin: 240 });
      if (r[1].className === "err") later(900, () => shake(5));
    },

    /* Second pass: secrets that had no animation of their own */
    count(r, n) {
      if (r[0].classList.contains("dim")) return shake(3);
      const s = spot();
      stamp(r[0], 2);
      kanji(["壱", "弐", "参", "肆"][n - 1] || "壱", n === 4 ? "fx-red" : "fx-gold", { peak: 0.1 + n * 0.03, duration: 900 });
      for (let i = 0; i < n; i++) mote("fx-gold fx-big", "✦", [kf(s.w / 2 + (i - (n - 1) / 2) * 46, s.h * 0.5 + 40, 0, "scale(0.2)"), kf(s.w / 2 + (i - (n - 1) / 2) * 46, s.h * 0.5, 1, "scale(1.3)"), kf(s.w / 2 + (i - (n - 1) / 2) * 46, s.h * 0.5 - 16, 0, "scale(1)")], { duration: 800, delay: i * 70, easing: "ease-out" });
    },
    velvet(r) {
      typeOut(r[0], 900);
      sweep("fx-blue", { down: true, peak: 0.2, duration: 1100 });
      wash("fx-blue", { peak: 0.2, duration: 2600, hold: 0.5 });
      rise("fx-blue", ["ж", "·", "˙"], 16, { slow: 3600, wait: 1200 });
      stagger(r.slice(1), 950, 200);
    },
    catbox(r) {
      const text = r[0].textContent;
      const inside = /alive/.test(text) ? "=^..^=" : /mpty/.test(text) ? "      " : "  ??  ";
      const box = deco("", "art gold", r[0]);
      r[0].before(box);
      const lid = (gap, what) => `  ${gap ? " ╱──────╲" : "┌────────┐"}\n  │ ${what} │\n  └────────┘`;
      play(box, [lid(0, "      "), lid(0, "      "), lid(1, "      "), lid(1, inside), lid(1, inside)], 240, () => {
        const s = spot(box);
        if (/alive/.test(text)) burst("fx-gold", ["♪", "·"], 6, s.left + 70, s.y, { reach: 60, duration: 700 });
        else if (/mpty/.test(text)) flicker(360);
        else ring("fx-white", s.left + 70, s.y, { size: 120, duration: 800, inward: true });
      });
      stagger(r, 900, 300);
    },
    rm(r) {
      scramble(r[0], 500);
      glitch(380);
      nope(r[0]);
    },
    neofetch(r) {
      const lines = r[0].textContent.split("\n");
      play(r[0], lines.map((_, i) => lines.slice(0, i + 1).join("\n")), 70, () => {
        sweep("fx-gold", { peak: 0.14, duration: 700 });
        const s = spot(r[0]);
        burst("fx-gold", ["✦", "✧", "·"], 7, s.left + 60, s.y, { reach: 80, duration: 800 });
      });
    },
    psp(r) {
      const lines = r[0].textContent.split("\n");
      const s = spot(r[0]);
      play(r[0], lines.map((_, i) => lines.slice(0, i + 1).join("\n")), 80, () => {
        const b = spot(r[0]);
        beam("fx-green", b.left, b.y, b.left + Math.min(300, s.w * 0.6), b.y, { duration: 600 });
      });
      stagger(r.slice(1), 500, 200);
    },
    make: (r) => r[0] && nope(r[0]),
    path(r) {
      const s = spot();
      typeOut(r[0], 900);
      kanji("道", "fx-gold", { peak: 0.13, duration: 2000 });
      ring("fx-gold", s.w / 2, s.h / 2, { size: 420, duration: 1100, inward: true });
      spotlight(s.x, s.y, { r: 170, duration: 1900, peak: 0.7 });
      stagger(r.slice(1), 1000, 200);
    },
    kuru() {
      const s = spot();
      burst("fx-white", ["◜", "◝", "◞", "◟"], 12, s.x, s.y - 30, { reach: 120, duration: 1100, gravity: 0 });
    },
    aha(r) {
      stamp(r[0], 1.6);
      kanji("笑", "fx-red", { peak: 0.14, duration: 1200 });
      confetti(30, ["fx-red", "fx-white", "fx-gold"]);
    },
    alibaba(r) {
      scramble(r[0], 700);
      fall("fx-green", ["0", "1", "ｵ", "ﾀ", "ｸ"], 30, { fast: 650, slow: 1400, wait: 1100, trail: 2 });
      if (r[1]) {
        stagger([r[1]], 800);
        later(800, () => hop(r[1], 5));
      }
    },
    titan(r) {
      const s = spot();
      typeOut(r[0], 900);
      kanji("神", "fx-gold", { peak: 0.14, duration: 1900 });
      ring("fx-gold", s.w / 2, s.h / 2, { size: 480, duration: 1200, inward: true });
      later(1100, () => shake(4));
      stagger(r.slice(1), 1100, 200);
    },
    anaxa(r) {
      const s = spot(r[0]);
      stamp(r[0], 1.6);
      if (/Adequate/.test(r[0].textContent)) ring("fx-gold", s.left + 60, s.y, { size: 150, duration: 800 });
      else {
        shake(4);
        cut("fx-white", s.y + 14, -2);
      }
    },
    phainon(r) {
      typeOut(r[0], 1100);
      wash("fx-gold", { peak: 0.18, duration: 3200, hold: 0.5, at: [90, 40] });
      rise("fx-gold", ["·", "˙", "✦"], 10, { slow: 3600, wait: 1500 });
      stagger(r.slice(1), 1200, 300);
    },
    elysiae(r) {
      typeOut(r[0], 1500);
      wash("fx-gold", { peak: 0.22, duration: 4200, hold: 0.55, at: [50, 100] });
      rise("fx-gold", ["ψ", "'", "·", "˙"], 26, { slow: 4400, fast: 2600, wait: 1800 });
      stagger(r.slice(1), 1600, 400);
    },
    demiurge(r) {
      const s = spot();
      scramble(r[0], 900);
      ring("fx-pink", s.w / 2, s.h / 2, { size: 420, duration: 1300, inward: true });
      kanji("無", "fx-pink", { peak: 0.12, duration: 1700, delay: 300 });
      stagger(r.slice(1), 950, 300);
    },
    cat(r) {
      const s = spot(r[0]);
      hop(r[0], 6);
      fly("fx-white", ["=^..^=", "=^.^= "], { y: Math.max(40, s.top - 26), duration: 2600, wave: 3 });
      stagger(r.slice(1), 300, 200);
    },
    oshino(r) {
      typeOut(r[0], 900);
      kanji("怪", "fx-gold", { peak: 0.1, duration: 2000 });
      stagger(r.slice(1), 1000, 300);
    },
    ougi(r) {
      typeOut(r[0], 1100);
      tint("brightness(0.4)", 2400);
      kanji("扇", "fx-white", { peak: 0.12, duration: 2400 });
      if (r[1]) {
        stagger([r[1]], 1200);
        later(1200, () => scramble(r[1], 700));
      }
    },
    vampire(r) {
      if (theme() === "paper") return stagger(r, 0, 400);
      typeOut(r[0], 1500);
      kanji("鬼", "fx-gold", { peak: 0.16, duration: 2400 });
      wash("fx-gold", { peak: 0.22, duration: 2600, hold: 0.5 });
      rise("fx-gold", ["·", "˙", "✦"], 16, { slow: 3200, wait: 1200 });
      stagger(r.slice(1), 1600, 300);
    },
    koma: (r) => stamp(r[0], 2.2),
    love(r) {
      if (r[0].classList.contains("art")) {
        const lines = r[0].textContent.split("\n");
        const s = spot(r[0]);
        play(r[0], lines.map((_, i) => lines.slice(0, i + 1).join("\n")), 110, () => {
          const b = spot(r[0]);
          burst("fx-gold", ["¥", "◉", "·"], 9, b.left + 110, b.y, { reach: 110, duration: 900, gravity: 0.8 });
        });
        rise("fx-pink", ["♡"], 6, { from: { x: s.left + 110, y: s.y }, spread: 80, lift: 160, slow: 2600 });
        return stagger(r.slice(1), 1100, 200);
      }
      typeOut(r[0], 800);
      stagger(r.slice(1), 900, 600);
      later(900 + 600, () => r[2] && hop(r[2], 6));
    },
    farewell(r) {
      if (/失礼/.test(r[0].textContent)) {
        typeOut(r[0], 900);
        if (r[1]) {
          stagger([r[1]], 1300);
          later(1300, () => typeOut(r[1], 1600));
        }
        wash("fx-white", { peak: 0.16, duration: 5200, hold: 0.6, at: [50, 30] });
        later(1500, () => rise("fx-white", ["·", "˙", "✦"], 18, { slow: 4200, wait: 1800 }));
        return stagger(r.slice(2), 3300, 400);
      }
      typeOut(r[0], 800);
      stagger(r.slice(1), 900, 600);
    },
    curry(r) {
      const s = spot(r[0]);
      stagger(r, 0, 300);
      rise("fx-white", ["~", "∿", "˜"], 9, { from: { x: s.left + 60, y: s.y }, spread: 50, lift: 110, slow: 2600 });
      later(500, () => pulse(sosPrompt, 1.25));
      wash("fx-green", { peak: 0.1, duration: 1400, at: [10, 50] });
    },
    date(r) {
      stamp(r[0], 2.2);
      kanji(["日", "月", "火", "水", "木", "金", "土"][new Date().getDay()], "fx-red", { peak: 0.16, duration: 1500 });
      slash("fx-red", spot().h * 0.38, -8);
      if (r[1]) {
        stamp(r[1], 1.8, 320);
        later(320, () => shake(3));
      }
      stagger(r.slice(2), 700, 200);
    },
    stats(r) {
      stagger(r, 0, 150);
      rise("fx-gold", NOTES, 10, { slow: 2600, wait: 900 });
      later(150 * 5, () => sweep("fx-gold", { peak: 0.12, duration: 700 }));
    },
    pancakes(r) {
      typeOut(r[0], 1700);
      later(1750, () => {
        flicker(320);
        shake(3);
      });
      stagger(r.slice(1), 2100, 300);
    },
    jose(r) {
      const s = spot(r[0]);
      countUp(r[0], 600);
      fly("fx-gold", ["o=o>", "o-o>"], { y: Math.max(40, s.top - 24), duration: 1500, wave: 2 });
      burst("fx-pink", ["✿", "❀", "·"], 10, s.left + 70, s.y, { reach: 110, duration: 900 });
      stagger(r.slice(1), 600, 200);
    },
    inmate(r) {
      stamp(r[0], 1.7);
      shake(4);
      kanji("囚", "fx-blue", { peak: 0.14, duration: 1500 });
      if (r[1]) {
        stagger([r[1]], 400);
        later(400, () => countUp(r[1], 700));
      }
      stagger(r.slice(2), 1100, 200);
    },
    fuse(r) {
      if (r.length < 3) return;
      const s = spot(r[0]);
      stamp(r[0], 2);
      cut("fx-white", s.y, 0);
      shake(5);
      kanji("合", "fx-blue", { peak: 0.13, duration: 1500, delay: 200 });
      stagger([r[1]], 500);
      later(500, () => {
        scramble(r[1], 700);
        ring("fx-gold", s.left + 120, spot(r[1]).y, { size: 220, duration: 900 });
      });
      stagger(r.slice(2), 1300, 200);
    },
    reality(r) {
      typeOut(r[0], 1900);
      tint("brightness(1.35) saturate(0.55)", 3600);
      wash("fx-white", { peak: 0.2, duration: 3800, hold: 0.6 });
      rise("fx-white", ["·", "˙", "°"], 14, { slow: 4200, wait: 1600 });
      stagger(r.slice(1), 2000, 500);
    },
    accept(r) {
      if (r.length < 2) return;
      typeOut(r[0], 1100);
      tint("brightness(1.5) saturate(0.4)", 3200);
      wash("fx-white", { peak: 0.28, duration: 3400, hold: 0.6 });
      stagger(r.slice(1), 1300, 300);
    },
    refuse(r) {
      if (!r[0].classList.contains("red")) return;
      const s = spot();
      const cx = s.w / 2;
      const cy = s.h * 0.45;
      stamp(r[0], 2);
      flicker(300);
      shake(9);
      kanji("現", "fx-red", { peak: 0.16, duration: 1500 });
      [-160, -95, -30, 25, 80, 150].forEach((deg, i) => {
        const a = (deg * Math.PI) / 180;
        beam("fx-white", cx, cy, cx + Math.cos(a) * s.w * 0.6, cy + Math.sin(a) * s.w * 0.6, { duration: 700, delay: i * 30, width: 2 });
      });
      burst("fx-white", ["◣", "◢", "◤", "◥", "▪"], 30, cx, cy, { reach: 380, duration: 1300, gravity: 0.7 });
    },
    tartarus(r) {
      stamp(r[0], 1.6);
      countUp(r[0], 500);
      sweep("fx-green", { down: true, back: true, peak: 0.18, duration: 900 });
      rise("fx-green", ["▲", "△", "·"], 12, { slow: 2200, wait: 700 });
      if (r[1] && /Gatekeeper|Reaper/.test(r[1].textContent)) later(900, () => flicker(300));
      stagger(r.slice(1), 600, 200);
    },
    portable(r) {
      stamp(r[0], 1.5);
      wash("fx-blue", { peak: 0.26, duration: 2200, hold: 0.5, at: [8, 50] });
      wash("fx-pink", { peak: 0.26, duration: 2200, hold: 0.5, at: [92, 50] });
      const s = spot();
      beam("fx-white", s.w / 2, 0, s.w / 2, s.h, { duration: 900, width: 2 });
      stagger(r.slice(1), 500, 200);
    },
    condition(r) {
      const s = spot(r[0]);
      stamp(r[0], 1.6);
      if (r[0].classList.contains("err")) tint("brightness(0.55)", 1800);
      else {
        ring("fx-gold", s.left + 60, s.y, { size: 130, duration: 800 });
        rise("fx-gold", NOTES, 5, { from: { x: s.left + 60, y: s.y }, spread: 60, lift: 120 });
      }
      stagger(r.slice(1), 400, 200);
    },
    junpei(r) {
      typeOut(r[0], 700);
      if (!r[1]) return;
      stamp(r[1], 1.8, 900);
      later(900, () => shake(4));
      stagger(r.slice(2), 1300, 200);
    },
    fuuka(r) {
      const s = spot(r[0]);
      typeOut(r[0], 800);
      rise("fx-green", ["°", "o", "O", "☠", "~"], 14, { from: { x: s.left + 80, y: s.y }, spread: 90, lift: 170, slow: 3000 });
      later(900, () => shake(3));
      stagger(r.slice(1), 900, 300);
    },
    steak(r) {
      const s = spot();
      const row = spot(r[0]);
      stamp(r[0], 2);
      shake(4);
      burst("fx-red", ["!", "！"], 6, row.left + 60, row.y, { reach: 70, duration: 600 });
      later(900, () => {
        arcTo("fx-white fx-big", "✦", { x: s.x, y: s.y }, { x: s.w - 50, y: 40 }, { duration: 900, lift: 160, spin: 900 });
        later(900, () => {
          ring("fx-white", s.w - 50, 40, { size: 70, duration: 600 });
          burst("fx-white", ["✧", "·"], 5, s.w - 50, 40, { reach: 40, duration: 600, gravity: 0 });
        });
      });
      stagger(r.slice(1), 500, 200);
    },
    cabbage(r) {
      const s = spot(r[0]);
      typeOut(r[0], 1100);
      fly("fx-green", ["◍", "◎"], { y: s.top + 34, duration: 3200, wave: 2 });
      later(1500, () => flicker(260));
      stagger(r.slice(1), 1500, 300);
    },
    zero(r) {
      const s = spot();
      stamp(r[0], 1.7);
      spotlight(s.x, s.y, { r: 150, duration: 2400 });
      kanji("零", "fx-white", { peak: 0.2, duration: 2200 });
      slash("fx-white", s.h * 0.3, -14, 150);
      stagger(r.slice(1), 600, 300);
    },
    pizza(r) {
      const s = spot(r[0]);
      const p = spot();
      typeOut(r[0], 900);
      arcTo("fx-gold fx-huge", "◔", { x: p.w + 20, y: p.h * 0.3 }, { x: s.left + 40, y: s.y }, { duration: 900, lift: 120, spin: 720 });
      later(900, () => burst("fx-gold", ["▴", "·", "˙"], 9, s.left + 40, s.y, { reach: 80, duration: 800, gravity: 0.8 }));
      stagger(r.slice(1), 1000, 300);
    },
    spin() {
      later(950, () => {
        if (sosTerm.hidden) return;
        shake(8);
        ripple(spot().h * 0.5, 10);
      });
    },
    duomension(r) {
      const s = spot();
      stamp(r[0], 1.5);
      beam("fx-white", s.w / 2, 0, s.w / 2, s.h, { duration: 1000, width: 2 });
      wash("fx-gold", { peak: 0.24, duration: 2200, hold: 0.5, at: [10, 50] });
      wash("fx-blue", { peak: 0.24, duration: 2200, hold: 0.5, at: [90, 50] });
      stagger(r.slice(1), 500, 200);
    },
    tavern(r) {
      stagger(r, 0, 200);
      if (r[1]) later(250, () => typeOut(r[1], 1500));
      later(2100, () => rise("fx-green", ["‥", "·", "˙"], 6, { slow: 2400, wait: 900 }));
    },
    baiser(r) {
      stagger(r, 0, 160);
      fall("fx-white", ["★", "☆", "·"], 16, { slow: 2400, wait: 900, spin: 180 });
      kanji("魔", "fx-white", { peak: 0.1, duration: 1600 });
    },
    hanako(r) {
      flicker(420);
      tint("brightness(0.5)", 1600);
      stagger(r, 300, 500);
    },
  };
  /* ---------- Secrets that know about each other ----------
     After a secret has spoken, it may add a line about another one: who else has been found,
     which skin the terminal wears, what the counters say. The line goes in above the
     "Secret found" row, and its animation gets it with the rest. */
  function aside(text, cls = "dim") {
    const row = print(text, cls);
    const at = printed ? printed.findIndex((r) => r.dataset.found) : -1;
    if (at > -1) {
      printed[at].before(row);
      printed.splice(printed.indexOf(row), 1);
      printed.splice(at, 0, row);
    }
    return row;
  }
  const has = (...ids) => ids.some((id) => foundEggs.has(id));
  const said = (cls) => printed.some((r) => r.className === cls);
  const loopsOnRecord = () => ["vvkami-loop", "vvkami-deaths", "vvkami-cycle", "vvkami-timeline"].reduce((sum, key) => sum + (Number(store.get(key)) || 0), 0);
  const loopNote = (self) => () => {
    if (["loop", "returnbydeath", "cycle", "homura"].filter((id) => id !== self && foundEggs.has(id)).length) {
      aside(`(That makes ${loopsOnRecord().toLocaleString("en-US")} loops on record in this terminal, across every universe it borrows from. Nobody here gets out on the first try.)`);
    }
  };
  const REACT = {
    /* Amphoreus */
    thread: () => has("aglaea") && aside("AGLAEA> I felt that tug all the way in the baths. Kindly behave.", ""),
    mydei: () => has("hyacine") && aside("(Hyacine already gave up telling him to sit still for bandages.)"),
    cyrene: () => has("phainon") && aside("CYRENE> ♪ So you ran into him already? Let me guess—\"just an outlander\" again, right?", "pink"),
    phainon: () => has("khaslana") && aside("(He can tell you already know the other name. His smile softens—thankful you didn't say it out loud.)"),
    anaxa: () => has("ratio") && aside("(Dr. Ratio showed up to \"audit\" the lecture. Neither man has let the other finish a single sentence.)"),
    cerydra: () => has("chess") && aside("(Lelouch challenged her to a match. She coolly asked which expendable piece he thinks he is.)"),
    cipher: () => has("steal") && aside("(Kazuma is furious she pulls that off without even yelling the skill's name.)"),
    castorice: () => has("mydei") && aside("(Mydei offered to shake her hand on the grounds that he'd just get back up. She politely declined—again.)"),
    evernight: () => {
      if (has("pompom", "express")) aside("(Back in the Parlor Car, Pom-Pom did a full double-take—same face, completely wrong palette.)");
      if (loopsOnRecord()) aside((loopsOnRecord() === 1 ? "(Time's Coreflame hums at her side—one loop on record here, and she swears it wasn't her doing.)" : `(Time's Coreflame hums at her side—${loopsOnRecord().toLocaleString("en-US")} loops on record, and she swears none of them were hers.)`));
    },
    danheng: () => has("coffee") && aside("(He still refuses to go anywhere near Himeko's coffee. Permanence has its limits.)"),
    /* Star Rail */
    ratio: () => has("anaxa") && aside("(Word reached him about a scholar on Amphoreus who also hates being interrupted. He's already packing extra chalk.)"),
    coffee: () => has("curry") && aside("(Back in Yongen-Jaya, Sojiro pauses mid-pour with a sudden chill down his spine.)"),
    hack: () => has("alibaba") && aside("(Alibaba's already pinged you three angry messages about the graffiti.)"),
    listen: () => has("starfall") && aside("(Funny—someone else in here counts to four too. Hers ends with the stars coming down.)"),
    sunday: () => has("reality") && aside("(Dr. Maruki made you much the same offer. You know your answer by now.)"),
    naddy: () => has("boothill") && aside("(Boothill tips his cowboy hat from across the terminal. Naddy is literally crying stars and stripes.)"),
    /* Persona */
    curry: () => has("coffee") && aside("(After Himeko's brew, Sojiro's pour-over tastes like pure salvation.)"),
    alibaba: () => has("hack") && aside("ALIBABA> Oh, and tell Silver Wolf to keep her grubby tags off MY logs!", ""),
    reality: () => has("slumber") && aside("(Funny—you already turned down one gilded dream in this terminal.)"),
    contract: () => has("kyubey") && aside("(At least this contract gives you a year and an honest warning. The little white creature offers neither.)"),
    fuuka: () => has("mysteryfood") && aside("(Compared to Mystery Food X, Fuuka's cooking deserves a Michelin star.)"),
    mysteryfood: () => has("fuuka") && aside("(Fuuka just asked for the recipe. Hide it immediately.)"),
    cabbage: () => has("cabbages") && aside("(Over in Axel they pay 10,000 eris a head. Wrong town, Adachi.)"),
    junpei: () => has("erika") && aside("(Furudo Erika just asked to inspect his Ace Detective license. She's smiling. Run, Junpei.)"),
    /* Monogatari and Code Geass */
    donut: () => has("vampire") && aside("(The legendary Iron-Blooded vampire—bribed clean out of your shadow by fried dough.)"),
    wish: (arg) => (arg || "").trim() && has("grant", "kyubey") && aside("(A devil's paw, a bathroom ghost, a little white alien—this terminal's crawling with wish-granters, and not one of them prints the fine print.)"),
    arthur: () => has("nekopara") && aside("(Six catgirls from La Soleil just joined the chase. Somehow this made things worse.)"),
    chess: () => {
      if (has("flip")) aside("(Battler just suggested flipping the chessboard. Lelouch politely told him to get out.)");
      if (has("cerydra")) aside("(Across the board, a northern Imperator pushes a single pawn forward—unimpressed by dramatic masks.)");
    },
    loop: loopNote("loop"),
    cycle: loopNote("cycle"),
    returnbydeath: loopNote("returnbydeath"),
    homura: loopNote("homura"),
    /* KonoSuba and Re:Zero */
    explosion: () => said("red") && has("mami") && aside("(Somewhere across the multiverse, Mami sets down her teacup and gives a polite round of applause.)"),
    aqua: () => has("debt") && aside("(Compared to twenty million yen in Tomodachi Game, her tab is pocket change. Somehow she cries even louder.)"),
    steal: () => {
      if (has("mokke")) aside("(A cluster of Mokke are scribbling frantic notes in the corner.)");
      if (has("cipher")) aside("(Cipher's howling—shouting the skill name *before* picking the pocket is hilarious.)");
    },
    cabbages: () => has("cabbage") && aside("(Adachi took one look and backed away slowly—these cabbages fight back.)"),
    yunyun: () => has("tomodachi") && aside("(Keep Yunyun far, far away from Tomodachi Game—she'd volunteer to pay everyone's debt just to be invited.)"),
    door: () => has("beatrice") && aside("(Wrong Beatrice—Betty would very much like that cackling witch to pipe down, I suppose!)"),
    /* Umineko */
    beatrice: () => has("door") && aside("(Not the tiny librarian—Betty is already fuming at the mix-up, in fact.)"),
    flip: () => has("chess") && aside("(Lelouch glares over his collar—he was three moves from checkmate.)"),
    /* Mahou Shoujo ni Akogarete */
    deadlybomber: () => has("explosion") && aside("(Megumin watches from the hilltop, arms crossed: “All volume, zero incantation. 40 points.”)"),
    /* Tomodachi Game, Hanako-kun, 100 Girlfriends, Madoka */
    debt: () => has("kaiki") && aside("(Kaiki just slid over a business card offering \"debt consolidation.\" Walk away fast.)"),
    grant: () => has("kyubey") && aside("HANAKO> Wait—some creepy white cat already cut you a wish deal? Bet he skipped the part about the price, huh?", ""),
    sevenwonders: () => has("seagulls") && aside("(Funny—*Kamome* means seagull too. If they start crying over this school, stay out of the old building.)"),
    godoflove: () => has("aqua") && aside("(Aqua swears *her* divine paperwork is spotless. Nobody in Axel is backing that claim.)"),
    kurumi: () => /\bcake\b/i.test(cmdHistory.join(" ")) && aside("KURUMI> *munch* ...Okay, fine. You brought cake, so I forgive you.", ""),
    kyubey: () => has("grant", "wish") && aside("(A devil's paw, a bathroom ghost, and now an alien ferret—you *really* should stop taking wish offers from strangers.)"),
    mami: () => {
      if (has("explosion")) aside("(Megumin holds up an 8/10 scorecard: “Flawless poise, not nearly enough crater.”)");
      if (has("echidna")) aside("(Relax—Mami's tea is actually safe to drink.)");
    },
    kyoko: () => has("kurumi") && aside("(Kurumi didn't even wait—she already has both hands out.)"),
    charlotte: () => has("kyoko") && aside("(Kyoko tosses her a snack—rejected on sight. Not cheese.)"),
  };
  /* The general has an opinion on everything her own series left in this terminal. */
  const BAISER_SAYS = {
    akogare: "BAISER> I've become as famous as to even have projects with my name? Hehe ♡",
    whip: "BAISER> Handing me my own crop? Oh my, how obedient ♡",
    venalita: "BAISER> Venalita... What are you planning?",
    tresmagia: (arg, who) =>
      who === "magenta" ? "BAISER> Oh, keep that dazzling smile up, Magenta... I want to see how long it survives today~"
        : who === "azure" ? "BAISER> Always so composed and elegant, Azure. Hah ♡"
        : who === "sulfur" ? "BAISER> Fufu, terrifying as ever, Sulfur! You're at your very best when you're angry ♡"
        : "BAISER> Look at that entrance—Magenta nailed the landing two degrees sharper than last week! ...*Ahem!* Tremble before Enormita, this will finally be the day we defeat you, Tres Magia!",
    leopard: "BAISER> Leoparde keeps blowing up things inside... Maybe I should ask Venalita to make another Hotel...",
    alice: "BAISER> Good girl, Alice. Just remember to let our guest out of the dollhouse before bedtime.",
    locomusica: "BAISER>Someone call Leber please... I can't hear anymore!",
    enormita: "BAISER> I'm the one signing promotions now. Bring me more Magical Girl info and I'll give you a raise ♡",
    merch: "BAISER> Whose shelf? Never heard of her. ...And keep your fingerprints off those limited-edition acrylic stands.",
    verita: "BAISER> More and more Magical girls showing me their true self, ah ♡, is this heaven? ",
    majiyabe: "BAISER> ...EH?!",
    lord: "BAISER> Lord Enorme... Imitatio...Truly, what a lovely development~",
    gigant: "BAISER> Sister! The ceiling—watch the ceiling!",
    leberblume: "BAISER> Leberblume, I've been searching for you...please stop Loco before she kills us all !",
    voixforte: "BAISER> ...Well, nobody ever said raw firepower had to stay on pitch...",
    deadlybomber: "BAISER> LEOPARDE! No hotel for you~",
    roboko: "BAISER> Sometimes I wonder if my powers are too scary?",
    vatz: "BAISER> Oh, please do send them right over! I'll wait right here~",
    otaku: "BAISER> Pure slander! ...What do you mean there's an identical tag on my bag? Total coincidence!",
    mahoako: "BAISER> A show about admiring magical girls? Hmph—sounds utterly frivolous. (...Wait, Season 2 when?)",
    baiser: "BAISER> This TruEKami guy seems like he really enjoyes my name...Wait, he? ",
    explosion: "BAISER> That staff, that unyielding single-minded devotion...! *Gasp*—no, wrong genre, pull yourself together, Utena!",
    mami: "BAISER> Ribbons, golden muskets, impeccable veteran grace... *sigh*—a magical girl from another league entirely. I'm taking notes.",
    madoka: "BAISER> Pure pink, unstoppable hope... *gulp*. She's so...CUTE!",
    giveup: "BAISER> Is it wrong if I want to see them hurt more? It's intoxicating ♡",
    starfall: "BAISER> Another fan of Magical Girls? HeHe~ They truly are the best, right?",
    sayaka: "Baiser>...",
  };
  /* The Velvet Room and a Fool's mask colour a few answers too. */
  const VELVET_SAYS = {
    evoker: "IGOR> Quite the direct approach. Here, we have always preferred a gentler turn of the cards.",
    contract: "IGOR> Ah, you kept your copy. Rest assured, I have mine right here.",
    inmate: "JUSTINE> The Inmate is already standing inside the Velvet Room, Caroline. Put the baton down.",
    marie: "MARGARET> Oh, she drops those everywhere. I've been keeping every last one—do keep it between us.",
    sleep: "(Can't go to sleep in here—falling asleep is how you ended up in the cell.)",
    arcana: "IGOR> Heh heh... The Arcana never lie, though I confess they rarely take such an interest in source code.",
  };
  const FOOL_SAYS = {
    aha: "AHA> Hahaha, one of mine! ...Wait, are you? Doesn't matter—even funnier!",
    mourning: "(They catch sight of your mask and sob twice as loud. Fools and Mourners will never mix.)",
    zero: "(Two masks stacked on one face. The Black Knights will salute whichever one is facing forward.)",
    tavern: "(A couple of Fools down the bar raise their glasses—one of their own just walked in.)",
  };
  function react(name, args) {
    if (!printed.length || !printed.some((r) => !r.dataset.found)) return;
    if (REACT[name]) REACT[name](...args);
    const skin = masked ? FOOL_SAYS : baiserOn ? BAISER_SAYS : velvet ? VELVET_SAYS : null;
    const line = skin && skin[name];
    if (line) {
      const text = typeof line === "function" ? line(...args) : line;
      aside(text, text.startsWith("(") ? "dim" : "");
    }
  }
  /* Every secret hands its rows to its animation. An animation never breaks a secret. */
  Object.keys(SECRETS).forEach((name) => {
    const secret = SECRETS[name];
    SECRETS[name] = (...args) => {
      const outer = printed;
      printed = [];
      const out = secret(...args);
      try {
        react(name, args);
      } catch (err) {
        console.warn("terminal reaction", name, err);
      }
      const rows = printed;
      printed = outer;
      if (rows.length && ANIM[name] && fxOn()) {
        try {
          ANIM[name](rows, ...args);
        } catch (err) {
          console.warn("terminal animation", name, err);
        }
      }
      return out;
    };
  });

  /* What the visitor types, and the secret it reaches. */
  const SECRET_WORDS = {
    1: () => SECRETS.count(1), one: () => SECRETS.count(1),
    2: () => SECRETS.count(2), two: () => SECRETS.count(2),
    3: () => SECRETS.count(3), three: () => SECRETS.count(3),
    4: () => SECRETS.count(4), four: () => SECRETS.count(4),
    yes: SECRETS.yuki, y: SECRETS.yuki, yeah: SECRETS.yuki, mieteru: SECRETS.yuki,
    "はい": SECRETS.yuki, "ああ": SECRETS.yuki, "みえてる": SECRETS.yuki, "見えてる": SECRETS.yuki,
    hello: SECRETS.hello, hi: SECRETS.hello, yuki: SECRETS.hello,
    sudo: SECRETS.sudo, su: SECRETS.sudo,
    kamimashita: SECRETS.kamimashita, "噛みました": SECRETS.kamimashita, "かみました": SECRETS.kamimashita,
    moon: SECRETS.moon,
    arcana: SECRETS.arcana, tarot: SECRETS.arcana, fortune: SECRETS.arcana,
    velvet: SECRETS.velvet,
    red: SECRETS.red, blue: SECRETS.blue,
    catbox: SECRETS.catbox,
    loop: SECRETS.loop,
    rm: SECRETS.rm,
    neofetch: SECRETS.neofetch,
    psp: SECRETS.psp,
    make: SECRETS.make,
    baiser: SECRETS.baiser,
    warp: SECRETS.warp, pull: SECRETS.warp, gacha: SECRETS.warp,
    power: SECRETS.power, stamina: SECRETS.power,
    express: SECRETS.express, astral: SECRETS.express,
    pompom: SECRETS.pompom, "pom-pom": SECRETS.pompom, pom: SECRETS.pompom,
    path: SECRETS.path, aeon: SECRETS.path,
    trashcan: SECRETS.trashcan, trash: SECRETS.trashcan, bin: SECRETS.trashcan,
    kuru: SECRETS.kuru, kurukuru: SECRETS.kuru, herta: SECRETS.kuru,
    coffee: SECRETS.coffee, himeko: SECRETS.coffee,
    aha: SECRETS.aha,
    hack: SECRETS.hack, silverwolf: SECRETS.hack,
    listen: SECRETS.listen, kafka: SECRETS.listen,
    weight: SECRETS.weight, crab: SECRETS.weight, hitagi: SECRETS.weight,
    stapler: SECRETS.stapler, staple: SECRETS.stapler,
    snail: SECRETS.snail, mayoi: SECRETS.snail, lost: SECRETS.snail,
    wish: SECRETS.wish, paw: SECRETS.wish, monkey: SECRETS.wish, kanbaru: SECRETS.wish,
    snake: SECRETS.snake, nadeko: SECRETS.snake,
    cat: SECRETS.cat, nya: SECRETS.cat, neko: SECRETS.cat, hanekawa: SECRETS.cat,
    donut: SECRETS.donut, doughnut: SECRETS.donut, shinobu: SECRETS.donut, "ドーナツ": SECRETS.donut,
    oshino: SECRETS.oshino, meme: SECRETS.oshino, save: SECRETS.oshino,
    kaiki: SECRETS.kaiki, pay: SECRETS.kaiki, money: SECRETS.kaiki,
    ougi: SECRETS.ougi,
    yokoku: SECRETS.yokoku, "次回予告": SECRETS.yokoku, sisters: SECRETS.yokoku, karen: SECRETS.yokoku, tsukihi: SECRETS.yokoku,
    tore: SECRETS.tore, "蕩れ": SECRETS.tore,
    vampire: SECRETS.vampire, "kiss-shot": SECRETS.vampire, kissshot: SECRETS.vampire,
    koma: SECRETS.koma, kuro: SECRETS.koma, aka: SECRETS.koma, "黒": SECRETS.koma, "赤": SECRETS.koma,
    tilt: SECRETS.tilt, shaft: SECRETS.tilt,
    farewell: SECRETS.farewell, goodbye: SECRETS.farewell, bye: SECRETS.farewell, sayonara: SECRETS.farewell, daisuki: SECRETS.farewell, "大好き": SECRETS.farewell, "さよなら": SECRETS.farewell,
    love: SECRETS.love, hachikuji: SECRETS.love, price: SECRETS.love, 298: SECRETS.love, "愛": SECRETS.love,
    sleep: SECRETS.sleep, bed: SECRETS.sleep, morgana: SECRETS.sleep, mona: SECRETS.sleep,
    callingcard: SECRETS.callingcard, card: SECRETS.callingcard, calling: SECRETS.callingcard,
    nav: SECRETS.nav, navi: SECRETS.nav, navigator: SECRETS.nav, metanav: SECRETS.nav,
    allout: SECRETS.allout, holdup: SECRETS.allout, hold: SECRETS.allout, aoa: SECRETS.allout,
    onemore: SECRETS.onemore, "1more": SECRETS.onemore, baton: SECRETS.onemore,
    curry: SECRETS.curry, leblanc: SECRETS.curry, sojiro: SECRETS.curry,
    date: SECRETS.date, today: SECRETS.date, calendar: SECRETS.date, takeyourtime: SECRETS.date,
    stats: SECRETS.stats, social: SECRETS.stats,
    pancakes: SECRETS.pancakes, pancake: SECRETS.pancakes, akechi: SECRETS.pancakes,
    jose: SECRETS.jose, flowers: SECRETS.jose, mementos: SECRETS.jose,
    security: SECRETS.security, alert: SECRETS.security,
    inmate: SECRETS.inmate, igor: SECRETS.inmate, twins: SECRETS.inmate, caroline: SECRETS.inmate, justine: SECRETS.inmate,
    fuse: SECRETS.fuse, fusion: SECRETS.fuse,
    reality: SECRETS.reality, maruki: SECRETS.reality, accept: (a) => (qbOffer ? SECRETS.qbaccept(a) : SECRETS.accept(a)), refuse: (a) => (qbOffer ? SECRETS.qbrefuse(a) : SECRETS.refuse(a)),
    showtime: SECRETS.showtime,
    alibaba: SECRETS.alibaba, futaba: SECRETS.alibaba, medjed: SECRETS.alibaba,
    flamechase: SECRETS.flamechase, flame: SECRETS.flamechase, coreflame: SECRETS.flamechase, coreflames: SECRETS.flamechase,
    titan: SECRETS.titan, titans: SECRETS.titan,
    kephale: SECRETS.kephale, okhema: SECRETS.kephale, dawn: SECRETS.kephale,
    mem: SECRETS.mem,
    mydei: SECRETS.mydei, mydeimos: SECRETS.mydei, kremnos: SECRETS.mydei,
    anaxa: (arg) => SECRETS.anaxa(arg, false), anaxagoras: (arg) => SECRETS.anaxa(arg, true),
    cycle: SECRETS.cycle, recurrence: SECRETS.cycle, 33550336: SECRETS.cycle,
    phainon: SECRETS.phainon,
    khaslana: (arg) => SECRETS.khaslana(arg, false), ode: (arg) => SECRETS.khaslana(arg, true), burn: (arg) => SECRETS.khaslana(arg, false),
    elysiae: SECRETS.elysiae, aedes: SECRETS.elysiae, wheat: SECRETS.elysiae,
    cyrene: SECRETS.cyrene,
    ely: SECRETS.ely, elysia: SECRETS.ely,
    written: SECRETS.written, aswritten: SECRETS.written, story: SECRETS.written,
    ripples: SECRETS.ripples, ripple: SECRETS.ripples,
    demiurge: SECRETS.demiurge,
    neikos: (arg) => SECRETS.codes(arg, "neikos"), neikos496: (arg) => SECRETS.codes(arg, "neikos"),
    philia: (arg) => SECRETS.codes(arg, "philia"), philia093: (arg) => SECRETS.codes(arg, "philia"),
    dream: SECRETS.dream, penacony: SECRETS.dream, dreampool: SECRETS.dream,
    sunday: SECRETS.sunday, wake: SECRETS.wake, awake: SECRETS.wake,
    clockie: SECRETS.clockie,
    goldenhour: SECRETS.goldenhour, golden: SECRETS.goldenhour,
    button: SECRETS.button, sparkle: SECRETS.button, press: SECRETS.press,
    allin: SECRETS.allin, aventurine: SECRETS.allin, gamble: SECRETS.allin, bet: SECRETS.allin,
    boothill: SECRETS.boothill,
    acheron: SECRETS.acheron,
    firefly: SECRETS.firefly, sam: SECRETS.firefly,
    ratio: SECRETS.ratio, duck: SECRETS.ratio, chalk: SECRETS.ratio,
    soulglad: SECRETS.soulglad, drink: SECRETS.soulglad, gallagher: SECRETS.soulglad,
    robin: SECRETS.robin, sing: SECRETS.robin,
    origami: SECRETS.origami, tweet: SECRETS.origami,
    coin: SECRETS.coin, coins: SECRETS.coin, pixcoin: SECRETS.coin,
    arcade: SECRETS.arcade, insert: SECRETS.arcade, play: SECRETS.arcade,
    phantasmoon: SECRETS.phantasmoon, games: SECRETS.phantasmoon,
    instant: SECRETS.instant, ahainstant: SECRETS.instant, elation: SECRETS.instant,
    mask: SECRETS.mask, fool: SECRETS.mask,
    mourning: SECRETS.mourning, actor: SECRETS.mourning,
    duomension: SECRETS.duomension, city: SECRETS.duomension,
    imagenae: SECRETS.imagenae,
    tavern: SECRETS.tavern, worldsend: SECRETS.tavern, planarcadia: SECRETS.tavern,
    geass: SECRETS.geass, obey: SECRETS.geass, command: SECRETS.geass,
    zero: SECRETS.zero,
    pizza: SECRETS.pizza, cc: SECRETS.pizza, "c.c.": SECRETS.pizza, cheese: SECRETS.pizza,
    orange: SECRETS.orange, jeremiah: SECRETS.orange,
    live: SECRETS.live,
    chess: SECRETS.chess, checkmate: SECRETS.chess,
    hail: SECRETS.hail, britannia: SECRETS.hail,
    requiem: SECRETS.requiem,
    spin: SECRETS.spin, spinzaku: SECRETS.spin, suzaku: SECRETS.spin,
    arthur: SECRETS.arthur,
    crane: SECRETS.crane, cranes: SECRETS.crane, nunnally: SECRETS.crane,
    guren: SECRETS.guren, kallen: SECRETS.guren,
    transmagia: SECRETS.transmagia, trans: SECRETS.transmagia, transform: SECRETS.transmagia, utena: SECRETS.transmagia,
    akogare: SECRETS.akogare, akogarete: SECRETS.akogare, gush: SECRETS.akogare, gushing: SECRETS.akogare, fan: SECRETS.akogare, "あこがれて": SECRETS.akogare,
    whip: SECRETS.whip, crop: SECRETS.whip,
    venalita: SECRETS.venalita, vena: SECRETS.venalita,
    tresmagia: (arg) => SECRETS.tresmagia(arg), tres: (arg) => SECRETS.tresmagia(arg), magia: (arg) => SECRETS.tresmagia(arg),
    magenta: (arg) => SECRETS.tresmagia(arg, "magenta"), azure: (arg) => SECRETS.tresmagia(arg, "azure"), sulfur: (arg) => SECRETS.tresmagia(arg, "sulfur"),
    leopard: SECRETS.leopard, leoparde: SECRETS.leopard, kiwi: SECRETS.leopard,
    alice: SECRETS.alice, nero: SECRETS.alice, neroalice: SECRETS.alice, korisu: SECRETS.alice, dollhouse: SECRETS.alice,
    locomusica: SECRETS.locomusica, loco: SECRETS.locomusica, musica: SECRETS.locomusica,
    enormita: SECRETS.enormita, evil: SECRETS.enormita,
    merch: SECRETS.merch, shelf: SECRETS.merch, goods: SECRETS.merch,
    namesake: SECRETS.baiser, magiabaiser: SECRETS.baiser,
    yogumo: SECRETS.yogumo, tobari: SECRETS.yogumo, spider: SECRETS.yogumo, trueform: SECRETS.yogumo, "夜蜘蛛の帳": SECRETS.yogumo,
    verita: SECRETS.verita, laverita: SECRETS.verita, veritas: SECRETS.verita,
    giveup: SECRETS.giveup, surrender: SECRETS.giveup,
    majiyabe: SECRETS.majiyabe, majiyabeze: SECRETS.majiyabe, "まじやべーぜ": SECRETS.majiyabe,
    lord: SECRETS.lord, enorme: SECRETS.lord, lordenorme: SECRETS.lord,
    fall: SECRETS.starfall, starfall: SECRETS.starfall, otosu: SECRETS.starfall, decided: SECRETS.starfall, kimeta: SECRETS.starfall, "堕とす": SECRETS.starfall, "決めた": SECRETS.starfall,
    gigant: SECRETS.gigant, sister: SECRETS.gigant, sistergigant: SECRETS.gigant,
    leberblume: SECRETS.leberblume, leber: SECRETS.leberblume, nemo: SECRETS.leberblume,
    voixforte: SECRETS.voixforte, voix: SECRETS.voixforte, zukkyun: SECRETS.voixforte, louder: SECRETS.voixforte,
    deadlybomber: SECRETS.deadlybomber, bomber: SECRETS.deadlybomber, bombs: SECRETS.deadlybomber,
    gunpla: SECRETS.gunpla, apology: SECRETS.gunpla, sorry: SECRETS.gunpla,
    roboko: SECRETS.roboko, robot: SECRETS.roboko,
    vatz: SECRETS.vatz,
    otaku: SECRETS.otaku, "厄介オタク": SECRETS.otaku,
    explosion: SECRETS.explosion, megumin: SECRETS.explosion, bakuretsu: SECRETS.explosion, "爆裂": SECRETS.explosion, "エクスプロージョン": SECRETS.explosion,
    carry: SECRETS.carry, piggyback: SECRETS.carry, onbu: SECRETS.carry,
    score: SECRETS.score, points: SECRETS.score, grade: SECRETS.score, nice: SECRETS.score, sommelier: SECRETS.score,
    walk: SECRETS.walk, stroll: SECRETS.walk,
    confess: SECRETS.confess, confession: SECRETS.confess, sukidesu: SECRETS.confess,
    morethanfriends: SECRETS.morethanfriends, friends: SECRETS.morethanfriends, lovers: SECRETS.morethanfriends, kazumin: SECRETS.morethanfriends,
    wagana: SECRETS.wagana, waga: SECRETS.wagana, introduce: SECRETS.wagana, "我が名は": SECRETS.wagana,
    kazuma: SECRETS.kazuma, kazutrash: SECRETS.kazuma, kuzuma: SECRETS.kazuma,
    steal: SECRETS.steal,
    aqua: SECRETS.aqua, debt: SECRETS.aqua,
    partytrick: SECRETS.partytrick, trick: (a) => (candyAsked ? SECRETS.candyAnswer(a, "trick") : SECRETS.partytrick(a)), party: SECRETS.partytrick,
    darkness: (arg) => SECRETS.darkness(arg, false), lalatina: (arg) => SECRETS.darkness(arg, true),
    toad: SECRETS.toad, toads: SECRETS.toad, frog: SECRETS.toad,
    cabbages: SECRETS.cabbages, harvest: SECRETS.cabbages, lettuce: SECRETS.cabbages,
    tractor: SECRETS.tractor, truck: SECRETS.tractor, "truck-kun": SECRETS.tractor,
    blessing: SECRETS.blessing, konosuba: SECRETS.blessing, shukufuku: SECRETS.blessing,
    vanir: SECRETS.vanir, moi: SECRETS.vanir,
    yunyun: SECRETS.yunyun, rival: SECRETS.yunyun,
    verdia: SECRETS.verdia, dullahan: SECRETS.verdia, castle: SECRETS.verdia,
    chomusuke: SECRETS.chomusuke, pet: SECRETS.chomusuke,
    returnbydeath: SECRETS.returnbydeath, rbd: SECRETS.returnbydeath, die: SECRETS.returnbydeath, shinimodori: SECRETS.returnbydeath, "死に戻り": SECRETS.returnbydeath,
    tell: SECRETS.tell, explain: SECRETS.tell,
    rem: SECRETS.rem,
    fromzero: SECRETS.fromzero, zerokara: SECRETS.fromzero, rezero: SECRETS.fromzero, "ゼロから": SECRETS.fromzero,
    emilia: SECRETS.emilia, emt: SECRETS.emilia,
    puck: SECRETS.puck,
    door: SECRETS.door, betty: SECRETS.door, beako: SECRETS.door, library: SECRETS.door,
    ram: SECRETS.ram, barusu: SECRETS.ram,
    sloth: SECRETS.sloth, petelgeuse: SECRETS.sloth, betelgeuse: SECRETS.sloth, brain: SECRETS.sloth,
    whale: SECRETS.whale, whitewhale: SECRETS.whale,
    reinhard: SECRETS.reinhard,
    roswaal: SECRETS.roswaal,
    appa: SECRETS.appa, ringa: SECRETS.appa, apple: SECRETS.appa,
    satella: SECRETS.satella, witch: SECRETS.satella,
    echidna: SECRETS.echidna, tea: SECRETS.echidna,
    subaru: SECRETS.subaru, natsuki: SECRETS.subaru,
    otto: SECRETS.otto,
    checkpoint: SECRETS.checkpoint, savepoint: SECRETS.checkpoint,
    seagulls: SECRETS.seagulls, seagull: SECRETS.seagulls, umineko: SECRETS.seagulls, gulls: SECRETS.seagulls, "うみねこ": SECRETS.seagulls,
    epitaph: SECRETS.epitaph, twilight: SECRETS.epitaph, portrait: SECRETS.epitaph,
    goldenland: SECRETS.goldenland, butterfly: SECRETS.goldenland, butterflies: SECRETS.goldenland,
    ingot: SECRETS.ingot, gold: SECRETS.ingot, tentons: SECRETS.ingot,
    beatrice: SECRETS.beatrice, beato: SECRETS.beatrice,
    ahaha: SECRETS.ahaha, ahahaha: SECRETS.ahaha, cackle: SECRETS.ahaha,
    useless: SECRETS.useless, battler: SECRETS.useless, dame: SECRETS.useless, zenzendame: SECRETS.useless,
    flip: SECRETS.flip, chessboard: SECRETS.flip,
    closedroom: SECRETS.closedroom, lockedroom: SECRETS.closedroom, misshitsu: SECRETS.closedroom,
    devilsproof: SECRETS.devilsproof, proof: SECRETS.devilsproof,
    withoutlove: SECRETS.withoutlove, nolove: SECRETS.withoutlove,
    knox: SECRETS.knox, decalogue: SECRETS.knox,
    dlanor: SECRETS.dlanor, diethedeath: SECRETS.dlanor,
    erika: SECRETS.erika, ducttape: SECRETS.erika, tape: SECRETS.erika,
    bernkastel: SECRETS.bernkastel, bern: SECRETS.bernkastel, miracle: SECRETS.bernkastel,
    lambdadelta: SECRETS.lambdadelta, lambda: SECRETS.lambdadelta, certainty: SECRETS.lambdadelta,
    featherine: SECRETS.featherine, aurora: SECRETS.featherine,
    ange: SECRETS.ange,
    maria: SECRETS.maria, uu: SECRETS.maria,
    sakutarou: SECRETS.sakutarou, sakutaro: SECRETS.sakutarou, uryu: SECRETS.sakutarou,
    stakes: SECRETS.stakes, purgatory: SECRETS.stakes, lucifer: (a) => SECRETS.stakes(a, 0), leviathan: (a) => SECRETS.stakes(a, 1), belphegor: (a) => SECRETS.stakes(a, 3), mammon: (a) => SECRETS.stakes(a, 4), beelzebub: (a) => SECRETS.stakes(a, 5), asmodeus: (a) => SECRETS.stakes(a, 6),
    chiester: SECRETS.chiester, chiesters: SECRETS.chiester, siesta: SECRETS.chiester,
    ronove: SECRETS.ronove, pukuku: SECRETS.ronove, butler: SECRETS.ronove,
    gaap: SECRETS.gaap, gap: SECRETS.gaap,
    mackerel: SECRETS.mackerel, saba: SECRETS.mackerel, kumasawa: SECRETS.mackerel,
    furniture: SECRETS.furniture, kanon: SECRETS.furniture, shannon: SECRETS.furniture, kagu: SECRETS.furniture, "家具": SECRETS.furniture,
    kinzo: SECRETS.kinzo,
    rokkenjima: SECRETS.rokkenjima, island: SECRETS.rokkenjima, typhoon: SECRETS.rokkenjima,
    candy: SECRETS.candy, cup: SECRETS.candy,
    magic: (a) => SECRETS.candyAnswer(a, "magic"),
    will: SECRETS.will, willard: SECRETS.will, wright: SECRETS.will,
    nekopara: SECRETS.nekopara, nekoparadise: SECRETS.nekopara, paradise: SECRETS.nekopara, "ネコぱら": SECRETS.nekopara,
    lasoleil: SECRETS.lasoleil, soleil: SECRETS.lasoleil, patisserie: SECRETS.lasoleil,
    cake: SECRETS.cake, order: SECRETS.cake,
    chocola: SECRETS.chocola,
    vanilla: SECRETS.vanilla, allgreen: SECRETS.vanilla,
    box: SECRETS.box, boxes: SECRETS.box, cardboard: SECRETS.box,
    bell: SECRETS.bell, exam: SECRETS.bell,
    answer: SECRETS.answer,
    pat: SECRETS.pat, headpat: SECRETS.pat, nadenade: SECRETS.pat, purr: SECRETS.pat,
    azuki: SECRETS.azuki,
    coconut: SECRETS.coconut,
    catfight: SECRETS.catfight, fight: SECRETS.catfight,
    maple: SECRETS.maple,
    cinnamon: SECRETS.cinnamon,
    shigure: SECRETS.shigure,
    cacao: SECRETS.cacao,
    kashou: SECRETS.kashou,
    nyan: SECRETS.nya, meow: SECRETS.nya, nyaa: SECRETS.nya,
    catnip: SECRETS.catnip, matatabi: SECRETS.catnip,
    laser: SECRETS.laser, pointer: SECRETS.laser,
    yarn: SECRETS.yarn,
    emote: SECRETS.emote,
    sayori: SECRETS.sayori, nekoworks: SECRETS.sayori,
    tomodachi: SECRETS.tomodachi, tomodachigame: SECRETS.tomodachi, "友達ゲーム": SECRETS.tomodachi,
    owe: SECRETS.debt, shakkin: SECRETS.debt,
    repay: SECRETS.pay,
    kokkuri: SECRETS.kokkuri, kokkurisan: SECRETS.kokkuri,
    kageguchi: SECRETS.kageguchi, sugoroku: SECRETS.kageguchi, badmouth: SECRETS.kageguchi,
    hideandseek: SECRETS.hideandseek, kakurenbo: SECRETS.hideandseek,
    seek: SECRETS.seek,
    yuichi: SECRETS.yuichi,
    manabu: SECRETS.manabu, manabukun: SECRETS.manabu,
    betray: SECRETS.betray, traitor: SECRETS.betray,
    five: SECRETS.five,
    shibe: SECRETS.shibe,
    knock: SECRETS.knock,
    hanako: SECRETS.hanako, hanakosan: SECRETS.hanako, hanakokun: SECRETS.hanako,
    grant: SECRETS.grant, negai: SECRETS.grant,
    mokke: SECRETS.mokke,
    mermaid: SECRETS.mermaid, scale: SECRETS.mermaid,
    daikon: SECRETS.daikon, radish: SECRETS.daikon,
    sevenwonders: SECRETS.sevenwonders, wonders: SECRETS.sevenwonders, mysteries: SECRETS.sevenwonders,
    rumor: SECRETS.rumor, rumour: SECRETS.rumor, uwasa: SECRETS.rumor,
    kou: SECRETS.kou, minamoto: SECRETS.kou,
    tsukasa: SECRETS.tsukasa,
    fouroclock: SECRETS.fouroclock, "4pm": SECRETS.fouroclock, tsuchigomori: SECRETS.fouroclock, bookstacks: SECRETS.fouroclock,
    clockkeepers: SECRETS.clockkeepers, keepers: SECRETS.clockkeepers, kako: SECRETS.clockkeepers,
    stairs: SECRETS.stairs, misaki: SECRETS.stairs,
    hakujoudai: SECRETS.hakujoudai, orbs: SECRETS.hakujoudai,
    "君のことが大大大大大好きな100人の彼女": SECRETS.hyakkano,
    zing: SECRETS.zing, soulmate: SECRETS.zing, soulmates: SECRETS.zing,
    rentaro: SECRETS.rentaro, rentarou: SECRETS.rentaro,
    godoflove: SECRETS.godoflove, god: SECRETS.godoflove, clerical: SECRETS.godoflove,
    hakari: SECRETS.hakari,
    karane: SECRETS.karane, tsundere: SECRETS.karane,
    shizuka: SECRETS.shizuka,
    nano: SECRETS.nano, efficient: SECRETS.nano, efficiency: SECRETS.nano,
    kusuri: SECRETS.kusuri, drug: SECRETS.kusuri, medicine: SECRETS.kusuri, nanoda: SECRETS.kusuri,
    kurumi: SECRETS.kurumi, hungry: SECRETS.kurumi,
    kakure: SECRETS.kakure, memekakure: SECRETS.kakure,
    chiyo: SECRETS.chiyo, iin: SECRETS.chiyo, tidy: SECRETS.chiyo,
    naddy: SECRETS.naddy, nadeshiko: SECRETS.naddy, america: SECRETS.naddy, freedom: SECRETS.naddy,
    kyubey: SECRETS.kyubey, qb: SECRETS.kyubey, incubator: SECRETS.kyubey,
    soulgem: SECRETS.soulgem, gem: SECRETS.soulgem,
    griefseed: SECRETS.griefseed, seed: SECRETS.griefseed,
    homura: SECRETS.homura, rewind: SECRETS.homura, timeline: SECRETS.homura,
    mami: SECRETS.mami, tiro: SECRETS.mami, tirofinale: SECRETS.mami,
    sayaka: SECRETS.sayaka,
    kyoko: SECRETS.kyoko, pocky: SECRETS.kyoko,
    madoka: SECRETS.madoka, puella: SECRETS.madoka, magica: SECRETS.madoka, hope: SECRETS.madoka,
    walpurgis: SECRETS.walpurgis, walpurgisnacht: SECRETS.walpurgis,
    labyrinth: SECRETS.labyrinth, barrier: SECRETS.labyrinth,
    entropy: SECRETS.entropy,
    lawofcycles: SECRETS.lawofcycles, cycles: SECRETS.lawofcycles,
    charlotte: SECRETS.charlotte, bebe: SECRETS.charlotte,
    mahoako: SECRETS.mahoako, "まほあこ": SECRETS.mahoako, "魔法少女にあこがれて": SECRETS.mahoako,
    tribbie: SECRETS.tribbie, trianne: SECRETS.tribbie, trinnon: SECRETS.tribbie, tribios: SECRETS.tribbie,
    thread: SECRETS.thread,
    aglaea: SECRETS.aglaea, goldweaver: SECRETS.aglaea, dressmaster: SECRETS.aglaea,
    castorice: SECRETS.castorice, netherwing: SECRETS.castorice,
    cipher: SECRETS.cipher, cifera: SECRETS.cipher,
    hyacine: SECRETS.hyacine, ica: SECRETS.hyacine, checkup: SECRETS.hyacine,
    cerydra: SECRETS.cerydra, imperator: SECRETS.cerydra,
    hysilens: SECRETS.hysilens, helektra: SECRETS.hysilens,
    heirs: SECRETS.heirs, chrysos: SECRETS.heirs, roster: SECRETS.heirs,
    evernight: SECRETS.evernight, evey: SECRETS.evernight,
    danheng: SECRETS.danheng, permansor: SECRETS.danheng, terrae: SECRETS.danheng,
    darkhour: SECRETS.darkhour,
    evoker: SECRETS.evoker, persona: SECRETS.evoker,
    tartarus: SECRETS.tartarus, climb: SECRETS.tartarus,
    contract: SECRETS.contract, sign: SECRETS.contract,
    portable: SECRETS.portable, p3p: SECRETS.portable, femc: SECRETS.portable,
    marinkarin: SECRETS.marinkarin, marin: SECRETS.marinkarin, mitsuru: SECRETS.marinkarin,
    koromaru: SECRETS.koromaru, dog: SECRETS.koromaru, arf: SECRETS.koromaru,
    condition: SECRETS.condition, tired: SECRETS.condition,
    junpei: SECRETS.junpei, stupei: SECRETS.junpei,
    fuuka: SECRETS.fuuka, cook: SECRETS.fuuka,
    tv: SECRETS.tv, channel: SECRETS.tv, midnight: SECRETS.tv,
    glasses: SECRETS.glasses,
    junes: SECRETS.junes, nanako: SECRETS.junes,
    steak: SECRETS.steak, chie: SECRETS.steak,
    mysteryfood: SECRETS.mysteryfood, mystery: SECRETS.mysteryfood, mysteryfoodx: SECRETS.mysteryfood,
    teddie: SECRETS.teddie, bear: SECRETS.teddie, kuma: SECRETS.teddie,
    cabbage: SECRETS.cabbage, adachi: SECRETS.cabbage,
    marie: SECRETS.marie, poem: SECRETS.marie,
    weather: SECRETS.weather, forecast: SECRETS.weather, fog: SECRETS.weather,
  };

  /* Up, up, down, down, left, right, left, right, B, A: anywhere outside a text box. */
  const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
  let konamiAt = 0;
  window.addEventListener("keydown", (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    konamiAt = key === KONAMI[konamiAt] ? konamiAt + 1 : key === KONAMI[0] ? 1 : 0;
    if (konamiAt < KONAMI.length) return;
    konamiAt = 0;
    found("konami");
    makeStarsFall();
  });

  /* The nearest listed command, for a typo. Secrets are never suggested. */
  function nearest(word) {
    const dist = (a, b) => {
      const row = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        let prev = row[0];
        row[0] = i;
        for (let j = 1; j <= b.length; j++) {
          const keep = row[j];
          row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
          prev = keep;
        }
      }
      return row[b.length];
    };
    return Object.keys(COMMANDS).find((c) => dist(word, c) <= (c.length >= 4 ? 2 : 1));
  }

  const COMMANDS = {
    help() {
      print("ls [1|2|3]      list projects, or one route");
      print("info <name>     summary, release and links");
      print("open <name>     open the live site, or the repository");
      print("trace <name>    show the record in the archive");
      print("log             the latest commits");
      print("theme | view    switch theme or archive layout");
      print("stars           one, two, three, four");
      print("history         what you typed this visit");
      print("whoami | clear | exit");
      print(`secrets         ${EGGS.length} things this list leaves out (${foundEggs.size} found)`, "dim");
    },
    secrets() {
      print(`${foundEggs.size} of ${EGGS.length} found.`, "gold");
      GROUPS.forEach(([group, title]) => {
        const set = EGGS.filter((e) => e[2] === group);
        const got = set.filter((e) => foundEggs.has(e[0])).length;
        print(`${title}  ${got}/${set.length}${got === set.length ? "  ✦" : ""}`, got === set.length ? "gold" : undefined);
        set.forEach(([id, hint]) => print(foundEggs.has(id) ? `  ✦ ${id}` : `  · ${hint}`, foundEggs.has(id) ? undefined : "dim"));
      });
    },
    history() {
      cmdHistory.slice(0, -1).slice(-12).forEach((c, i) => print(`  ${String(i + 1).padStart(2)}  ${c}`));
      if (cmdHistory.length < 2) print("Nothing yet.", "dim");
    },
    ls(arg) {
      const arc = ARCS.find((a) => Number(a.no) === Number(arg));
      (arc ? projects.filter((p) => p.path === arc.path) : projects).forEach((p) =>
        print(`  ${p.name.padEnd(34)} ${p.language.padEnd(5)} ${(p.release || p.status).padEnd(12)} ✦${p.stars}`)
      );
    },
    whoami() {
      if (masked) {
        print("Just a Masked Fool. Could be anybody under here!");
        print("(Type `mask` again whenever you're done playing.)", "dim");
        return found("mask");
      }
      if (baiserOn) {
        const row = print("Recognition inhibition active. As far as this terminal is concerned, you are Magia Baiser—and nobody else.");
        if (fxOn()) scramble(row, 700);
        print("(Handy, isn't it? Type `transmagia` again to drop the transformation.)", "dim");
        return found("inhibition");
      }
      print(`${PROFILE.displayName} (${PROFILE.handle})`);
      print(`"${PROFILE.bio}"`, "dim");
      if (/stars/i.test(PROFILE.bio || "")) print("(Four stars counted, four stars slated to fall.)", "dim");
    },
    info(arg) {
      const p = findProject(arg);
      if (!p) return print(`No project matches "${arg}". Try ls.`, "err");
      print(`[${p.name}] ${p.release || p.status} · ${p.language} · ✦${p.stars} · pushed ${relDate(p.pushedAt)}`);
      print(p.summary, "dim");
      print(`  site: ${p.docsUrl || "none yet"}`);
      print(`  repo: ${p.repoUrl}`);
    },
    open(arg) {
      if (arg.trim().toLowerCase() === "stellaron") {
        print("You were told not to.", "err");
        return makeStarsFall();
      }
      const p = findProject(arg);
      if (!p) return print(`No project matches "${arg}". Try ls.`, "err");
      const url = p.docsUrl || p.repoUrl;
      print(`Opening ${url}`);
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    },
    trace(arg) {
      const p = findProject(arg);
      if (!p) return print(`No project matches "${arg}". Try ls.`, "err");
      toggleSos(false);
      selectProject(p.id, { openRecord: true, scroll: true, prefix: "TRACE" });
    },
    log() {
      const rows = [];
      projects.forEach((p) => p.commits.forEach((c) => rows.push({ p, ...c })));
      rows.sort((a, b) => b.date.localeCompare(a.date));
      rows.slice(0, 8).forEach((r) => print(`  ${shortDate(r.date).padEnd(7)} ${r.p.name}: ${r.message}`));
      if (!rows.length) print("No commits on file.", "dim");
    },
    theme() {
      toggleTheme();
      print(`theme -> ${theme()}`);
    },
    view() {
      setView(state.view === "grid" ? "databank" : "grid");
      print(`archive view -> ${state.view}`);
    },
    stars() {
      makeStarsFall();
    },
    clear() {
      sosLog.textContent = "";
    },
    exit() {
      if (liveOrder) {
        liveOrder = false;
        print("Denied! Your hands refuse to obey—you were commanded to *live*.", "err");
        print("(The compulsion fades after one attempt.)", "dim");
        return found("live");
      }
      toggleSos(false);
    },
  };

  function complete(value) {
    const parts = value.split(/\s+/);
    if (parts.length <= 1) {
      const hits = Object.keys(COMMANDS).filter((c) => c.startsWith(parts[0].toLowerCase()));
      if (hits.length === 1) return hits[0] + " ";
      if (hits.length > 1) print(hits.join("  "), "dim");
      return value;
    }
    const q = parts.slice(1).join(" ").toLowerCase();
    const hits = projects.filter((p) => p.name.toLowerCase().startsWith(q));
    if (hits.length === 1) return `${parts[0]} ${hits[0].name}`;
    if (hits.length > 1) print(hits.map((p) => p.name).join("  "), "dim");
    return value;
  }

  /* Run one line. The form calls it, and so does Baton Pass. */
  function exec(raw) {
    const [cmd, ...rest] = raw.split(/\s+/);
    const word = cmd.toLowerCase();
    const run = Object.hasOwn(COMMANDS, word) ? COMMANDS[word] : Object.hasOwn(SECRET_WORDS, word) ? SECRET_WORDS[word] : null;
    if (!/^([1-4]|one|two|three|four)$/.test(word)) termCount = 0;
    if (lost) {
      lost = false;
      return print("…you walk in a circle and end up back at the park map. Try that again.", "dim");
    }
    if (run) {
      if (Object.hasOwn(COMMANDS, word)) alarms = Math.max(0, alarms - 1);
      return run(rest.join(" "));
    }
    alarms = Math.min(5, alarms + 1);
    const guess = nearest(word);
    const miss = print(guess ? `Unknown command: ${cmd}. Did you mean ${guess}?` : `Unknown command: ${cmd}. Type help.`, "err");
    if (fxOn()) nope(miss);
  }
  $("sos-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = sosInput.value.trim();
    if (!raw) return;
    print(`> ${raw}`, "in");
    cmdHistory.push(raw);
    historyAt = cmdHistory.length;
    sosInput.value = "";
    exec(raw);
  });
  sosInput.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      sosInput.value = complete(sosInput.value);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (!cmdHistory.length) return;
      e.preventDefault();
      historyAt = Math.max(0, Math.min(cmdHistory.length, historyAt + (e.key === "ArrowUp" ? -1 : 1)));
      sosInput.value = cmdHistory[historyAt] || "";
    }
  });
  sosToggle.addEventListener("click", () => toggleSos());
  $("sos-close").addEventListener("click", () => toggleSos(false));
  window.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
    // e.code too: on Spanish, German, French and Nordic layouts this key is a dead key and e.key is "Dead".
    if ((e.key === "`" || e.code === "Backquote") && !e.ctrlKey && !e.metaKey && !e.altKey && (!typing || document.activeElement === sosInput)) {
      e.preventDefault();
      toggleSos();
    } else if (e.key === "Escape" && !sosTerm.hidden) {
      toggleSos(false);
    }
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
    const id = decodeURIComponent(location.hash.slice(1));
    if (id === "terminal") return toggleSos(true);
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
