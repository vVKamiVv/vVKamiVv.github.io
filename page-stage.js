/* TruEKami hub: the large effects on the page. stage.js draws them, page-fx.js and app.js say when.
   This file takes over some of page-fx.js's effects. Without WebGL 2 it does nothing and the page
   keeps the ones it had; with motion reduced nothing here runs. */
window.PageStage = (function () {
  "use strict";
  const fx = window.HubFx;
  const { Stage, WORLDS, Paint } = window;
  if (!fx || !Stage || !Stage.ok || !WORLDS) return null;

  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const all = (sel, from = document) => [...from.querySelectorAll(sel)];
  const canvas = (id, after) => {
    const c = document.createElement("canvas");
    c.id = id;
    c.setAttribute("aria-hidden", "true");
    after.after(c);
    return c;
  };
  const skyEl = canvas("sky", $("starfield")); // behind the page
  const frontEl = canvas("front", $("fx")); // over it
  const sky = Stage.make(skyEl, { bloom: 0.2, scale: 0.85 });
  const front = Stage.make(frontEl, { bloom: 0.32, idle: () => slip(0) });
  if (!sky || !front) {
    skyEl.remove();
    frontEl.remove();
    return null;
  }
  root.classList.add("gl-page");

  const base = { ...fx };
  const on = fx.on;
  const paper = () => root.getAttribute("data-skin") === "paper";
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /* On paper the stars are ink: drawn, not added as light. */
  const worn = () => window.HubGuise && window.HubGuise(); // the colours a secret has left (secrets.js)
  const look = () =>
    worn() ? { ...worn(), add: paper() ? 0 : 1 }
      : paper()
      ? { gold: "#111114", star: "#c81d25", hot: "#c81d25", dust: ["#111114", "#c81d25"], add: 0 }
      : { gold: "#e5c07b", star: "#ffffff", hot: "#c07bff", dust: ["#e5c07b", "#fff4d8", "#c07bff"], add: 1 };

  const cues = new Set();
  function later(ms, fn) {
    const id = setTimeout(() => {
      cues.delete(id);
      if (on()) fn();
    }, ms);
    cues.add(id);
    return id;
  }

  /* ---------- the front canvas moves with the page ----------
     It is fixed to the window. While something on it belongs to the page, it slides along with the scroll. */
  let shift = 0;
  let from = 0;
  function slip(to) {
    shift = to;
    frontEl.style.translate = to ? `0 ${to}px` : "";
    if (!to) from = window.scrollY;
  }
  function follow() {
    if (!front.raf && !front.inside) return slip(0); // nothing on it: it starts from where the page stands now
    const by = from - window.scrollY;
    if (by === shift) return;
    slip(by);
    if (Math.abs(by) > window.innerHeight * 0.6) letGo(); // too far to follow
  }
  /* A place in the window, on the canvas. */
  const Y = (y) => {
    follow();
    return y - shift;
  };
  front.tick = (dt) => {
    front.bloom = paper() ? 0.12 : 0.32;
    hang4(dt);
    const by = from - window.scrollY;
    if (by !== shift) follow();
  };
  const play = front.words.bind(front);
  front.words = (els, o) => {
    follow();
    return play(els, o);
  };
  function letGo() {
    front.wordsDone();
    front.also.slice().forEach((t) => front.wordsDone(t));
    slip(0);
  }

  /* ==========================================================================
     The painted sky, switched off: every theme keeps the stars app.js draws. With PAINTED_SKY on, a colour set brings its own.
     A painted night (page-worlds.js) that sinks to a town as the page is read, one for each colour set.
     Until its pictures are here, and where they cannot be had, "night" from worlds.js stands in.
     ========================================================================== */
  const PAINTED_SKY = false;
  const D = [0, 0, 0, 0]; // how far down the page, speed, falling, how far the stars have come down
  const S = [0, 0, 0, 0]; // scroll, streak, red, unused
  const COLOURS = { A: [0.898, 0.753, 0.482], B: [0.518, 0.212, 1] };
  let night = null;
  let painted = null; // the picture that is on
  let seen = window.scrollY / window.innerHeight;
  const depth = () => clamp(window.scrollY / Math.max(1, root.scrollHeight - window.innerHeight), 0, 1);
  let sunk = depth();
  const guise = () => root.getAttribute("data-guise") || ""; // not worn(): the first sky starts before secrets.js is here
  const picture = () => (guise() ? `home_${guise()}` : "home");
  let surge = 0; // how hard everything is rushing by
  let fallen = 0; // how far the whole sky has come down
  let speed = 0;
  let red = 0;
  let tint = null;
  let comet = 2.5;
  let gone = false;
  let again = null;
  let tired = 0;
  const lean = [0, 0];
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const hue = (own, k) => (own && own.sky ? hexRgb(own.sky[k === "A" ? 0 : 1]) : COLOURS[k]);

  function mote(scatter) {
    const near = Math.random();
    sky.emit({
      s: ["star", "dot", "dot"], n: 1, at: [[0, sky.w], scatter ? [0, sky.h] : -12], vy: 7 + near * 22, vx: [-2, 2], size: 6 + near * 10, end: 0.7,
      life: [26000, 60000], fin: 0.04, fout: 0.2, c: Math.random() < 0.24 ? look().hot : look().gold, a: 0.3 + near * 0.55, twinkle: 0.5, spin: [-14, 14],
    });
  }
  function streak({ x, y, dir, v, c = "#fff4d8", life = 1000, size = 3.4, delay = 0 }) {
    sky.emit({ s: "streak", n: 1, at: [x, y], dir, v, c, size, along: 0.2, life, delay, fin: 0.05, fout: 0.5 });
    sky.emit({ s: "star", n: 1, at: [x, y], dir, v, c: "#ffffff", size: size * 4.4, life, delay, fin: 0.05, fout: 0.5, spin: 240 });
  }
  /* The picture for the colours that are on: put up as soon as all of it is here. */
  function hangSky() {
    const name = picture();
    if (painted && painted.name === name && sky.worlds.includes(painted)) return;
    if (!WORLDS[name] || !Paint.here(Paint.of(name))) return;
    if (Paint.of(name).some((n) => !sky.layer(n))) return; // a page opened as a file may not use them
    const before = sky.worlds.filter((w) => w !== night);
    const first = !before.length && performance.now() < 4000;
    painted = sky.world(name, { ms: Infinity, fadeIn: first ? 500 : 1100, s: D });
    if (!painted) return; // the graphics card is away
    painted.print = 1;
    before.concat(night || []).forEach((w) => setTimeout(() => {
      sky.worlds = sky.worlds.filter((v) => v !== w);
      if (w === night) night = null;
      sky.tidy();
    }, 1300));
  }
  sky.tick = (dt) => {
    hangSky();
    sunk += (depth() - sunk) * (1 - Math.exp(-dt * 4.2));
    const gap = window.scrollY / window.innerHeight - seen;
    seen += gap * (1 - Math.exp(-dt * 7));
    surge *= Math.exp(-dt * 1.9);
    speed += ((surge > 0.02 ? surge * 3.4 : 0) - speed) * (1 - Math.exp(-dt * 6));
    fallen += speed * dt;
    red += ((fx.fallingStars ? 1 : 0) - red) * (1 - Math.exp(-dt * (fx.fallingStars ? 8 : 2)));
    S[0] = fallen - seen * 1.1;
    S[1] = Math.min(1.3, Math.abs(gap) * 1.1 + surge * 0.9);
    S[2] = red;
    D[0] = sunk;
    D[1] = S[1];
    D[2] = red;
    D[3] = fallen;
    lean.forEach((v, i) => (sky.pointer[i] += (v - sky.pointer[i]) * (1 - Math.exp(-dt * 2.2))));
    const own = worn();
    if (night) ["A", "B"].forEach((k) => night[k].forEach((v, i) => (night[k][i] = v + ((tint ? tint[i] * 0.62 + hue(own, k)[i] * 0.38 : hue(own, k)[i]) - v) * (1 - Math.exp(-dt * 1.6)))));
    if (sky.sprites.length < (painted ? 18 : 46)) mote(false);
    if ((comet -= dt) < 0 && !paper()) {
      comet = rnd(3.5, 8.5);
      streak({ x: rnd(0.2, 1.05) * sky.w, y: rnd(-0.05, 0.35) * sky.h, dir: rnd(122, 148), v: rnd(620, 980), c: Math.random() < 0.3 ? look().hot : worn() ? look().star : "#ffe6b0", life: rnd(700, 1100) });
    }
    // a sky that only drifts is drawn at half the rate
    sky.calm = S[1] < 0.05 && Math.abs(depth() - sunk) < 0.002 && sky.sprites.length < 60;
    // a machine that cannot keep up even at the lowest size gets the plain sky back
    tired = sky.scale < 0.4 && sky.slow > 42 ? tired + dt : 0;
    if (tired > 2.5) retire();
  };
  function retire() {
    if (gone) return;
    gone = true;
    sky.stop();
    root.classList.remove("gl-sky");
    if (again) again();
  }
  const rest = () => {
    cancelAnimationFrame(sky.raf);
    sky.raf = 0;
  };
  function run() {
    if (!root.classList.contains("gl-sky") || document.hidden) return rest();
    sky.warm(["night", picture()]);
    if (!sky.worlds.length) {
      sky.resize();
      hangSky();
      if (!sky.worlds.length) night = sky.world("night", { ms: Infinity, fadeIn: 1400, a: "#e5c07b", b: "#8436ff", c: "#c9d1e6", s: S });
      for (let i = 0; i < 16; i++) mote(true);
    }
    sky.start();
  }
  /* The four stars at once, because the count may start, and the route cards a little later. */
  let warmed = false;
  function warmFront() {
    if (warmed) return;
    warmed = true;
    if (window.VVKAMI_COUNT) front.warm(["four"]);
    setTimeout(() => front.warm(Object.values(ROUTES)), 3200);
  }
  /* app.js asks each time its own sky would start: true means this one is on instead. */
  function takeSky(moving, redraw) {
    again = redraw;
    if (moving) warmFront();
    root.classList.toggle("gl-sky", PAINTED_SKY && !gone && moving && guise() && (!paper() || guise() === "elysiae"));
    run();
    return root.classList.contains("gl-sky");
  }
  skyEl.addEventListener("webglcontextlost", () => (night = painted = null));
  skyEl.addEventListener("webglcontextrestored", run);
  function shower() {
    if (!root.classList.contains("gl-sky")) return false;
    surge = 1.5;
    const n = Math.round(30 + sky.w / 40);
    for (let i = 0; i < n; i++) {
      streak({ x: rnd(-0.05, 1.05) * sky.w, y: rnd(-0.25, -0.02) * sky.h, dir: rnd(80, 96), v: rnd(760, 1500), c: look().dust[(Math.random() * look().dust.length) | 0], life: rnd(900, 1500), size: rnd(2.4, 5.4), delay: rnd(0, 2300) });
    }
    return true;
  }

  /* The nebula, where it stands in, takes on the colour of what the pointer is over. */
  document.addEventListener("pointerover", (e) => {
    const el = e.target.closest && e.target.closest(".vn-choice, .project-item, .trace-node, .path-tab, .grid-card");
    const arc = el && getComputedStyle(el).getPropertyValue("--arc").trim();
    tint = arc && /^#[0-9a-f]{6}$/i.test(arc) ? hexRgb(arc) : null;
  }, { passive: true });

  /* ==========================================================================
     The title: games taken apart, rebuilt native
     ========================================================================== */
  const title = $("hero-title");
  const words = all(".whole", title);
  const grain = () => Math.max(4, Math.round(title.offsetWidth / 170));
  const pieces = {
    onHide: () => title.classList.add("in-pieces"),
    onShow: () => title.classList.remove("in-pieces"),
  };
  const titleSeen = () => {
    const r = title.getBoundingClientRect();
    return r.bottom > 60 && r.top < window.innerHeight;
  };
  let hand = null; // the title while a pointer takes it apart
  function reachIn(e) {
    if (!on() || e.pointerType !== "mouse" || e.buttons || (front.text && front.text !== hand) || root.classList.contains("dawn")) return;
    const spot = [e.clientX, Y(e.clientY)];
    if (hand && front.text === hand && hand.t < hand.out + hand.hold) {
      hand.at = spot;
      return;
    }
    const r = title.getBoundingClientRect();
    hand = front.words(words, { mode: "apart", grain: grain(), out: 320, hold: 1e9, back: 620, at: spot, set: [r.height * 1.2, r.height * 0.24], ...pieces });
  }
  title.addEventListener("pointermove", reachIn);
  title.addEventListener("pointerleave", () => {
    if (hand && front.text === hand) hand.t = Math.max(hand.t, hand.out + hand.hold);
  });
  function blowTitle(x, y, back = 1150) {
    if (!titleSeen()) return;
    hand = null;
    front.words(words, { mode: "burst", grain: grain(), out: 900, hold: 120, back, backMode: "stars", at: [x, y], set: [0.8], hot: look().hot, ...pieces });
  }
  title.addEventListener("click", (e) => {
    if (!on() || String(window.getSelection())) return;
    blowTitle(e.clientX, Y(e.clientY));
    front.wave(e.clientX, Y(e.clientY), { power: 0.04, ms: 700 });
    base.hit([e.clientX, e.clientY], look().hot, { n: 20, r: 90, speed: 420 });
  });
  /* It comes together out of the sky. */
  const buildTitle = (ms = 1150) => {
    title.classList.remove("waits");
    front.words(words, { mode: "stars", grain: grain(), out: 0, hold: 1, back: ms, hot: paper() ? "#c81d25" : "#ffd98a", easeBack: "out", ...pieces });
  };

  /* ==========================================================================
     One, two, three, four
     ========================================================================== */
  const PLACES = [[0.17, 0.3], [0.39, 0.19], [0.61, 0.19], [0.83, 0.3]];
  const placeOf = (i) => [PLACES[i][0] * front.w, PLACES[i][1] * front.h];
  const size = () => clamp(Math.min(front.w, front.h) * 0.18, 84, 200);
  /* They are one picture ("four" in page-worlds.js) that knows for each star how long it has been there or has been falling. */
  let hung = null;
  const OUT = -2; // not lit
  function sheet4() {
    if (hung && front.worlds.includes(hung.w) && !hung.w.gone) return hung;
    front.resize();
    const own = guise();
    const w = front.world("four", { ms: Infinity, fadeIn: 1, s: [OUT, OUT, OUT, OUT], b: paper() ? "#c81d25" : own === "closed" ? "#6fa6c8" : own === "title" ? "#c01226" : own === "gold" ? "#a3142e" : "#8436ff" });
    if (!w) return { w: { s: [] }, until: [] };
    w.print = 0.6;
    w.C = [0, paper() ? 1 : 0, 0];
    hung = { w, until: [0, 0, 0, 0] };
    fit4();
    return hung;
  }
  function fit4() {
    hung.w.A = [(size() * 1.2) / front.h, -0.5 + shift / front.h, shift / front.h];
    hung.w.C[0] = front.layer("star4") ? 1 : 0;
  }
  function hang4(dt) {
    if (!hung || !front.worlds.includes(hung.w)) return void (hung = null);
    const { w, until } = hung;
    fit4();
    w.s.forEach((t, i) => t !== OUT && (w.s[i] += dt));
    if (w.s.some((t, i) => t !== OUT && t < 90 && t > until[i]) && !w.gone) { w.gone = performance.now(); w.goneMs = 600; }
    if (w.s.every((t) => t === OUT || t > 101.4)) front.worlds = front.worlds.filter((v) => v !== w);
  }
  /* The stars that hang there wait `ms` longer. */
  const holdStars = (ms) => hung && hung.w.s.forEach((t, i) => (hung.until[i] = Math.max(hung.until[i], t + ms / 1000)));
  /* Star number n lights up where it hangs. */
  function light(n, stay = 3700) {
    front.resize();
    const [x, y0] = placeOf(n);
    const y = Y(y0);
    const { add, dust } = look();
    const it = sheet4();
    it.w.s[n] = 0;
    it.until[n] = 0;
    holdStars(stay); // the others wait with it
    front.emit({ s: ["star", "dot"], n: 18, at: [x, y], dir: [0, 360], v: [120, 620], drag: 2.8, size: [6, 20], end: 0, life: [420, 1000], c: dust, add, spin: [-300, 300] });
    front.wave(x, y, { power: 0.03, ms: 600, reach: 0.7 });
    sky.wave(x, y0, { power: 0.02, ms: 900, reach: 0.9 });
  }
  /* The stars that hang there come down, one after the other, and break on the lower edge of the window. */
  function plunge(landed) {
    const { dust, add, hot } = look();
    const floor = Y(front.h);
    const it = sheet4();
    [0, 1, 2, 3].forEach((i) => {
      const [x, y0] = placeOf(i);
      const y = Y(y0);
      const wait = i * 95;
      const T = 0.46;
      const to = x + (i - 1.5) * front.w * 0.02;
      it.w.s[i] = 100 - wait / 1000;
      // splinters it leaves on its way
      front.emit({ s: ["star", "dot"], n: 14, at: (k, n) => [x + (to - x) * Math.sqrt(k / n), y + (floor - y) * (k / n)], vx: [-70, 70], vy: [-60, 40], size: [5, 15], end: 0, life: [380, 800], c: dust, add, spin: [-300, 300] });
      front.sprites.slice(-14).forEach((p, k) => (p.age = -(wait / 1000 + T * Math.sqrt(k / 14))));
      later(wait + T * 1000, () => {
        front.emit({ s: ["star", "shard", "shard", "dot"], n: 34, at: [to, floor], dir: [-168, -12], v: [260, 1500], g: 1700, drag: 0.6, size: [8, 30], end: 0.2, life: [600, 1500], c: [...dust, hot], add, spin: [-500, 500] });
        front.wave(to, floor, { power: 0.045, ms: 700, reach: 1 });
        sky.wave(to, sky.h, { power: 0.03, ms: 1000, reach: 1.2 });
        if (i === 0) base.replay(document.querySelector(".shell"), "quake", 620);
        if (i === 1 && landed) landed(to, floor);
      });
    });
  }

  fx.count = (word, n) => {
    if (!on()) return;
    base.count(word, n);
    const [wx, wy] = base.at(word);
    front.resize();
    const [x, y] = placeOf(Math.min(4, n) - 1);
    const { dust, add } = look();
    // the word's own spark climbs to where its star will hang
    const T = 260;
    front.emit({ s: "star", n: 1, at: [wx, Y(wy)], vx: ((x - wx) / T) * 1000, vy: ((y - wy) / T) * 1000, size: 34, life: T, fin: 0.02, fout: 0.05, c: dust[0], add, spin: 700 });
    front.emit({ s: "dot", n: 22, at: (k, m) => [wx + ((x - wx) * k) / m, Y(wy + ((y - wy) * k) / m)], vx: [-20, 20], vy: [-10, 40], size: [4, 13], end: 0, life: [350, 800], over: T, even: 1, c: dust, add });
    later(T - 20, () => light(Math.min(4, n) - 1, n >= 4 ? 5200 : 3700));
  };
  fx.vow = (shower2d) =>
    base.vow(() => {
      if (!shower()) shower2d();
      fx.fallingStars = true;
      setTimeout(() => (fx.fallingStars = false), 2600);
      plunge((x, y) => blowTitle(x, y, 1300));
    });

  /* ==========================================================================
     The opening, once in a visit: the four stars are counted, and then they fall
     ========================================================================== */
  const once = () => {
    try { sessionStorage.setItem("vvkami-opened", "1"); } catch (e) { /* sandboxed */ }
  };
  function overture() {
    once();
    title.classList.add("waits");
    const el = document.createElement("div");
    el.className = "overture";
    el.innerHTML =
      `<div aria-hidden="true"><p class="count-in"><b>One,</b><b>two,</b><b>three,</b><b>four.</b></p><p class="decided">I've decided. I'll make those stars...</p><p class="fall-in">Fall~</p><i lang="ja">${paper() ? "赤" : "紫"}</i></div>` +
      '<button type="button">Skip</button>';
    document.body.append(el);
    const spans = all("b", el);
    let over = false;
    const mine = [];
    const cue = (ms, fn) => mine.push(setTimeout(fn, ms));
    const open = (skipped) => {
      if (over) return;
      over = true;
      mine.forEach(clearTimeout);
      ["pointerdown", "keydown", "wheel", "touchmove"].forEach((n) => window.removeEventListener(n, skip, true));
      fx.fallingStars = false;
      el.classList.add("leaves");
      setTimeout(() => el.remove(), 420);
      if (skipped) {
        front.clear(160);
      }
      // the page's own opening starts now
      root.classList.remove("overture", "dawn");
      void root.offsetWidth;
      if (!on()) return title.classList.remove("waits");
      root.classList.add("dawn");
      base.dawn(() => setTimeout(() => (on() ? buildTitle(skipped ? 700 : 1250) : title.classList.remove("waits")), 120));
    };
    const skip = (e) => {
      if (e.type === "keydown" && ["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) return;
      if (e.type === "keydown" && (e.ctrlKey || e.metaKey || e.altKey)) return;
      if (e.type === "keydown" && [" ", "Enter"].includes(e.key)) e.preventDefault();
      open(true);
    };
    ["pointerdown", "keydown", "wheel", "touchmove"].forEach((n) => window.addEventListener(n, skip, { capture: true, passive: n !== "keydown" }));
    document.addEventListener("visibilitychange", () => document.hidden && open(true), { once: true });
    [0, 1, 2, 3].forEach((i) =>
      cue(420 + i * 400, () => {
        light(i, 4200);
        spans[i].classList.add("lit");
      })
    );
    cue(2150, () => el.classList.add("says"));
    cue(3000, () => el.classList.add("aka"));
    cue(3190, () => {
      el.classList.remove("aka");
      el.classList.add("falls");
      fx.fallingStars = true;
      shower();
      plunge(() => open(false));
    });
    cue(6000, () => open(true)); // whatever happens, the page is not kept waiting
  }
  fx.dawn = () => {
    if (root.classList.contains("overture") && on()) return overture();
    root.classList.remove("overture");
    if (!root.classList.contains("dawn")) return;
    title.classList.add("waits");
    const ready = document.fonts ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 700))]) : Promise.resolve();
    base.dawn(() => ready.then(() => setTimeout(() => (on() ? buildTitle(1100) : title.classList.remove("waits")), 260)));
  };

  /* ==========================================================================
     Route cards: the numeral is written by a crowd of stars
     ========================================================================== */
  const ROUTES = { 壱: "route_1", 弐: "route_2", 参: "route_3" };
  fx.chapter = (card) => {
    if (!on()) return;
    front.resize();
    letGo();
    front.clear(1);
    const kanji = $("chapter-kanji");
    const r = kanji.getBoundingClientRect();
    const px = parseFloat(getComputedStyle(kanji).fontSize);
    const arc = getComputedStyle(kanji).color;
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    frontEl.classList.remove("leaving");
    frontEl.classList.add("solid");
    card.classList.add("over-stage");
    const set = ROUTES[kanji.textContent];
    const scene = set && Paint.of(set).every((n) => front.layer(n)) && front.world(set, { ms: 1700, fadeIn: 60, fadeOut: 300 });
    if (scene) scene.print = 1;
    const hex = "#" + (arc.match(/\d+/g) || [255, 255, 255]).slice(0, 3).map((v) => Number(v).toString(16).padStart(2, "0")).join("");
    front.form(kanji.textContent, { x, y: y - px * 0.03, size: px, n: Math.round(clamp(px * 2.6, 420, 1100)), s: ["star", "dot", "dot"], px: [5, 13], c: [hex, hex, "#ffffff"], gather: 430, hold: 460, release: 700, burst: 620 });
    later(430, () => {
      front.wave(x, y, { power: 0.05, ms: 700 });
    });
    clearTimeout(cardOut);
    cardOut = setTimeout(() => {
      frontEl.classList.add("leaving");
      cardOut = setTimeout(() => {
        card.classList.remove("over-stage");
        frontEl.classList.remove("solid", "leaving");
        front.worlds = [];
      }, 350);
      // under it the records are dealt, and the picture is put together as it leaves
      const img = artOf();
      if (on() && img && img.offsetParent) build(img, 900, 160);
    }, CARD);
  };
  const carded = () => frontEl.classList.contains("solid"); // a route card covers the page
  const CARD = 1360; // how long a route card stands; app.js reads it too
  let cardOut = 0;

  /* ==========================================================================
     The archive: the picture is taken apart, the next one is rebuilt
     ========================================================================== */
  const recordEl = $("record-card");
  const artOf = () => recordEl.querySelector(".record-art:not(.record-art--plate) img");
  let old = null; // the picture that was open
  const tile = (w) => clamp(Math.round(w / 34), 9, 30);
  fx.ghost = (card) => {
    base.ghost(card);
    old = null;
    const img = artOf();
    if (!on() || !img || !img.complete || !img.naturalWidth || !img.offsetParent) return;
    const r = img.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;
    old = { img, r };
  };
  function build(img, ms = 780, wait = 0) {
    const art = img.parentElement;
    art.classList.add("waits");
    const show = () => art.classList.remove("waits");
    const ready = img.complete && img.naturalWidth ? Promise.resolve() : Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 900))]);
    ready.then(() =>
      setTimeout(() => {
        const r = img.getBoundingClientRect();
        if (!on() || !img.isConnected || !img.naturalWidth || !r.width || r.bottom < 0 || r.top > window.innerHeight) return show();
        front.resize();
        const at = { left: r.left, top: Y(r.top), width: r.width, height: r.height };
        const playing = front.words(null, {
          shot: front.picture(img, at, tile(r.width)), mode: "stars", out: 0, hold: 1, back: ms, easeBack: "out", hot: paper() ? "#ffffff" : "#ffe6b8", beside: true, onShow: () => {
            show();
            if (!on() || !img.isConnected) return;
            base.replay(art, "glint", 900);
          },
        });
        if (!playing) show();
      }, wait)
    );
  }
  fx.fly = (name, start) => {
    base.fly(name, start);
    if (!on()) return;
    front.also.slice().forEach((t) => front.wordsDone(t));
    const was = old;
    old = null;
    front.resize();
    if (was) {
      const at = { left: was.r.left, top: Y(was.r.top), width: was.r.width, height: was.r.height };
      front.words(null, {
        shot: front.picture(was.img, at, tile(was.r.width)), mode: "burst", out: 620, hold: 0, back: 1, ease: "lin", at: [at.left + at.width * rnd(0.2, 0.8), at.top + at.height * rnd(0.3, 0.7)],
        set: [0.35], hot: paper() ? "#c81d25" : "#ffcf7a", beside: true,
      });
      front.wave(at.left + at.width / 2, at.top + at.height / 2, { power: 0.02, ms: 600 });
    }
    const img = artOf();
    if (img && img.offsetParent) build(img, 720, was ? 230 : 60);
  };
  /* The picture turns a little towards the pointer, and light runs over its glass. */
  recordEl.addEventListener("pointermove", (e) => {
    const art = e.target.closest(".record-art");
    if (!art || !on() || e.pointerType !== "mouse") return;
    const r = art.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    art.style.setProperty("--rx", `${((0.5 - y) * 7).toFixed(2)}deg`);
    art.style.setProperty("--ry", `${((x - 0.5) * 9).toFixed(2)}deg`);
    art.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
    art.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
  });
  recordEl.addEventListener("pointerout", (e) => {
    const art = e.target.closest(".record-art");
    if (art && !art.contains(e.relatedTarget)) ["--rx", "--ry"].forEach((n) => art.style.removeProperty(n));
  });

  /* ==========================================================================
     The constellation
     ========================================================================== */
  /* Points along a line of the chart, in window coordinates. */
  function along(line, back, n) {
    const m = line.getScreenCTM();
    const len = line.getTotalLength();
    if (!m || !len) return [];
    return Array.from({ length: n }, (_, i) => {
      const q = line.getPointAtLength((back ? 1 - i / (n - 1) : i / (n - 1)) * len);
      return [q.x * m.a + q.y * m.c + m.e, q.x * m.b + q.y * m.d + m.f];
    });
  }
  function train(line, back, colour, ms = 620) {
    const pts = along(line, back, 46);
    if (!pts.length) return;
    const { add, star } = look();
    front.emit({ s: ["dot", "star"], n: pts.length, at: (i) => [pts[i][0], Y(pts[i][1])], over: ms, even: 1, vx: [-9, 9], vy: [-9, 14], size: [6, 15], end: 0, life: [420, 900], fin: 0.05, c: [colour, colour, star], add, twinkle: 0.3 });
  }
  fx.lights = (svg, id, nodes) => {
    base.lights(svg, id, nodes);
    if (!on() || !id || !nodes[id]) return;
    front.resize();
    const colourOf = (n) => getComputedStyle(n).getPropertyValue("--arc").trim();
    const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : look().gold);
    const [x, y] = base.at(nodes[id].querySelector(".node-star"));
    const { add } = look();
    const c = hex(colourOf(nodes[id]));
    front.emit({ s: "flare", n: 1, at: [x, Y(y)], size: 150, end: 0.5, life: 620, fin: 0.06, c, add, a: paper() ? 0.3 : 0.9 });
    front.emit({ s: ["star", "dot"], n: 16, at: [x, Y(y)], dir: [0, 360], v: [40, 260], drag: 2.4, size: [5, 15], end: 0, life: [450, 1000], c, add });
    all("path[data-from]", svg).forEach((line) => {
      const { from: a, to: b, start } = line.dataset;
      if (a !== id && b !== id) return;
      train(line, start !== id, c);
      const other = nodes[a === id ? b : a];
      later(620, () => {
        const [ox, oy] = base.at(other.querySelector(".node-star"));
        front.emit({ s: "flare", n: 1, at: [ox, Y(oy)], size: 90, end: 0.4, life: 480, fin: 0.06, c: hex(colourOf(other)), add, a: paper() ? 0.3 : 0.8 });
      });
    });
  };
  fx.ink = (svg) => {
    base.ink(svg);
    if (!on()) return;
    all(".trace-node").forEach((node, i) =>
      later(520 + i * 85, () => {
        const [x, y] = base.at(node.querySelector(".node-star"));
        const { add, dust } = look();
        front.emit({ s: ["star", "dot"], n: 10, at: [x, Y(y)], dir: [0, 360], v: [30, 210], drag: 2.4, size: [4, 13], end: 0, life: [400, 900], c: dust, add });
      })
    );
  };

  /* ==========================================================================
     What comes into view
     ========================================================================== */
  function heading(h2) {
    front.words([h2], { mode: "stars", grain: Math.max(3, Math.round(parseFloat(getComputedStyle(h2).fontSize) / 9)), out: 0, hold: 1, back: 950, easeBack: "out", hot: paper() ? "#c81d25" : "#ffd98a", beside: true, onHide: () => h2.classList.add("in-pieces"), onShow: () => h2.classList.remove("in-pieces") });
  }
  function nextEpisode(card) {
    const sweep = document.createElement("div");
    sweep.className = "next-sweep";
    sweep.lang = "ja";
    sweep.setAttribute("aria-hidden", "true");
    sweep.innerHTML = "<b>次</b><b>回</b><b>予</b><b>告</b>";
    card.append(sweep);
    setTimeout(() => sweep.remove(), 1900);
    all(".next-kanji b", card).forEach((b, i) =>
      later(1010 + i * 120, () => {
        const [x, y] = base.at(b);
        front.emit({ s: ["star", "dot", "shard"], n: 12, at: [x, Y(y)], dir: [0, 360], v: [60, 420], drag: 2, size: [5, 16], end: 0, life: [380, 900], c: look().hot, add: look().add, spin: [-300, 300] });
      })
    );
  }
  fx.replay = (el, name, ms) => {
    base.replay(el, name, ms);
    if (!el || !on() || name !== "arrive" || carded()) return;
    if (el.matches(".section-bar")) heading(el.querySelector("h2"));
    else if (el.matches(".next-card")) nextEpisode(el);
    else if (el.matches(".record-card") && artOf()) build(artOf(), 1000, 320);
  };
  fx.leap = (go, landed) => {
    if (on()) {
      surge = Math.max(surge, 0.9);
      letGo();
    }
    base.leap(go, landed);
  };
  fx.stamp = (kanji, text) => {
    base.stamp(kanji, text);
    if (!on()) return;
    front.resize();
    const px = Math.min(front.h * 0.48, front.w * 0.4);
    front.form(kanji, { y: front.h / 2 - px * 0.12, size: px, n: 1100, s: ["star", "dot"], px: [5, 14], c: look().dust, add: look().add, gather: 300, hold: 1000, release: 900, burst: 700 });
  };
  function hush() {
    cues.forEach(clearTimeout);
    cues.clear();
    front.stop();
    slip(0);
    hand = old = null;
    clearTimeout(cardOut);
    frontEl.classList.remove("solid", "leaving");
    all(".in-pieces, .waits").forEach((el) => el.classList.remove("in-pieces", "waits"));
    all(".next-sweep").forEach((el) => el.remove());
  }
  fx.hush = () => {
    base.hush();
    hush();
  };

  /* ==========================================================================
     The pointer: it sheds dust, and the edges of a card catch its light
     ========================================================================== */
  let far = 0;
  let lx = 0, ly = 0;
  const rim = document.createElement("i");
  rim.className = "rim";
  rim.setAttribute("aria-hidden", "true");
  document.addEventListener("pointermove", (e) => {
    lean[0] = (e.clientX / window.innerWidth - 0.5) * 2;
    lean[1] = (0.5 - e.clientY / window.innerHeight) * 2;
    if (e.pointerType !== "mouse" || !on()) return;
    const card = e.target.closest && e.target.closest(".title-hero, .rail, .record-card, .dossier-panel, .trace-board, .next-card, .grid-card");
    if (card) {
      if (rim.parentElement !== card) card.append(rim);
      const r = card.getBoundingClientRect();
      rim.style.setProperty("--mx", `${Math.round(e.clientX - r.left)}px`);
      rim.style.setProperty("--my", `${Math.round(e.clientY - r.top)}px`);
    }
    far += Math.hypot(e.clientX - lx, e.clientY - ly);
    [lx, ly] = [e.clientX, e.clientY];
    if (far < 34) return;
    far = 0;
    if (!front.resize()) return;
    const { dust, add } = look();
    front.emit({ s: ["star", "dot", "dot"], n: 1, at: [e.clientX + rnd(-5, 5), Y(e.clientY + rnd(-3, 9))], vx: [-16, 16], vy: [6, 44], g: 30, size: [5, 13], end: 0, life: [450, 1100], fin: 0.1, c: dust, add, twinkle: 0.6, spin: [-120, 120] });
  }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !inScene) hush(); // a hidden scene waits as it stands
    run();
  });

  front.keeps = ["four", ...Object.values(ROUTES)].flatMap((n) => Paint.of(n)); // secrets.js clears up after its scenes

  /* ==========================================================================
     For secrets.js: a scene over the whole window, and the four stars once more
     ========================================================================== */
  let inScene = false;
  function openScene() {
    inScene = true;
    clearTimeout(cardOut);
    front.resize();
    letGo();
    front.clear(1);
    front.worlds = [];
    front.sprites = [];
    frontEl.classList.remove("leaving");
    frontEl.classList.add("solid");
  }
  function closeScene() {
    inScene = false;
    frontEl.classList.add("leaving");
    clearTimeout(cardOut);
    cardOut = setTimeout(() => {
      frontEl.classList.remove("solid", "leaving");
      front.worlds = [];
      front.sprites = [];
      front.start();
    }, 350);
  }
  window.addEventListener("resize", () => front.worlds.some((w) => w.hold) && front.start()); // a still picture is drawn once
  /* Star i climbs back from the floor to where it hung. */
  function rise(i, stay = 9000) {
    if (!on()) return;
    front.resize();
    const [x, y] = placeOf(i);
    const floor = Y(front.h), top = Y(y), T = 420;
    const { gold, star, dust, add } = look();
    front.emit({ s: "star", n: 1, at: [x, floor], vy: ((top - floor) / T) * 1000, size: size() * 0.7, life: T, fin: 0.02, fout: 0.05, c: star, add, spin: -500 });
    front.emit({ s: "dot", n: 34, at: (k, n) => [x + rnd(-8, 8), floor + ((top - floor) * k) / n], vx: [-20, 20], vy: [-60, 10], size: [4, 14], end: 0, life: [420, 1000], over: T, even: 1, c: dust, add });
    front.stroke([x, floor], [x, top], { w: size() * 0.08, c: gold, ms: 420, end: 0.1, add });
    later(T - 20, () => light(i, stay));
  }
  /* The page begins once more, from the four stars on. */
  function restart() {
    if (!on()) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    root.classList.add("overture", "dawn");
    overture();
  }

  return { sky: takeSky, shower, card: CARD, front, back: sky, open: openScene, close: closeScene, holdStars, rise, restart, placeOf, size, later, Y };
})();
