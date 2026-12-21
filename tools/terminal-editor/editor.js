/* Terminal editor: the page. server.mjs reads and writes app.js; model.js does all the reading and writing of its text. */
(() => {
  "use strict";
  const M = window.TerminalModel;
  const A = window.acorn;
  const TOKEN = document.querySelector('meta[name="editor-token"]').content;
  const DRAFT_KEY = "term-editor-draft";

  /* print styles the terminal knows (styles.css, .sos-log) */
  const STYLES = [["", "normal"], ["dim", "dim"], ["gold", "gold"], ["pink", "pink"], ["red", "red"], ["blue", "blue"], ["err", "warning"], ["art", "art"]];
  /* the effect library in app.js, with a starting set of arguments for each */
  const EFFECTS = [
    ["Lines", "typeOut", "r[0], 800", "Types a line out, letter by letter (row, ms)."],
    ["Lines", "stagger", "r.slice(1), 400, 120", "Lines appear one after another (rows, start ms, step ms)."],
    ["Lines", "stamp", "r[0], 1.9", "A line slams down like a stamp (row, size)."],
    ["Lines", "hop", "r[0]", "A line hops."],
    ["Lines", "scramble", "r[0], 600", "Letters scramble, then settle (row, ms)."],
    ["Lines", "grow", 'r[0], "●", "○"', "Symbols fill in one by one (row, full, empty)."],
    ["Lines", "countUp", "r[0], 700", "The numbers in a line count up (row, ms)."],
    ["Lines", "nope", "r[0]", "A line shakes its head."],
    ["Lines", "pulse", "r[0], 1.35, 420", "A line swells and glows (row, size, ms)."],
    ["Screen", "shake", "5", "The terminal shakes (strength)."],
    ["Screen", "glitch", "600", "The screen glitches (ms)."],
    ["Screen", "flicker", "500", "The screen flickers (ms)."],
    ["Screen", "chroma", "260", "The colours split for a moment (ms)."],
    ["Screen", "tint", '"hue-rotate(90deg)", 900', "A CSS filter over the screen, then back (filter, ms)."],
    ["Screen", "wash", '"fx-gold", { peak: 0.35, duration: 1200 }', "The whole screen lit in one colour."],
    ["Screen", "sweep", '"fx-green", { down: true }', "A band of light sweeps across."],
    ["Screen", "kanji", '"星", "fx-white", { peak: 0.16 }', "A huge character fades in behind the text."],
    ["Screen", "ripple", "spot(r[0]).y, 7", "The screen ripples at a line (y, strength)."],
    ["Screen", "spotlight", "spot(r[0]).x, spot(r[0]).y", "A spotlight on a point (x, y)."],
    ["Glyphs", "fall", '"fx-gold", ["✦", "✧"], 14', "Glyphs fall from the top (colour, glyphs, how many)."],
    ["Glyphs", "rise", '"fx-pink", ["♥"], 10', "Glyphs float up from the bottom (colour, glyphs, how many)."],
    ["Glyphs", "confetti", "40", "Confetti (how many)."],
    ["Glyphs", "burst", '"fx-gold", ["✦"], 10, spot(r[0]).left + 60, spot(r[0]).y', "Glyphs burst out of a point (colour, glyphs, how many, x, y)."],
    ["Glyphs", "ring", '"fx-gold", spot(r[0]).left + 40, spot(r[0]).y', "A ring spreads out from a point (colour, x, y)."],
    ["Glyphs", "fly", '"fx-white", ["🐈"], { y: 60 }', "A glyph flies across at height y in px (colour, frames, options)."],
    ["Glyphs", "slash", '"fx-red", spot(r[0]).y, -12', "A slash cuts across (colour, y, angle)."],
    ["Glyphs", "cut", '"fx-red", spot(r[0]).y, 0', "A clean cut line (colour, y, angle)."],
    ["Glyphs", "bolt", '"fx-gold", spot(r[0]).x, spot(r[0]).y', "A lightning bolt strikes a point (colour, x, y)."],
    ["Glyphs", "starsInside", "", "The page's star fall, inside the terminal."],
    ["Timing", "later", "600, () => shake(4)", "Runs an effect after a delay (ms, effect)."],
  ];
  const effectNote = (fn) => (EFFECTS.find((x) => x[1] === fn) || [])[3] || "Code from app.js.";
  const SKIN_INFO = { baiser: "Baiser (after transmagia)", velvet: "Velvet Room (after velvet)", fool: "Fool (after mask)" };

  const $ = (s, el = document) => el.querySelector(s);
  /* h("tag", {props}, ...children): a small element builder */
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (["value", "checked", "disabled", "selected", "hidden"].includes(k)) el[k] = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }
  const api = (path, opts = {}) => fetch(path, { ...opts, headers: { "X-Editor-Token": TOKEN, ...(opts.headers || {}) } });

  /* ---------- state ---------- */
  let model = null; // app.js as last read or saved
  let version = ""; // its hash: a save is refused if the file changed since
  let saved = null; // the draft as on disk
  let savedById = new Map();
  let d = null; // the draft being edited
  let selected = null;
  let issues = [];
  let saving = false; // a save is on its way to the server
  const outMode = new Map(); // id -> "lines" | "code"
  const fxMode = new Map(); // id -> "steps" | "code"

  const byId = (id) => d.entries.find((e) => e.id === id);
  const isNew = (e) => !model.entries.has(e.id);
  const isDirty = (e) => savedById.get(e.id) !== M.sig(e);
  function changes() {
    const now = new Set(d.entries.map((e) => e.id));
    return d.entries.filter(isDirty).length + saved.entries.filter((e) => !now.has(e.id)).length + (JSON.stringify(d.groups) !== JSON.stringify(saved.groups) ? 1 : 0);
  }

  function adopt(text) {
    model = M.parse(text, A);
    saved = M.draft(model);
    d = M.draft(model);
    savedById = new Map(saved.entries.map((e) => [e.id, M.sig(e)]));
    outMode.clear();
    fxMode.clear();
    if (selected && !byId(selected)) selected = null;
    fillFilter();
    refresh(true);
    renderDetail();
  }

  async function load(keepDraft = false) {
    status("Loading app.js…");
    const res = await api("/api/app");
    if (!res.ok) throw new Error(`The editor's server answered ${res.status}.`);
    const text = await res.text();
    version = res.headers.get("X-Version");
    adopt(text);
    if (!keepDraft) offerDraft();
    preview(null, true);
  }
  /* Put changes made here (mine, against base) on top of the app.js just read. */
  function putBack(base, mine, done) {
    const m = M.merge(base, mine, saved);
    d = { groups: m.groups, entries: m.entries };
    fillFilter();
    refresh(false);
    renderDetail();
    preview(null, true);
    if (m.conflicts.length) banner(`You and app.js both changed: ${m.conflicts.join(", ")}. Your version was kept; check it before saving.`, false);
    else if (done) toast(done);
  }
  /* app.js changed on disk: read it again and put the changes made here back on top */
  async function rebase() {
    const base = saved;
    const mine = d;
    await load(true);
    putBack(base, mine, "Read the new app.js and put your changes back on top.");
  }

  /* ---------- after every edit ---------- */
  let refreshTimer = 0;
  function changed() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => refresh(false), 250);
  }
  function refresh(now) {
    issues = M.problems(model, d, A);
    renderList();
    showEntryProblems();
    const n = changes();
    const bad = issues.length;
    const secrets = d.entries.filter((e) => e.secret).length;
    status(
      h("span", {}, `app.js · ${secrets} secrets · ${d.entries.length - secrets} commands · `),
      n ? h("span", { class: "dirty" }, `${n} unsaved change${n === 1 ? "" : "s"}`) : "all saved",
      bad ? h("span", { class: "bad" }, ` · ${bad} problem${bad === 1 ? "" : "s"}`) : ""
    );
    $("#btn-save").disabled = !n || saving;
    const cur = selected && byId(selected);
    if (cur && $("#btn-revert")) $("#btn-revert").disabled = !isNew(cur) && !isDirty(cur);
    if (!now) storeDraft();
  }
  function status(...kids) {
    const el = $("#status");
    el.textContent = "";
    el.append(...kids);
  }

  /* unsaved work survives a closed tab or a stopped server */
  function storeDraft() {
    try {
      // base: the file as read, so the changes can be put on top of a newer one
      if (changes()) localStorage.setItem(DRAFT_KEY, JSON.stringify({ version, base: saved, groups: d.groups, entries: d.entries }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch (e) {
      /* storage full or blocked: the tab still holds the work */
    }
  }
  function offerDraft() {
    let kept = null;
    try {
      kept = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    } catch (e) {}
    if (!kept) return;
    if (!kept.base) return localStorage.removeItem(DRAFT_KEY); // an older kind of draft
    const mine = { groups: kept.groups, entries: kept.entries };
    banner(kept.version === version ? "You have unsaved changes from last time." : "You have unsaved changes from last time. app.js has changed since; they go on top of it.", false, [
      ["Bring them back", () => putBack(kept.base, mine, "")],
      ["Discard", () => localStorage.removeItem(DRAFT_KEY)],
    ]);
  }
  function banner(text, bad, actions = [["Close", () => {}]]) {
    const el = $("#banner");
    el.textContent = "";
    el.className = `banner${bad ? " bad" : ""}`;
    el.append(h("p", {}, text), ...actions.map(([label, fn]) => h("button", { type: "button", onclick: () => { el.hidden = true; fn(); } }, label)));
    el.hidden = false;
  }
  let toastTimer = 0;
  function toast(text) {
    const el = $("#toast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2600);
  }

  /* ---------- the list ---------- */
  function fillFilter() {
    const sel = $("#filter");
    const was = sel.value || "all";
    sel.textContent = "";
    sel.append(h("option", { value: "all" }, "All sets"));
    d.groups.forEach((g) => sel.append(h("option", { value: String(g.key) }, g.label)));
    sel.append(h("option", { value: "__cmd" }, "Commands (not counted)"));
    sel.value = [...sel.options].some((o) => o.value === was) ? was : "all";
  }
  const matches = (e, q) => !q || [e.id, ...e.words, e.hint, e.run || "", e.anim || ""].some((x) => x.toLowerCase().includes(q));
  function renderList() {
    const q = $("#search").value.trim().toLowerCase();
    const f = $("#filter").value;
    const ul = $("#list");
    const top = ul.scrollTop;
    ul.textContent = "";
    const bad = new Set(issues.map((x) => x[0]));
    const sections = [...d.groups.map((g) => ({ key: String(g.key), label: g.label, pick: (e) => e.secret && String(e.group) === String(g.key) })), { key: "__cmd", label: "Commands (not counted)", pick: (e) => !e.secret }];
    for (const s of sections) {
      if (f !== "all" && f !== s.key) continue;
      const items = d.entries.filter((e) => s.pick(e) && matches(e, q));
      if (!items.length) continue;
      ul.append(h("li", { class: "set" }, s.label, " ", h("span", {}, String(items.length))));
      for (const e of items) {
        ul.append(h("li", {}, h("button", { type: "button", class: "item", "aria-current": e.id === selected ? "true" : "false", onclick: () => select(e.id) },
          h("span", { class: "name" }, e.id),
          h("span", { class: "words" }, e.words.filter((w) => w !== e.id).slice(0, 4).join(" · ")),
          isNew(e) ? h("span", { class: "mark new", title: "New" }, "✦") : isDirty(e) ? h("span", { class: "mark dirty", title: "Unsaved" }, "●") : null,
          bad.has(e.id) ? h("span", { class: "mark bad", title: "Has a problem" }, "⚠") : null)));
      }
    }
    if (!ul.children.length) ul.append(h("li", { class: "set" }, "Nothing matches"));
    ul.scrollTop = top;
  }
  function select(id) {
    selected = id;
    renderDetail();
    renderList();
  }

  /* ---------- the entry ---------- */
  function renderDetail() {
    const box = $("#detail");
    box.textContent = "";
    const e = selected && byId(selected);
    if (!e) {
      box.append(h("p", { class: "empty" }, "Pick a secret on the left, or make a new one with + New."));
      return;
    }
    const runWord = e.words[0] || (e.extraWords[0] && e.extraWords[0].word);
    box.append(
      h("div", { class: "entry-head" },
        h("h2", {}, e.id),
        h("span", { class: `badge${e.secret ? " secret" : ""}` }, e.secret ? "secret" : "command"),
        isNew(e) ? h("span", { class: "badge" }, "new") : h("span", { class: "where" }, `app.js line ${e.line}`),
        h("span", { class: "spacer" }),
        h("button", { type: "button", class: "primary", disabled: !runWord, title: runWord ? `Types “${runWord}” in the preview` : "Nothing to type", onclick: () => preview(runWord) }, "▶ Run"),
        h("button", { type: "button", id: "btn-revert", disabled: !isNew(e) && !isDirty(e), onclick: () => revert(e) }, isNew(e) ? "Discard" : "Revert"),
        h("button", { type: "button", class: "danger", onclick: () => askDelete(e) }, "Delete")),
      h("div", { class: "problems", id: "entry-problems" }),
      basics(e), typed(e), output(e), effect(e), extras(e)
    );
    showEntryProblems();
  }
  function showEntryProblems() {
    const el = $("#entry-problems");
    if (!el) return;
    el.textContent = "";
    const mine = issues.filter((x) => x[0] === selected);
    if (mine.length) el.append(h("ul", {}, mine.map((x) => h("li", {}, x[1]))));
  }

  function basics(e) {
    const fs = h("fieldset", {}, h("legend", {}, "Secret"));
    const box = h("input", { type: "checkbox", checked: e.secret, onchange: () => {
      e.secret = box.checked;
      // a plain command must not unlock anything; a secret unlocks itself
      const l = M.readLines(A, e.run, e.id);
      if (l) e.run = M.buildLines(e.id, { ...l, unlock: e.secret });
      changed();
      renderDetail();
    } });
    fs.append(h("label", { class: "check" }, box, "Counts as a secret (found once, shown in the tally)"));
    if (!e.secret) {
      fs.append(h("p", { class: "hint" }, "A plain command: it runs, but finding it counts for nothing."));
      return fs;
    }
    const set = h("select", { id: "f-set", onchange: () => { e.group = set.value === "null" ? null : set.value; changed(); } },
      d.groups.map((g) => h("option", { value: String(g.key), selected: String(g.key) === String(e.group) }, g.label)));
    const hint = h("input", { id: "f-hint", value: e.hint, placeholder: "The clue `secrets` gives for it", oninput: () => { e.hint = hint.value; changed(); } });
    fs.append(h("div", { class: "field" }, h("label", { for: "f-set" }, "Set"), set, h("label", { for: "f-hint" }, "Hint"), hint));
    return fs;
  }

  function typed(e) {
    const fs = h("fieldset", {}, h("legend", {}, "Typed words"));
    const chips = h("div", { class: "chips" });
    const add = (raw) => {
      const words = raw.split(/[\s,]+/).map((w) => w.trim().toLowerCase()).filter(Boolean);
      for (const w of words) if (!e.words.includes(w)) e.words.push(w);
      if (words.length) {
        changed();
        draw(document.activeElement === input);
      }
    };
    const input = h("input", { placeholder: "add a word, Enter", "aria-label": "Add a typed word", onkeydown: (ev) => {
      if (ev.key === "Enter" || ev.key === ",") {
        ev.preventDefault();
        add(input.value);
        input.value = "";
      } else if (ev.key === "Backspace" && !input.value && e.words.length) {
        e.words.pop();
        changed();
        draw(true);
      }
    }, onblur: () => {
      if (input.value.trim()) add(input.value);
      input.value = "";
    } });
    /* focus stays in the input only while typing words in it, never on first draw or after leaving it */
    function draw(focus = false) {
      chips.textContent = "";
      e.words.forEach((w, i) => chips.append(h("span", { class: "chip" }, w, h("button", { type: "button", "aria-label": `Remove ${w}`, onclick: () => { e.words.splice(i, 1); changed(); draw(true); } }, "×"))));
      chips.append(input);
      if (focus) input.focus({ preventScroll: true });
    }
    draw();
    fs.append(h("p", { class: "hint" }, "What a visitor types to run it. The terminal lowercases what is typed."), chips);
    if (e.extraWords.length) {
      fs.append(h("div", { class: "special" }, h("p", { class: "hint" }, "Special words, written as code in app.js (edit them there):"), e.extraWords.map((x) => h("code", {}, x.code))));
    }
    return fs;
  }

  /* [value, label, disabled] buttons, one pressed */
  function seg(options, now, pick) {
    return h("span", { class: "seg", role: "group" }, options.map(([v, label, off]) => h("button", { type: "button", class: v === now ? "on" : "", "aria-pressed": String(v === now), disabled: off, onclick: () => pick(v) }, label)));
  }
  function codeBox(value, oninput, rows = 10) {
    const ta = h("textarea", { rows, spellcheck: "false", value: value || "", title: "Tab indents. Press Esc, then Tab, to move on.", oninput: () => oninput(ta.value) });
    let leave = false; // Esc, then Tab, leaves the box
    ta.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") return void (leave = true);
      const out = leave;
      leave = false;
      if (ev.key !== "Tab" || ev.shiftKey || out) return;
      ev.preventDefault();
      ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end");
      oninput(ta.value);
    });
    return ta;
  }
  const rowTools = (list, i, redraw) => h("span", { class: "row-tools" },
    h("button", { type: "button", class: "ghost", title: "Up", disabled: i === 0, onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; redraw(); } }, "↑"),
    h("button", { type: "button", class: "ghost", title: "Down", disabled: i === list.length - 1, onclick: () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; redraw(); } }, "↓"),
    h("button", { type: "button", class: "ghost", title: "Remove", onclick: () => { list.splice(i, 1); redraw(); } }, "×"));

  function output(e) {
    const fs = h("fieldset", {});
    const lines = e.run != null ? M.readLines(A, e.run, e.id) : null;
    let mode = outMode.get(e.id) || (e.run == null || lines ? "lines" : "code");
    if (mode === "lines" && e.run != null && !lines) mode = "code";
    fs.append(h("legend", {}, "What it prints"), h("div", { class: "legend-row" },
      h("span", { class: "hint" }, mode === "lines" ? "One line each, in the terminal's colours." : "The function that runs when it is typed."),
      seg([["lines", "Lines", e.run != null && !lines], ["code", "Code"]], mode, (m) => { outMode.set(e.id, m); renderDetail(); })));

    if (mode === "code") {
      fs.append(codeBox(e.run, (v) => { e.run = v.trim() ? v : null; changed(); }, Math.min(26, Math.max(6, (e.run || "").split("\n").length + 1))));
      if (e.run != null && !lines) fs.append(h("p", { class: "hint" }, "This one is more than plain lines, so it stays in code. print(text, style) adds a line; found(\"" + e.id + "\") unlocks it."));
      return fs;
    }
    if (e.run == null) {
      fs.append(h("p", { class: "hint" }, "No output of its own: other code in app.js triggers it."),
        h("button", { type: "button", onclick: () => { e.run = M.buildLines(e.id, { lines: [{ text: "…", style: "" }], unlock: e.secret }); changed(); renderDetail(); } }, "+ Give it an output"));
      return fs;
    }
    const st = lines;
    const rows = h("div", { class: "rows" });
    const commit = () => {
      e.run = M.buildLines(e.id, st);
      changed();
    };
    function draw() {
      rows.textContent = "";
      st.lines.forEach((l, i) => {
        const text = h("input", { value: l.text, class: `s-${l.style}`, "aria-label": `Line ${i + 1}`, oninput: () => { l.text = text.value; commit(); } });
        const style = h("select", { "aria-label": `Line ${i + 1} style`, onchange: () => { l.style = style.value; text.className = `s-${l.style}`; commit(); } },
          STYLES.map(([v, label]) => h("option", { value: v, selected: v === l.style }, label)));
        if (!STYLES.some(([v]) => v === l.style)) style.append(h("option", { value: l.style, selected: true }, l.style));
        rows.append(h("div", { class: "line-row" }, style, text, rowTools(st.lines, i, () => { commit(); draw(); })));
      });
    }
    draw();
    const unlock = h("input", { type: "checkbox", checked: st.unlock, onchange: () => { st.unlock = unlock.checked; commit(); } });
    fs.append(rows, h("div", { class: "add-row" },
      h("button", { type: "button", onclick: () => { st.lines.push({ text: "", style: "" }); commit(); draw(); rows.lastChild.querySelector("input").focus(); } }, "+ Line"),
      e.secret ? h("label", { class: "check" }, unlock, "Unlocks the secret after the last line") : null));
    return fs;
  }

  function effect(e) {
    const fs = h("fieldset", {});
    const parsed = e.anim != null ? M.readSteps(A, e.anim, e.id) : { steps: [], params: "r" };
    let mode = fxMode.get(e.id) || (parsed ? "steps" : "code");
    if (mode === "steps" && !parsed) mode = "code";
    fs.append(h("legend", {}, "Effect"), h("div", { class: "legend-row" },
      h("span", { class: "hint" }, "What plays on screen after it prints. Only with motion on."),
      seg([["steps", "Steps", !parsed], ["code", "Code"]], mode, (m) => { fxMode.set(e.id, m); renderDetail(); })));

    if (mode === "code") {
      const starter = `${e.id}(r) {\n  typeOut(r[0]);\n}`;
      fs.append(codeBox(e.anim == null ? "" : e.anim, (v) => { e.anim = v.trim() ? v : null; changed(); }, Math.min(26, Math.max(5, (e.anim || "").split("\n").length + 1))));
      if (e.anim == null) fs.append(h("p", { class: "hint" }, `No effect. A starting point: ${starter.replace(/\n\s*/g, " ")}`));
      else if (!parsed) fs.append(h("p", { class: "hint" }, "This effect uses more than a list of steps, so it stays in code."));
      return fs;
    }
    const st = parsed;
    const rows = h("div", { class: "rows" });
    const commit = () => {
      e.anim = st.steps.length ? M.buildSteps(e.id, st) : null;
      changed();
    };
    function draw() {
      rows.textContent = "";
      if (!st.steps.length) rows.append(h("p", { class: "hint" }, "No effect yet."));
      st.steps.forEach((s, i) => {
        const note = h("p", { class: "note" }, effectNote(s.fn));
        const fn = h("select", { "aria-label": `Step ${i + 1} effect`, onchange: () => {
          const pick = EFFECTS.find((x) => x[1] === fn.value);
          s.fn = fn.value;
          if (pick) args.value = s.args = pick[2];
          note.textContent = effectNote(s.fn);
          commit();
        } }, effectOptions(s.fn));
        const args = h("input", { value: s.args, spellcheck: "false", "aria-label": `Step ${i + 1} arguments`, oninput: () => { s.args = args.value; commit(); } });
        rows.append(h("div", { class: "step-row" }, fn, args, rowTools(st.steps, i, () => { commit(); draw(); }), note));
      });
    }
    draw();
    const adder = h("select", { "aria-label": "Add an effect", onchange: () => {
      const pick = EFFECTS.find((x) => x[1] === adder.value);
      if (pick) {
        st.steps.push({ fn: pick[1], args: pick[2] });
        commit();
        draw();
      }
      adder.value = "";
    } }, h("option", { value: "" }, "+ Add an effect…"), effectOptions(null));
    fs.append(rows, h("div", { class: "add-row" }, adder),
      h("p", { class: "hint" }, "r holds the lines the output printed: r[0] is the first. spot(r[0]) gives a line's x, y and left. Colours: fx-gold, fx-white, fx-pink, fx-red, fx-blue, fx-green."));
    return fs;
  }
  function effectOptions(current) {
    const groups = [...new Set(EFFECTS.map((x) => x[0]))];
    const out = groups.map((g) => h("optgroup", { label: g }, EFFECTS.filter((x) => x[0] === g).map((x) => h("option", { value: x[1], selected: x[1] === current }, x[1]))));
    if (current && !EFFECTS.some((x) => x[1] === current)) out.unshift(h("option", { value: current, selected: true }, current));
    return out;
  }

  function extras(e) {
    const more = h("details", { class: "more", open: e.react != null || Object.keys(e.skins).length > 0 }, h("summary", {}, "Reactions and skins"));
    const react = h("fieldset", {}, h("legend", {}, "Reaction"),
      h("p", { class: "hint" }, "Runs after the output and can add a line about other secrets, e.g. () => has(\"sayori\") && aside(\"(She waves.)\")"),
      codeBox(e.react, (v) => { e.react = v.trim() ? v : null; changed(); }, 3));
    const skins = h("fieldset", {}, h("legend", {}, "Skin lines"), h("p", { class: "hint" }, "A line added after the output while the terminal wears a skin. Leave empty for none."));
    for (const [k, label] of Object.entries(SKIN_INFO)) {
      const v = e.skins[k];
      let plain = v == null ? "" : null;
      if (v != null) {
        try {
          const s = JSON.parse(v);
          if (typeof s === "string") plain = s;
        } catch (err) {}
      }
      const set = (val) => {
        if (val == null) delete e.skins[k];
        else e.skins[k] = val;
        changed();
      };
      const field = plain != null
        ? h("input", { value: plain, oninput: (ev) => set(ev.target.value ? JSON.stringify(ev.target.value) : null) })
        : codeBox(v, (val) => set(val.trim() ? val : null), 3);
      skins.append(h("div", { class: "field" }, h("label", {}, label), field));
    }
    more.append(react, skins);
    return more;
  }

  function revert(e) {
    if (isNew(e)) d.entries = d.entries.filter((x) => x !== e);
    else d.entries[d.entries.indexOf(e)] = JSON.parse(savedById.get(e.id));
    outMode.delete(e.id);
    fxMode.delete(e.id);
    if (isNew(e)) selected = null;
    changed();
    renderDetail();
  }

  function askDelete(e) {
    if (isNew(e)) return revert(e);
    const refs = M.references(model, e.id);
    const body = $("#dlg-confirm-body");
    body.textContent = "";
    $("#dlg-confirm-title").textContent = `Delete ${e.id}?`;
    const ok = $("#dlg-confirm-ok");
    ok.textContent = "Delete";
    ok.className = "danger";
    const list = (items) => h("ul", {}, items.slice(0, 12).map((r) => h("li", {}, `line ${r.line}: `, h("code", {}, r.text))));
    if (refs.hard.length) {
      body.append(h("p", {}, "Other code in app.js calls or unlocks it, so deleting it would break the terminal or its tally. Change those lines first:"), list(refs.hard));
      ok.hidden = true;
    } else {
      body.append(h("p", {}, "This takes out its secret line, output, effect, typed words and reactions. Nothing is written until you save."));
      if (refs.soft.length) body.append(h("p", { class: "hint" }, "These lines still mention it. They keep working, but will find nothing:"), list(refs.soft));
      ok.hidden = false;
      ok.onclick = () => {
        d.entries = d.entries.filter((x) => x !== e);
        selected = null;
        $("#dlg-confirm").close();
        changed();
        renderDetail();
      };
    }
    $("#dlg-confirm").showModal();
  }

  /* ---------- new entry and sets ---------- */
  function fillGroups(sel, now) {
    sel.textContent = "";
    d.groups.forEach((g) => sel.append(h("option", { value: String(g.key), selected: String(g.key) === String(now) }, g.label)));
  }
  $("#btn-new").addEventListener("click", () => {
    $("#new-id").value = "";
    $("#new-error").textContent = "";
    const cur = selected && byId(selected);
    fillGroups($("#new-group"), cur && cur.secret ? cur.group : null);
    $("#dlg-new").showModal();
  });
  $("#new-secret").addEventListener("change", () => ($("#new-group").disabled = !$("#new-secret").checked));
  $("#new-form").addEventListener("submit", (ev) => {
    const id = $("#new-id").value.trim().toLowerCase();
    const taken = d.entries.find((e) => e.words.includes(id) || e.extraWords.some((x) => x.word === id));
    const err = !M.ID_RE.test(id) ? "Use lowercase letters, digits and _, starting with a letter."
      : byId(id) ? `${id} already exists.`
      : model.commands.includes(id) ? `${id} is a listed command.`
      : taken ? `“${id}” is already typed for ${taken.id}.` : "";
    if (err) {
      ev.preventDefault();
      $("#new-error").textContent = err;
      return;
    }
    const secret = $("#new-secret").checked;
    const g = $("#new-group").value;
    d.entries.push({
      id, secret, group: secret ? (g === "null" ? null : g) : null, hint: "", words: [id], extraWords: [],
      run: M.buildLines(id, { lines: [{ text: "", style: "" }], unlock: secret }), anim: null, react: null, skins: {}, locked: [], line: null,
    });
    select(id);
    changed();
    setTimeout(() => $("#detail .line-row input")?.focus(), 0);
  });

  function renderSets() {
    const tb = $("#sets-body");
    tb.textContent = "";
    d.groups.forEach((g, i) => {
      const n = d.entries.filter((e) => e.secret && String(e.group) === String(g.key)).length;
      const label = h("input", { value: g.label, "aria-label": `Name of ${g.key || "Terminal"}`, oninput: () => { g.label = label.value; changed(); fillFilter(); } });
      tb.append(h("tr", {}, h("td", {}, h("code", {}, g.key == null ? "—" : g.key)), h("td", {}, label), h("td", {}, String(n)),
        h("td", {}, h("button", { type: "button", class: "ghost", disabled: n > 0 || g.key == null, title: n ? "Move or delete its secrets first" : "Remove", onclick: () => { d.groups.splice(i, 1); changed(); fillFilter(); renderSets(); } }, "×"))));
    });
  }
  $("#btn-sets").addEventListener("click", () => {
    $("#set-error").textContent = "";
    renderSets();
    $("#dlg-sets").showModal();
  });
  $("#set-add").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const key = $("#set-key").value.trim().toLowerCase();
    const label = $("#set-label").value.trim();
    const err = !M.ID_RE.test(key) ? "A key uses lowercase letters, digits and _." : key === "null" || d.groups.some((g) => g.key === key) ? `${key} is taken.` : !label ? "Give it a name." : "";
    $("#set-error").textContent = err;
    if (err) return;
    d.groups.push({ key, label });
    $("#set-key").value = "";
    $("#set-label").value = "";
    changed();
    fillFilter();
    renderSets();
  });
  document.querySelectorAll("dialog [data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
  $("#dlg-sets").addEventListener("close", () => renderDetail());

  /* ---------- save and reload ---------- */
  async function save() {
    if (saving) return;
    if (!changes()) return toast("Nothing to save.");
    let text;
    try {
      text = M.apply(model, d, A);
    } catch (err) {
      banner(`Not saved:\n${err.message}`, true);
      return;
    }
    const sent = JSON.parse(JSON.stringify(d)); // edits typed while the save runs go on top of the saved file
    const btn = $("#btn-save");
    saving = true;
    btn.disabled = true;
    try {
      const res = await api("/api/save", { method: "POST", headers: { "X-Base-Version": version, "Content-Type": "text/plain; charset=utf-8" }, body: text });
      if (res.status === 409) {
        banner(`Not saved. ${await res.text()}`, true, [["Reload, keep my changes", () => rebase().catch(fail)], ["Close", () => {}]]);
        return;
      }
      if (!res.ok) throw new Error((await res.text()) || `The server answered ${res.status}.`);
      version = res.headers.get("X-Version");
      const mine = d;
      adopt(text);
      localStorage.removeItem(DRAFT_KEY);
      $("#banner").hidden = true;
      // the file now is what was sent, so every change made since wins
      if (JSON.stringify(mine) !== JSON.stringify(sent)) putBack(saved, mine, "");
      toast("Saved app.js. Press Publish to put it on the site.");
    } catch (err) {
      banner(`Not saved. ${err.message === "Failed to fetch" ? "The editor's server is not running. Start the editor again: your changes are kept." : err.message}`, true);
    } finally {
      saving = false;
      btn.disabled = !changes();
    }
  }
  $("#btn-save").addEventListener("click", save);

  /* ---------- publish: commit the saved app.js and push it to the site ---------- */
  async function publish() {
    if (changes() || saving) return banner("Save first: Publish sends the saved app.js, not unsaved changes.", true);
    let st;
    try {
      const res = await api("/api/publish");
      if (!res.ok) throw new Error(await res.text());
      st = await res.json();
    } catch (err) {
      return banner(`Could not check what to publish. ${err.message === "Failed to fetch" ? "The editor's server is not running." : err.message}`, true);
    }
    if (st.branch !== "main") return banner(`The site is published from main, and the site folder is on ${st.branch}. Switch back to main to publish.`, true);
    if (st.problem) return banner(`Not published. ${st.problem}`, true);
    if (st.version !== version) return banner("app.js changed on disk since the editor read it. Press Reload, then Publish.", true);
    if (!st.changed && !st.ahead) return toast("Nothing to publish: the site already has this app.js.");
    const body = $("#dlg-confirm-body");
    body.textContent = "";
    $("#dlg-confirm-title").textContent = "Publish to the site?";
    const note = h("input", { value: st.summary, maxlength: "200", "aria-label": "Commit note" });
    const n = st.ahead;
    const commits = n && h("ul", {}, st.commits.map((c) => h("li", {}, h("code", {}, c))), n > st.commits.length ? h("li", {}, `and ${n - st.commits.length} more`) : null);
    body.append(...[
      h("p", {}, st.changed ? "This commits app.js and pushes it to GitHub." : `This pushes ${n} commit${n === 1 ? "" : "s"} not on GitHub yet:`),
      !st.changed && commits,
      st.changed && h("label", {}, "Commit note", note),
      st.outside && h("p", { class: "hint" }, "app.js also has changes outside the terminal. They go too."),
      st.changed && n && h("p", { class: "hint" }, `It also sends ${n} earlier commit${n === 1 ? "" : "s"} not on GitHub yet:`),
      st.changed && commits,
      h("p", {}, "The site updates a minute or two later."),
    ].filter(Boolean));
    const ok = $("#dlg-confirm-ok");
    ok.textContent = "Publish";
    ok.className = "primary";
    ok.hidden = false;
    ok.onclick = async () => {
      if (st.changed && !note.value.trim()) return note.focus();
      ok.disabled = true;
      try {
        const res = await api("/api/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: note.value, head: st.head, version: st.version }) });
        const text = await res.text();
        if (!res.ok) throw new Error(text || `The server answered ${res.status}.`);
        const { commit } = JSON.parse(text);
        $("#dlg-confirm").close();
        toast(commit ? `Published ${commit}. The site updates in a minute or two.` : "Nothing to publish.");
      } catch (err) {
        $("#dlg-confirm").close();
        banner(`Not published. ${err.message === "Failed to fetch" ? "The editor's server is not running." : err.message}`, true);
      } finally {
        ok.disabled = false;
      }
    };
    $("#dlg-confirm").showModal();
    if (st.changed) note.select();
  }
  $("#btn-publish").addEventListener("click", () => publish().catch(fail));
  $("#btn-reload").addEventListener("click", () => {
    if (changes() && !confirm("Read app.js from disk again and drop your unsaved changes?")) return;
    localStorage.removeItem(DRAFT_KEY);
    load().catch(fail);
  });
  window.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
      ev.preventDefault();
      save();
    }
  });
  window.addEventListener("beforeunload", (ev) => {
    if (d && changes()) {
      storeDraft();
      ev.preventDefault();
    }
  });
  $("#search").addEventListener("input", renderList);
  $("#filter").addEventListener("change", renderList);

  /* ---------- the preview: the real site, with the edited app.js ---------- */
  /* The preview is the site served under the other name of this machine (localhost), a different site to the browser:
     its code runs apart from the editor and its token. preview-control.js runs first in it. */
  const frame = $("#pv");
  const PREVIEW = `http://localhost:${location.port}`;
  let pvText = null;
  let pvPending = null;
  let pvLoading = false;
  let pvReady = false;
  let pvLoads = 0;

  /* one preview at a time, so the server never keeps an older draft than the frame shows */
  let pvChain = Promise.resolve();
  function preview(line, reload = false) {
    pvChain = pvChain.then(() => previewNow(line, reload)).catch(() => {});
    return pvChain;
  }
  async function previewNow(line, reload) {
    let text;
    try {
      text = M.apply(model, d, A);
    } catch (err) {
      log("error", `Fix the problems first: ${err.message.split("\n")[0]}`);
      return;
    }
    if (!reload && pvReady && text === pvText) {
      if (line) send(line);
      return;
    }
    try {
      const res = await api("/api/preview", { method: "POST", headers: { "Content-Type": "text/plain; charset=utf-8" }, body: text });
      if (!res.ok) throw new Error(`The server answered ${res.status}.`);
    } catch (err) {
      log("error", `The preview could not be updated: ${err.message}`);
      return;
    }
    pvText = text;
    pvPending = line || null;
    pvReady = false;
    pvLoading = true;
    frame.src = `${PREVIEW}/index.html?load=${++pvLoads}${$("#pv-fresh").checked ? "&fresh" : ""}`;
  }
  frame.addEventListener("load", () => {
    if (!pvLoading) return; // the empty frame before the first preview
    pvLoading = false;
    pvReady = true;
    if (pvPending) send(pvPending);
    pvPending = null;
  });
  function send(line) {
    log("info", `> ${line}`);
    frame.contentWindow.postMessage({ type: "run", line }, PREVIEW);
  }
  function log(level, text) {
    const ul = $("#pv-log");
    ul.append(h("li", { class: level }, text));
    while (ul.children.length > 60) ul.firstChild.remove();
    ul.scrollTop = ul.scrollHeight;
  }
  window.addEventListener("message", (ev) => {
    if (ev.source !== frame.contentWindow || ev.origin !== PREVIEW || !ev.data || ev.data.type !== "log") return;
    log(ev.data.level === "error" ? "error" : "warn", String(ev.data.text));
  });
  $("#pv-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const line = $("#pv-line").value.trim();
    if (line) preview(line);
    $("#pv-line").value = "";
  });
  $("#pv-reload").addEventListener("click", () => {
    $("#pv-log").textContent = "";
    preview(null, true);
  });

  /* ---------- the server ---------- */
  const liveLink = new EventSource(`/api/live?token=${encodeURIComponent(TOKEN)}`);
  let lost = false;
  liveLink.addEventListener("open", () => {
    if (lost) toast("Connected to the editor's server again.");
    lost = false;
  });
  liveLink.addEventListener("error", () => {
    if (lost) return;
    lost = true;
    banner(liveLink.readyState === EventSource.CLOSED
      ? "This tab belongs to an editor that has stopped. Start the editor again: unsaved changes come back."
      : "Lost the editor's server. Saving waits until it is back; your changes are kept.", true);
  });

  function fail(err) {
    status(h("span", { class: "bad" }, "Could not read app.js."));
    banner(String(err.message || err), true);
  }
  load().catch(fail);
})();
