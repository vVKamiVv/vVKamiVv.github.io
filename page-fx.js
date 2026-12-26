/* TruEKami hub: the short effects on the page. effects.js draws them, app.js says when.
   All of it is decoration. With motion reduced nothing here runs and nothing waits for it. */
window.HubFx = (function () {
  "use strict";
  if (typeof starlight !== "function") return; // effects.js did not load: app.js goes on without effects

  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const all = (sel, from = document) => [...from.querySelectorAll(sel)];
  const light = starlight($("fx"));
  const on = () => root.getAttribute("data-motion") === "on" && !document.hidden;
  const paper = () => root.getAttribute("data-skin") === "paper";

  /* ---------- timing ---------- */
  const cues = new Set();
  function later(ms, fn) {
    const id = setTimeout(() => {
      cues.delete(id);
      if (on()) fn();
    }, ms);
    cues.add(id);
  }
  /* Put a class on for `ms`, from the start again if it was already there. */
  const held = new WeakMap();
  function replay(el, name, ms = 1000) {
    if (!el || !on()) return;
    const timers = held.get(el) || {};
    held.set(el, timers);
    clearTimeout(timers[name]);
    el.classList.remove(name);
    void el.offsetWidth;
    el.classList.add(name);
    timers[name] = setTimeout(() => el.classList.remove(name), ms);
  }
  /* Everything that is on its way stops, and the page stands as it is at rest. */
  function hush() {
    cues.forEach(clearTimeout);
    cues.clear();
    light.clear();
    if (cutTo.now) cutTo.now.skipTransition();
    all("#trace-lines *").forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    all(".fell, .stamp, .ghost, .slice, .trace-lines .run, .trace-lines .ink").forEach((el) => el.remove());
    all(".arrive, .deal, .slicing").forEach((el) => el.classList.remove("arrive", "deal", "slicing"));
    root.classList.remove("dawn");
  }

  /* ---------- colours and places ---------- */
  const worn = () => window.HubGuise && window.HubGuise(); // the colours a secret has left (secrets.js)
  const NIGHT = () => (worn() ? [worn().gold, worn().star, worn().hot] : paper() ? ["#111114", "#c81d25", "#c81d25"] : ["#e5c07b", "#ffffff", "#c07bff"]);
  const SPARK = () => (worn() ? worn().star : paper() ? "#c81d25" : "#ffffff");
  const arcOf = (el) => getComputedStyle(el).getPropertyValue("--arc").trim() || NIGHT()[0];
  const at = (el, x = 0.5, y = 0.5) => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width * x, r.top + r.height * y];
  };
  const inView = ([x, y]) => x > -30 && y > -30 && x < innerWidth + 30 && y < innerHeight + 30;
  function hit(point, colour, { n = 14, r = 46, speed = 230 } = {}) {
    if (!on() || !inView(point)) return;
    light.burst(point[0], point[1], { n, colours: [colour, colour, SPARK()], speed });
    light.ring(point[0], point[1], { colour, r });
  }

  /* ---------- cuts ----------
     A far jump is not scrolled past: the place you go to is cut in over the one you leave,
     along a slant. The header, the dialogue box and the sparks stay where they are. */
  let leaps = 0;
  const slant = (colour) => light.slash(innerWidth * 0.62, 0, innerWidth * 0.38, innerHeight, { colour, width: 12, life: 0.5 });
  function leap(go, landed) {
    if (!on()) return go();
    const mine = (leaps += 1);
    root.classList.add("leap");
    slant(NIGHT()[0]);
    cutTo(go, landed).then(() => mine === leaps && root.classList.remove("leap"));
  }
  /* The other theme is cut in the same way, header and all. */
  let reskins = 0;
  function reskin(go) {
    if (!on()) return go();
    const mine = (reskins += 1);
    slant(paper() ? "#e5c07b" : "#c81d25");
    root.classList.add("reskin"); // no half-faded colours in the picture that is cut in
    cutTo(go, document.body).then(() => mine === reskins && root.classList.remove("reskin"));
  }

  /* ---------- the star you pick ----------
     Wherever a record is opened from, a star leaves that spot and lands on its title. */
  let picked = null;
  document.addEventListener("click", (e) => {
    const el = e.target.closest && e.target.closest("button, a");
    picked = el ? { point: e.detail ? [e.clientX, e.clientY] : at(el), time: performance.now() } : null;
  }, true);
  function fly(title, from) {
    if (!on() || !title || !title.offsetParent) return; // the grid is open: no record to land on
    const fresh = picked && performance.now() - picked.time < 1200;
    const start = fresh ? picked.point : from ? at(from, 0.05) : null;
    picked = null;
    const end = at(title, 0);
    if (!inView(end)) return;
    const colour = arcOf(title);
    const land = () => {
      hit(end, colour);
      replay(title, "lit", 900);
    };
    if (!start || Math.hypot(start[0] - end[0], start[1] - end[1]) < 70) return later(200, land);
    light.comet(start[0], start[1], end[0], end[1], { colour, life: 0.5, r: 10, end: land });
  }

  /* The record that was open stays under the new one while that is cut in. */
  function ghost(card) {
    if (!on() || !card.offsetParent) return;
    all(".ghost", card.parentElement).forEach((el) => el.remove());
    const old = card.cloneNode(true);
    old.removeAttribute("id");
    old.className = "record-card ghost";
    old.setAttribute("aria-hidden", "true");
    old.inert = true;
    Object.assign(old.style, {
      left: `${card.offsetLeft}px`, top: `${card.offsetTop}px`, width: `${card.offsetWidth}px`, height: `${card.offsetHeight}px`,
    });
    card.parentElement.appendChild(old);
    setTimeout(() => old.remove(), 460);
  }

  /* ---------- route title card ---------- */
  function chapter(card) {
    if (!on()) return;
    const colour = arcOf(card);
    const x = innerWidth, y = innerHeight;
    light.warp(x / 2, y / 2, { colours: [colour, "#f4f1ea"], n: 120, life: 0.7 });
    light.slash(x * 1.02, y * 0.16, -x * 0.02, y * 0.86, { colour, width: 8, life: 0.5, wait: 0.12 });
  }

  /* ---------- constellation ---------- */
  const starOf = (node) => node.querySelector(".node-star");
  /* A light runs along one line and wakes the star at its other end. */
  function send(svg, line, back, node, ms, quiet) {
    const run = line.cloneNode();
    run.setAttribute("class", "run");
    run.setAttribute("pathLength", "1");
    delete run.dataset.from;
    delete run.dataset.to;
    svg.appendChild(run);
    const move = run.animate({ strokeDashoffset: back ? [-1, 0.16] : [0.16, -1] }, { duration: ms, easing: "cubic-bezier(0.45, 0, 0.4, 1)", fill: "both" });
    move.onfinish = () => {
      const was = run.isConnected;
      run.remove();
      if (!was || !node || !on()) return;
      replay(starOf(node), "ping", 700);
      if (!quiet) light.ring(...at(starOf(node)), { colour: arcOf(node), r: 26, life: 0.45 });
    };
  }
  const linesOf = (svg) => all("path[data-from]", svg);
  function lights(svg, id, nodes) {
    all(".run", svg).forEach((el) => el.remove());
    if (!on() || !id) return;
    light.ring(...at(starOf(nodes[id])), { colour: arcOf(nodes[id]), r: 34 });
    linesOf(svg).forEach((line) => {
      const { from, to, start } = line.dataset;
      if (from === id || to === id) send(svg, line, start !== id, nodes[from === id ? to : from], 620);
    });
  }
  /* The chart arrives: its lines are inked from the foundations down, then settle into dots and dashes. */
  function ink(svg) {
    if (!on()) return;
    const top = (line) => line.getPointAtLength(0).y;
    linesOf(svg).sort((a, b) => top(a) - top(b)).forEach((line, i) => {
      const pen = line.cloneNode();
      pen.setAttribute("class", "ink");
      pen.setAttribute("pathLength", "1");
      delete pen.dataset.from;
      delete pen.dataset.to;
      svg.appendChild(pen);
      const wait = 380 + i * 75;
      pen.animate({ strokeDashoffset: [1, 0] }, { duration: 620, delay: wait, easing: "cubic-bezier(0.5, 0, 0.2, 1)", fill: "both" });
      pen.animate({ opacity: [1, 0] }, { duration: 420, delay: wait + 620, fill: "forwards" }).onfinish = () => pen.remove();
      line.animate([{ opacity: 0 }, {}], { duration: 420, delay: wait + 560, fill: "backwards" });
    });
    all("circle", svg).forEach((dot, i) => dot.animate([{ opacity: 0 }, {}], { duration: 300, delay: 380 + i * 38, fill: "backwards" }));
  }
  /* At rest, now and then, a light runs down one of the lines. */
  function idle(board, svg, nodes) {
    let near = false;
    if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => (near = e.isIntersecting), { rootMargin: "-20% 0px" }).observe(board);
    setInterval(() => {
      if (!near || !on() || board.classList.contains("hot") || svg.querySelector(".run, .ink")) return;
      const lines = linesOf(svg);
      const line = lines[Math.floor(Math.random() * lines.length)];
      if (!line) return;
      const { from, to, start } = line.dataset;
      send(svg, line, false, nodes[start === from ? to : from], 1500, true);
    }, 2300);
  }

  /* ---------- title: taken apart, rebuilt ----------
     The headline does what it says. Both lines are sliced along slants: the first one slides
     apart, the second arrives in pieces, and they lock together at the same moment. */
  const BANDS = [[-30, 38], [38, 66], [66, 140]];
  const APART = [[0.3, -0.05], [-0.32, 0], [0.14, 0.05]];
  let sliced = -1e4;
  function headline(first) {
    const title = $("hero-title");
    if (!on() || performance.now() - sliced < 3500) return;
    sliced = performance.now();
    const [one, two] = all(".cutline", title);
    const wait = first ? 620 : 0;
    const lock = wait + (first ? 760 : 520);
    all(".slice", title).forEach((el) => el.remove());
    [one, two].forEach((line, n) => {
      const whole = line.querySelector(".whole");
      line.classList.add("slicing");
      BANDS.forEach(([a, b], i) => {
        const piece = document.createElement("span");
        piece.className = "slice";
        piece.setAttribute("aria-hidden", "true");
        piece.innerHTML = whole.innerHTML;
        piece.style.clipPath = `polygon(-4% ${a + 5}%, 104% ${a - 5}%, 104% ${b - 5}%, -4% ${b + 5}%)`;
        line.appendChild(piece);
        const [x, y] = APART[(i + n) % 3];
        const away = `translate(${x}em, ${y}em)`;
        const time = lock + 190, k = (ms) => ms / time;
        piece.animate(
          n && first
            ? [{ transform: `translate(${x * 5}em, ${y}em)`, opacity: 0 }, { transform: `translate(${x * 5}em, ${y}em)`, opacity: 0, offset: k(wait + 180), easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
               { transform: away, opacity: 1, offset: k(wait + 520) }, { transform: away, offset: k(lock), easing: "cubic-bezier(1, 0, 0.7, 1)" }, { transform: "none", opacity: 1 }]
            : [{ transform: "none" }, { transform: "none", offset: k(wait), easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
               { transform: away, offset: k(wait + 260) }, { transform: away, offset: k(lock), easing: "cubic-bezier(1, 0, 0.7, 1)" }, { transform: "none" }],
          { duration: time, fill: "both" }
        );
      });
    });
    const slashAt = (line, delay) => {
      const r = line.querySelector(".whole").getBoundingClientRect();
      light.slash(r.left - 30, r.top + r.height * 0.6, r.right + 40, r.top + r.height * 0.36, { colour: SPARK(), width: 5, life: 0.4, wait: delay / 1000 });
    };
    later(wait, () => slashAt(one, 0));
    setTimeout(() => {
      all(".slice", title).forEach((el) => el.remove());
      all(".cutline", title).forEach((el) => el.classList.remove("slicing"));
    }, lock + 190);
    later(lock + 190, () => {
      const accent = two.querySelector(".hero-accent").getBoundingClientRect();
      const red = paper() ? "#c81d25" : "#c07bff";
      hit([accent.right - 4, accent.bottom - accent.height * 0.2], red, { n: 18, r: 60 });
      light.slash(accent.left - 20, accent.bottom - 2, accent.right + 60, accent.bottom - 8, { colour: red, width: 4, life: 0.45 });
    });
  }

  /* A number that counts up to where it stands. If somebody else writes to it, it lets go. */
  function roll(el, ms = 900) {
    const end = Number(el.textContent);
    if (!on() || !end) return;
    const begin = performance.now();
    let shown = "0";
    el.textContent = shown;
    const step = (now) => {
      if (el.textContent !== shown) return;
      const k = Math.min(1, (now - begin) / ms);
      shown = String(k < 1 && on() ? Math.round(end * (1 - (1 - k) ** 3)) : end);
      el.textContent = shown;
      if (shown !== String(end)) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- opening ---------- */
  /* `title` is what the headline does as the page opens. */
  function dawn(title = () => headline(true)) {
    root.classList.remove("overture"); // the four stars belong to page-stage.js
    if (!root.classList.contains("dawn")) return;
    title();
    [$("stat-count"), $("stat-stars")].forEach((el) => roll(el, 1500));
    setTimeout(() => root.classList.remove("dawn"), 2600);
  }

  /* ---------- One, two, three, four ---------- */
  function count(word, n) {
    if (!on()) return;
    const colour = paper() ? "#c81d25" : "#e5c07b";
    hit(at(word), n === 4 ? NIGHT()[1] : colour, { n: 8 + n * 5, r: 24 + n * 13, speed: 150 + n * 45 });
  }
  /* The first time in a visit the vow is read out on title cards. Then, and every time after,
     the stars come down and break on the lower edge of the window. Returns how long until they fall. */
  let vowed = false;
  function vow(shower) {
    if (!on()) return 0;
    const wait = vowed ? 0 : 1650;
    if (!vowed) {
      const el = document.createElement("div");
      el.className = "fell";
      el.setAttribute("aria-hidden", "true");
      el.innerHTML = "<b>I've decided.</b><b>I'll make those stars...</b><b>Fall~</b>";
      document.body.append(el);
      setTimeout(() => el.remove(), 3700);
    }
    vowed = true;
    later(wait, () => {
      shower();
      light.rain(Math.round(24 + innerWidth / 30), NIGHT(), SPARK());
    });
    return wait;
  }

  /* A kanji stamped over the whole page. */
  function stamp(kanji, text) {
    if (!on()) return;
    const el = document.createElement("div");
    el.className = "stamp";
    el.setAttribute("aria-hidden", "true");
    const big = document.createElement("b"), small = document.createElement("span");
    big.lang = "ja";
    big.textContent = kanji;
    small.textContent = text;
    el.append(big, small);
    document.body.append(el);
    setTimeout(() => el.remove(), 1900);
    later(260, () => {
      const x = innerWidth / 2, y = innerHeight / 2;
      light.burst(x, y, { n: 60, colours: NIGHT(), speed: 900, gravity: 300, r: 9 });
      light.ring(x, y, { colour: NIGHT()[0], r: Math.min(innerWidth, innerHeight) * 0.6, life: 0.8 });
    });
  }

  /* ---------- one marker that slides between the choices of a group ---------- */
  function slider(box, choices, current) {
    const mark = document.createElement("i");
    mark.className = "slide";
    mark.setAttribute("aria-hidden", "true");
    const place = (e) => {
      const el = choices.querySelector(current);
      mark.hidden = !el || !el.offsetParent;
      if (mark.hidden) return;
      // where the choice stands at rest: its own rectangle is off while the list is still sliding in
      let x = el.offsetLeft, y = el.offsetTop;
      for (let p = el.offsetParent; p && p !== box; p = p.offsetParent) {
        x += p.offsetLeft + p.clientLeft - p.scrollLeft;
        y += p.offsetTop + p.clientTop - p.scrollTop;
      }
      const still = !mark.dataset.set || e?.type === "scroll"; // no slide the first time, or behind a scrolling list
      if (still) mark.style.transition = "none";
      mark.style.width = `${el.offsetWidth}px`;
      mark.style.height = `${el.offsetHeight}px`;
      mark.style.translate = `${x}px ${y}px`;
      mark.style.setProperty("--arc", el.style.getPropertyValue("--arc"));
      if (still) {
        void mark.offsetWidth;
        mark.style.transition = "";
        mark.dataset.set = "1";
      }
    };
    box.classList.add("has-slide");
    box.prepend(mark);
    new MutationObserver(place).observe(choices, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-pressed", "aria-current"] });
    if ("ResizeObserver" in window) new ResizeObserver(place).observe(choices);
    if (choices !== box) choices.addEventListener("scroll", place, { passive: true });
    if (document.fonts) document.fonts.ready.then(place);
    place();
  }

  /* ---------- small touches ---------- */
  /* Click the empty sky and the star you pointed at falls. */
  document.addEventListener("click", (e) => {
    if (!on() || !e.target.matches("html, body, .shell, .section, .section-bar, .hud-footer")) return;
    const colours = NIGHT();
    const colour = colours[Math.floor(Math.random() * colours.length)];
    light.ring(e.clientX, e.clientY, { colour, r: 34 });
    light.burst(e.clientX, e.clientY, { n: 7, colours, speed: 130 });
    light.drop(e.clientX, e.clientY, { colour, r: 9 });
  });
  $("hero-title").addEventListener("pointerenter", (e) => e.pointerType === "mouse" && !window.PageStage && headline(false)); // page-stage.js has its own
  document.addEventListener("visibilitychange", () => document.hidden && light.clear());

  return { on, hush, replay, leap, reskin, fly, ghost, chapter, lights, ink, idle, dawn, count, vow, stamp, slider, hit, at };
})();
