/* Terminal editor model.
   Reads the SOS terminal's tables out of app.js (EGGS, GROUPS, SECRETS, ANIM, REACT, SECRET_WORDS and the three
   skins) and writes edits back into the same text, touching only what changed. Works in the browser
   (window.TerminalModel) and in Node (require), with acorn passed in. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TerminalModel = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const TABLES = ["EGGS", "GROUPS", "SECRETS", "ANIM", "REACT", "SECRET_WORDS", "BAISER_SAYS", "VELVET_SAYS", "FOOL_SAYS", "COMMANDS"];
  const SKINS = { baiser: "BAISER_SAYS", velvet: "VELVET_SAYS", fool: "FOOL_SAYS" };
  const IND = "    "; // a table entry's indent in app.js
  const ID_RE = /^[a-z][a-z0-9_]*$/;

  const OPTS = { ecmaVersion: "latest", sourceType: "script" };
  const parseJs = (acorn, text, comments) => acorn.parse(text, { ...OPTS, onComment: comments });
  const keyName = (p) => (p.key.type === "Identifier" ? p.key.name : String(p.key.value));
  const str = (s) => JSON.stringify(String(s));
  const keyText = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) || /^(0|[1-9]\d*)$/.test(k) ? k : str(k));
  const lineStart = (src, pos) => src.lastIndexOf("\n", pos - 1) + 1;
  const lineEnd = (src, pos) => (src.indexOf("\n", pos) < 0 ? src.length : src.indexOf("\n", pos));
  const lineOf = (src, pos) => src.slice(0, pos).split("\n").length;
  const syntax = (err) => err.message.replace(/\s*\(\d+:\d+\)$/, "");
  /* a set's name inside a comment: it must not end the comment or the line */
  const inComment = (s) => String(s).replace(/\*\//g, "*\\/").replace(/[\r\n]+/g, " ");

  /* A slice of app.js starts at its first character, so only the lines after the first carry the table's indent. */
  const dedent = (text) => text.replace(/\n {4}/g, "\n");
  const indent = (text) => text.replace(/\n(?=[^\n])/g, `\n${IND}`);
  /* Only text that comes back unchanged through dedent and indent can be edited and put back. */
  const roundTrips = (raw) => indent(dedent(raw)) === raw;

  function walk(node, fn) {
    if (!node || typeof node.type !== "string") return;
    fn(node);
    for (const k in node) {
      const v = node[k];
      if (Array.isArray(v)) v.forEach((c) => walk(c, fn));
      else if (v && typeof v === "object" && typeof v.type === "string") walk(v, fn);
    }
  }
  const memberName = (n) => (n.computed ? (n.property.type === "Literal" ? String(n.property.value) : null) : n.property.name);
  const isLit = (a) => a && a.type === "Literal" && typeof a.value === "string";
  /* found("id") calls under a node: the secrets it unlocks */
  const isUnlock = (n) => n.type === "CallExpression" && n.callee.type === "Identifier" && n.callee.name === "found" && isLit(n.arguments[0]);
  function unlocksIn(node) {
    const out = [];
    walk(node, (n) => isUnlock(n) && !out.includes(n.arguments[0].value) && out.push(n.arguments[0].value));
    return out;
  }

  /* app.js is one IIFE; the tables are declared at its top level. */
  function findTables(ast) {
    const found = {};
    const visit = (stmts) => {
      for (const s of stmts) {
        if (s.type !== "VariableDeclaration") continue;
        for (const d of s.declarations) if (d.id.type === "Identifier" && TABLES.includes(d.id.name)) found[d.id.name] = d.init;
      }
    };
    for (const s of ast.body) {
      const call = s.type === "ExpressionStatement" && s.expression.type === "CallExpression" ? s.expression : null;
      const fn = call && call.callee;
      if (fn && /FunctionExpression$/.test(fn.type) && fn.body.type === "BlockStatement") visit(fn.body.body);
    }
    const missing = TABLES.filter((t) => !found[t]);
    if (missing.length) throw new Error(`app.js has no ${missing.join(", ")} table.`);
    const want = { EGGS: "ArrayExpression", GROUPS: "ArrayExpression" };
    for (const t of TABLES) {
      if (found[t].type !== (want[t] || "ObjectExpression")) throw new Error(`${t} in app.js is not a plain ${want[t] ? "array" : "object"}.`);
    }
    return found;
  }

  /* ---------- read ---------- */

  function parse(src, acorn) {
    // shortcut: the editor writes LF lines only; .gitattributes keeps app.js LF on checkout
    if (src.includes("\r")) throw new Error("app.js has Windows (CRLF) line endings. Save it with LF line endings, then reload.");
    const ast = parseJs(acorn, src);
    const T = findTables(ast);
    const text = (n) => src.slice(n.start, n.end);
    const cannot = (table, node) => new Error(`${table} has an entry the editor cannot read, at line ${lineOf(src, node.start)}.`);

    const groupsAt = new Map(); // set key -> its element in GROUPS
    const groups = T.GROUPS.elements.map((el) => {
      const [k, label] = el && el.type === "ArrayExpression" ? el.elements : [];
      if (!k || !label || label.type !== "Literal" || !(k.type === "Literal" || (k.type === "Identifier" && k.name === "undefined"))) throw cannot("GROUPS", el || T.GROUPS);
      const key = k.type === "Literal" ? String(k.value) : null;
      groupsAt.set(key, [el.start, el.end]);
      return { key, label: String(label.value) };
    });

    const entries = new Map();
    const order = [];
    const get = (id) => {
      if (!entries.has(id)) {
        entries.set(id, { id, secret: false, group: null, hint: "", words: [], extraWords: [], run: null, anim: null, react: null, skins: {}, locked: [], at: { words: [], skins: {} } });
        order.push(id);
      }
      return entries.get(id);
    };

    for (const el of T.EGGS.elements) {
      const parts = el && el.type === "ArrayExpression" ? el.elements : [];
      if (parts.length < 2 || parts.length > 3 || !parts.every((p) => p && p.type === "Literal" && typeof p.value === "string")) throw cannot("EGGS", el || T.EGGS);
      const e = get(parts[0].value);
      e.secret = true;
      e.hint = parts[1].value;
      e.group = parts[2] ? parts[2].value : null;
      e.at.egg = [el.start, el.end];
    }

    for (const [table, field] of [["SECRETS", "run"], ["ANIM", "anim"]]) {
      for (const p of T[table].properties) {
        if (p.type !== "Property") throw cannot(table, p);
        const e = get(keyName(p));
        e[field] = dedent(text(p));
        e.at[field] = [p.start, p.end];
        if (!roundTrips(text(p))) e.locked.push(field);
      }
    }

    const commands = T.COMMANDS.properties.map(keyName);
    const words = new Map(); // every typed word, and the entry it reaches
    const orphanWords = [];
    for (const p of T.SECRET_WORDS.properties) {
      if (p.type !== "Property") throw cannot("SECRET_WORDS", p);
      const w = keyName(p);
      const v = p.value;
      if (v.type === "MemberExpression" && v.object.type === "Identifier" && v.object.name === "SECRETS" && memberName(v)) {
        const e = get(memberName(v));
        e.words.push(w);
        e.at.words.push([p.start, p.end]);
        words.set(w, e.id);
        continue;
      }
      const targets = [];
      walk(v, (n) => {
        if (n.type === "MemberExpression" && n.object.type === "Identifier" && n.object.name === "SECRETS" && memberName(n) && !targets.includes(memberName(n))) targets.push(memberName(n));
      });
      const item = { word: w, code: text(p), targets, at: [p.start, p.end] };
      if (!targets.length) orphanWords.push(item);
      targets.forEach((t) => get(t).extraWords.push(item));
      words.set(w, targets[0] || null);
    }

    const makers = new Set(); // functions app.js calls to make a reaction, such as loopNote("…")
    for (const p of T.REACT.properties) {
      if (p.type !== "Property") throw cannot("REACT", p);
      if (plainCall(p.value)) makers.add(p.value.callee.name);
      const e = get(keyName(p));
      e.react = dedent(text(p.value));
      e.at.react = [p.start, p.end, p.value.start, p.value.end];
      if (!roundTrips(text(p.value))) e.locked.push("react");
    }
    for (const [skin, table] of Object.entries(SKINS)) {
      for (const p of T[table].properties) {
        if (p.type !== "Property") throw cannot(table, p);
        const e = get(keyName(p));
        e.skins[skin] = dedent(text(p.value));
        e.at.skins[skin] = [p.start, p.end, p.value.start, p.value.end];
        if (!roundTrips(text(p.value))) e.locked.push(skin);
      }
    }

    for (const e of entries.values()) e.line = lineOf(src, (e.at.run || e.at.egg || e.at.anim || [0])[0]);

    // found("id") calls outside the parts the editor edits: those stay as they are whatever the draft says
    const editable = [];
    for (const e of entries.values()) {
      ["run", "anim", "react"].forEach((k) => e.at[k] && editable.push(e.at[k]));
      Object.values(e.at.skins).forEach((r) => editable.push(r));
    }
    const fixedUnlocks = [];
    walk(ast, (n) => {
      if (isUnlock(n) && !editable.some(([s, t]) => n.start >= s && n.start < t)) fixedUnlocks.push({ id: n.arguments[0].value, line: lineOf(src, n.start) });
    });
    return { src, ast, tables: T, groups, groupsAt, entries, order, commands, words, orphanWords, fixedUnlocks, makers };
  }

  /* What the editor works on: plain data, without positions. */
  function draft(model) {
    return {
      groups: model.groups.map((g) => ({ ...g })),
      entries: model.order.map((id) => {
        const e = model.entries.get(id);
        return {
          id, secret: e.secret, group: e.group, hint: e.hint, words: [...e.words], extraWords: e.extraWords.map((x) => ({ word: x.word, code: x.code })),
          run: e.run, anim: e.anim, react: e.react, skins: { ...e.skins }, locked: [...e.locked], line: e.line,
        };
      }),
    };
  }
  const sortedSkins = (e) => Object.fromEntries(Object.entries(e.skins || {}).filter(([, v]) => v != null).sort(([a], [b]) => (a < b ? -1 : 1)));
  /* an entry as text, for "has it changed?" (the order skins were set in does not count) */
  const sig = (e) => JSON.stringify({ ...e, skins: sortedSkins(e) });

  /* ---------- the simple forms: printed lines, and a list of effect calls ---------- */

  /* the editor checks every entry after each edit; most have not changed since the last check */
  const memo = new Map();
  const remember = (key, make) => {
    if (!memo.has(key)) {
      if (memo.size > 4000) memo.clear();
      memo.set(key, make());
    }
    return memo.get(key);
  };
  const parseMethod = (acorn, text, id) => remember(`m\u0000${id}\u0000${text}`, () => parseMethodNow(acorn, text, id));
  function parseMethodNow(acorn, text, id) {
    const raw = `({\n${text}\n})`;
    const comments = [];
    let ast;
    try {
      ast = parseJs(acorn, raw, comments);
    } catch (err) {
      return { error: `${syntax(err)}${err.loc ? ` (line ${err.loc.line - 1})` : ""}` };
    }
    const obj = ast.body.length === 1 && ast.body[0].type === "ExpressionStatement" ? ast.body[0].expression : null;
    if (!obj || obj.type !== "ObjectExpression" || obj.properties.length !== 1) return { error: "Write exactly one function." };
    const p = obj.properties[0];
    // a computed name or a getter runs when app.js loads; only a plain function waits to be called
    if (p.type !== "Property" || p.computed || p.kind !== "init" || !/FunctionExpression$/.test(p.value.type)) return { error: "Write it as a function: name(r) { … }." };
    if (keyName(p) !== id) return { error: `The function must be called ${id}.` };
    if (raw.slice(2, p.start).trim() || raw.slice(p.end, raw.length - 2).trim()) return { error: "Write only the function: nothing before or after it, not even a comment or a comma." };
    return { prop: p, raw, comments, unlocks: unlocksIn(p.value), params: p.value.params.map((x) => raw.slice(x.start, x.end)).join(", ") };
  }

  /* These values are built when app.js loads, so nothing in them may run then: a reaction is a function (or, as a few
     in app.js are, a maker of one called with plain text: problems() checks the maker is one app.js already uses);
     a skin line is plain text or a function. */
  const VALUE_TYPES = {
    react: [["ArrowFunctionExpression", "FunctionExpression", "CallExpression"], "Write it as a function: () => aside(\"…\")."],
    skin: [["Literal", "TemplateLiteral", "ArrowFunctionExpression", "FunctionExpression"], "Write it as text in quotes, or as a function."],
  };
  const plainCall = (n) => n.type === "CallExpression" && n.callee.type === "Identifier" && n.arguments.every(isLit);
  const parseValue = (acorn, text, kind) => remember(`v\u0000${kind}\u0000${text}`, () => parseValueNow(acorn, text, kind));
  function parseValueNow(acorn, text, kind) {
    let node;
    try {
      node = acorn.parseExpressionAt(text, 0, OPTS);
    } catch (err) {
      return { error: syntax(err) };
    }
    if (text.slice(0, node.start).trim() || text.slice(node.end).trim()) return { error: "Write one value: nothing before or after it, not even a comment or a comma." };
    const [types, hint] = VALUE_TYPES[kind];
    const runsNow = (node.type === "CallExpression" && !plainCall(node)) || (node.type === "TemplateLiteral" && node.expressions.length);
    if (!types.includes(node.type) || (node.type === "Literal" && typeof node.value !== "string") || runsNow) return { error: hint };
    return { node, unlocks: unlocksIn(node) };
  }

  /* print("…", "style") lines, then an optional found(id): the form view of an output. */
  function readLines(acorn, text, id) {
    if (!text) return null;
    const m = parseMethod(acorn, text, id);
    if (m.error || m.comments.length || m.prop.value.body.type !== "BlockStatement") return null;
    const body = m.prop.value.body.body;
    const lines = [];
    let unlock = false;
    for (let i = 0; i < body.length; i++) {
      const s = body[i];
      const c = s.type === "ExpressionStatement" && s.expression.type === "CallExpression" && s.expression.callee.type === "Identifier" ? s.expression : null;
      if (!c) return null;
      if (c.callee.name === "found" && i === body.length - 1 && c.arguments.length === 1 && isLit(c.arguments[0]) && c.arguments[0].value === id) {
        unlock = true;
        continue;
      }
      if (c.callee.name !== "print" || !c.arguments.length || c.arguments.length > 2 || !c.arguments.every(isLit)) return null;
      lines.push({ text: c.arguments[0].value, style: c.arguments[1] ? c.arguments[1].value : "" });
    }
    return { lines, unlock, params: m.params };
  }
  function buildLines(id, { lines, unlock, params = "" }) {
    const out = lines.map((l) => `  print(${str(l.text)}${l.style ? `, ${str(l.style)}` : ""});`);
    if (unlock) out.push(`  found(${str(id)});`);
    return `${keyText(id)}(${params}) {\n${out.join("\n")}\n}`;
  }

  /* fn(args); statements, one a line: the step view of an effect. */
  function readSteps(acorn, text, id) {
    if (!text) return null;
    const m = parseMethod(acorn, text, id);
    if (m.error || m.comments.length || m.prop.value.body.type !== "BlockStatement") return null;
    const steps = [];
    for (const s of m.prop.value.body.body) {
      if (s.type !== "ExpressionStatement" || s.expression.type !== "CallExpression" || /\n/.test(m.raw.slice(s.start, s.end))) return null;
      const c = s.expression;
      const args = c.arguments.length ? m.raw.slice(c.arguments[0].start, c.arguments[c.arguments.length - 1].end) : "";
      steps.push({ fn: m.raw.slice(c.callee.start, c.callee.end), args });
    }
    return { steps, params: m.params || "r" };
  }
  function buildSteps(id, { steps, params = "r" }) {
    return `${keyText(id)}(${params}) {\n${steps.map((s) => `  ${s.fn}(${s.args});`).join("\n")}\n}`;
  }

  /* ---------- checks ---------- */

  /* Problems that would stop a save, as [entry id, message]. */
  function problems(model, d, acorn) {
    const out = [];
    const said = new Set();
    const say = (id, msg) => {
      if (said.has(`${id}\u0000${msg}`)) return;
      said.add(`${id}\u0000${msg}`);
      out.push([id, msg]);
    };
    const ids = new Set();
    const owner = new Map();
    const groupKeys = new Set(d.groups.map((g) => g.key));
    model.commands.forEach((c) => owner.set(c, "a listed command"));
    model.orphanWords.forEach((x) => owner.set(x.word, "a special trigger"));
    d.entries.forEach((e) => e.extraWords.forEach((x) => owner.set(x.word, `${e.id}'s special trigger`)));
    const seenGroups = new Set();
    for (const g of d.groups) {
      if (seenGroups.has(g.key)) say("", `Two sets use the key ${g.key}.`);
      seenGroups.add(g.key);
      if (g.key !== null && !ID_RE.test(g.key)) say("", `The set key “${g.key}” uses a–z, 0–9 and _ only.`);
      if (g.key === "null") say("", "The set key null is the Terminal set's; pick another.");
      if (!g.label.trim()) say("", "Every set needs a name.");
    }
    const secrets = new Set(d.entries.filter((e) => e.secret).map((e) => e.id));
    const unlocked = new Set();
    const unreadable = new Set(); // entries with a part that does not parse: what they unlock is unknown
    // other code that unlocks a secret keeps doing so: that secret has to stay
    for (const u of model.fixedUnlocks) {
      unlocked.add(u.id);
      if (secrets.has(u.id)) continue;
      if (d.entries.some((e) => e.id === u.id)) say(u.id, `Line ${u.line} of app.js unlocks it, so it has to stay a secret.`);
      else say("", `Line ${u.line} of app.js unlocks ${u.id}; change that line before deleting ${u.id}.`);
    }
    for (const e of d.entries) {
      if (ids.has(e.id)) say(e.id, `Two entries are called ${e.id}.`);
      ids.add(e.id);
      const old = model.entries.get(e.id);
      if (!old && !ID_RE.test(e.id)) say(e.id, "A new name uses a–z, 0–9 and _, starting with a letter.");
      if (!old && model.commands.includes(e.id)) say(e.id, `${e.id} is already a listed command.`);
      if (!old && e.run == null) say(e.id, "A new entry needs an output.");
      if (e.secret && !groupKeys.has(e.group)) say(e.id, "Its set no longer exists.");
      if (e.secret && !e.hint.trim()) say(e.id, "A secret needs a hint.");
      const parts = [];
      for (const f of ["run", "anim"]) {
        if (e[f] == null) continue;
        const m = parseMethod(acorn, e[f].trim(), e.id);
        if (m.error) {
          say(e.id, `${f === "run" ? "Output" : "Effect"}: ${m.error}`);
          unreadable.add(e.id);
        } else parts.push(m);
      }
      for (const [f, kind, v] of [["Reaction", "react", e.react], ...Object.entries(e.skins).map(([k, v]) => [`${k} line`, "skin", v])]) {
        if (v == null) continue;
        const m = parseValue(acorn, v.trim(), kind);
        const maker = m.node && m.node.type === "CallExpression" && !model.makers.has(m.node.callee.name);
        if (m.error || maker) {
          say(e.id, `${f}: ${m.error || VALUE_TYPES.react[1]}`);
          unreadable.add(e.id);
        } else parts.push(m);
      }
      for (const m of parts) {
        for (const u of m.unlocks) {
          unlocked.add(u);
          if (secrets.has(u)) continue;
          say(e.id, u === e.id ? "Only a secret can unlock itself: take found() out, or tick Counts as a secret." : `found("${u}") unlocks ${u}, which is not a secret.`);
        }
      }
      if (old) {
        for (const f of old.locked) {
          const now = f in SKINS ? e.skins[f] : e[f];
          const was = f in SKINS ? old.skins[f] : old[f];
          if (now !== was) say(e.id, `Its ${f} has multi-line text the editor cannot put back; edit that part in app.js.`);
        }
        // other code that calls this output or effect would break without it
        for (const [f, table, what] of [["run", "SECRETS", "output"], ["anim", "ANIM", "effect"]]) {
          if (old[f] == null || e[f] != null) continue;
          const r = references(model, e.id).hard.find((x) => x.kind === table);
          if (r) say(e.id, `Line ${r.line} of app.js calls its ${what}; change that line first.`);
        }
      }
      if (e.words.length && e.run == null) say(e.id, "Typed words need an output to run.");
      for (const w of e.words) {
        if (!w || /\s/.test(w)) say(e.id, `“${w}” cannot be typed as one word.`);
        else if (w !== w.toLowerCase()) say(e.id, `“${w}” has capitals; the terminal lowercases what is typed.`);
        else if (w === "__proto__") say(e.id, "“__proto__” cannot be a typed word.");
        const who = owner.get(w);
        if (who && who !== e.id) say(e.id, `“${w}” already belongs to ${who}.`);
        owner.set(w, e.id);
      }
    }
    for (const id of secrets) if (!unlocked.has(id) && !unreadable.has(id)) say(id,"Nothing unlocks this secret: tick “Unlocks the secret” under What it prints.");
    return out;
  }

  /* What points at an entry from outside its own parts. Hard ones break the page, or the tally, if it goes:
     SECRETS.id or ANIM.id, and found("id"). Soft ones (has("id")) just find nothing. */
  const refIndex = new WeakMap();
  function references(model, id) {
    const e = model.entries.get(id);
    if (!e) return { hard: [], soft: [] };
    if (!refIndex.has(model)) {
      const idx = new Map();
      const add = (key, kind, n) => (idx.get(key) || idx.set(key, []).get(key)).push({ kind, n });
      walk(model.ast, (n) => {
        if (n.type === "MemberExpression" && n.object.type === "Identifier" && (n.object.name === "SECRETS" || n.object.name === "ANIM") && memberName(n)) add(memberName(n), n.object.name, n);
        else if (n.type === "CallExpression") {
          const c = n.callee;
          const name = c.type === "Identifier" ? c.name : c.type === "MemberExpression" && !c.computed && c.object.type === "Identifier" ? `${c.object.name}.${c.property.name}` : "";
          if (!["found", "has", "foundEggs.has"].includes(name)) return;
          n.arguments.filter(isLit).forEach((a) => add(a.value, name === "found" ? "found" : "has", n));
        }
      });
      refIndex.set(model, idx);
    }
    const own = [];
    ["egg", "run", "anim", "react"].forEach((k) => e.at[k] && own.push(e.at[k]));
    e.at.words.forEach((r) => own.push(r));
    Object.values(e.at.skins).forEach((r) => own.push(r));
    e.extraWords.filter((x) => x.targets.length === 1).forEach((x) => own.push(x.at));
    const hard = [];
    const soft = [];
    for (const { kind, n } of refIndex.get(model).get(id) || []) {
      if (own.some(([s, t]) => n.start >= s && n.start < t)) continue;
      const line = { kind, line: lineOf(model.src, n.start), text: model.src.slice(lineStart(model.src, n.start), lineEnd(model.src, n.start)).trim().slice(0, 160) };
      (kind === "has" ? soft : hard).push(line);
    }
    return { hard, soft };
  }

  /* ---------- merge: changes made here, put on top of a newer app.js ---------- */

  const FIELDS = { secret: "secret", group: "set", hint: "hint", words: "typed words", run: "output", anim: "effect", react: "reaction" };
  const core = (e) => JSON.stringify([...Object.keys(FIELDS).map((f) => e[f]), sortedSkins(e)]);
  /* base: the draft as the editor last read it; mine: the draft with the changes made here; theirs: the newer file.
     Each field takes mine where it changed here, else theirs. Where both changed it, mine wins and it is listed. */
  function merge(base, mine, theirs) {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const conflicts = [];
    const pick = (b, m, t, what) => {
      if (same(m, b)) return t;
      if (!same(t, b) && !same(t, m)) conflicts.push(what);
      return m;
    };
    const B = new Map(base.entries.map((e) => [e.id, e]));
    const Mi = new Map(mine.entries.map((e) => [e.id, e]));
    const Th = new Map(theirs.entries.map((e) => [e.id, e]));
    const entries = [];
    for (const t of theirs.entries) {
      const b = B.get(t.id);
      const m = Mi.get(t.id);
      if (!m) {
        if (b && core(b) !== core(t)) conflicts.push(`${t.id} (deleted here)`);
        if (!b) entries.push(t); // new in the file
        continue;
      }
      if (!b) {
        if (core(m) !== core(t)) conflicts.push(`${t.id} (made in both)`);
        entries.push({ ...m, extraWords: t.extraWords, locked: t.locked, line: t.line });
        continue;
      }
      const e = { ...t, skins: {} };
      for (const f of Object.keys(FIELDS)) e[f] = pick(b[f], m[f], t[f], `${t.id} (${FIELDS[f]})`);
      for (const k of Object.keys(SKINS)) {
        const v = pick(b.skins[k] ?? null, m.skins[k] ?? null, t.skins[k] ?? null, `${t.id} (${k} line)`);
        if (v != null) e.skins[k] = v;
      }
      entries.push(e);
    }
    for (const m of mine.entries) {
      if (Th.has(m.id)) continue;
      const b = B.get(m.id);
      if (!b) entries.push(m); // new here
      else if (core(b) !== core(m)) {
        conflicts.push(`${m.id} (deleted in app.js)`);
        entries.push({ ...m, extraWords: [], locked: [], line: null });
      }
    }

    const gB = new Map(base.groups.map((g) => [g.key, g.label]));
    const gM = new Map(mine.groups.map((g) => [g.key, g.label]));
    const gT = new Map(theirs.groups.map((g) => [g.key, g.label]));
    const setName = (k) => `set ${k == null ? "Terminal" : k}`;
    const groups = [];
    for (const [k, label] of gT) {
      if (!gM.has(k)) {
        if (gB.has(k) && gB.get(k) !== label) conflicts.push(`${setName(k)} (removed here)`);
        if (!gB.has(k)) groups.push({ key: k, label }); // new in the file
        continue;
      }
      if (!gB.has(k)) {
        if (gM.get(k) !== label) conflicts.push(setName(k));
        groups.push({ key: k, label: gM.get(k) });
        continue;
      }
      groups.push({ key: k, label: pick(gB.get(k), gM.get(k), label, setName(k)) });
    }
    for (const [k, label] of gM) {
      if (gT.has(k)) continue;
      if (!gB.has(k)) groups.push({ key: k, label }); // new here
      else if (gB.get(k) !== label) {
        conflicts.push(`${setName(k)} (removed in app.js)`);
        groups.push({ key: k, label });
      }
    }
    return { groups, entries, conflicts };
  }

  /* ---------- write ---------- */

  function apply(model, d, acorn) {
    const bad = problems(model, d, acorn);
    if (bad.length) throw new Error(bad.map(([id, m]) => (id ? `${id}: ${m}` : m)).join("\n"));
    const src = model.src;
    const T = model.tables;
    const edits = [];
    const replace = (s, t, text) => edits.push({ s, t, text, i: edits.length });
    const insert = (pos, text) => replace(pos, pos, text);
    const tx = (v) => (v == null ? null : v.trim());

    /* Remove a table entry that runs over several lines: its whole lines when it stands alone, else it and one comma. */
    function remove(s, t) {
      const ls = lineStart(src, s);
      let a = t;
      while (src[a] === " ") a++;
      const comma = src[a] === ",";
      if (comma) a++;
      while (src[a] === " ") a++;
      if (!src.slice(ls, s).trim() && (src[a] === "\n" || a >= src.length)) return replace(ls, Math.min(a + 1, src.length), "");
      if (comma) return replace(s, a, "");
      let b = s;
      while (src[b - 1] === " ") b--;
      if (src[b - 1] === ",") b--;
      replace(b, t, "");
    }
    /* Every removal, at once, as [start, end, text to put in its place]. A line that holds several entries is written
       again in one piece; a line left with nothing on it goes whole. */
    const cuts = [];
    function removeAll() {
      const byLine = new Map();
      for (const r of cuts) {
        const ls = lineStart(src, r[0]);
        if (!byLine.has(ls)) byLine.set(ls, []);
        byLine.get(ls).push(r);
      }
      for (const [ls, rs] of byLine) {
        rs.sort((x, y) => x[0] - y[0]);
        const le = lineEnd(src, ls);
        if (!rs.every(([, t]) => t <= le)) {
          // a method over several lines
          rs.forEach(([s, t, put]) => {
            if (put != null) throw new Error("The editor tried to rewrite a multi-line part in place; nothing was written.");
            remove(s, t);
          });
          continue;
        }
        let left = "";
        let line = "";
        let p = ls;
        for (const [s, t, put] of rs) {
          left += src.slice(p, s);
          line += src.slice(p, s);
          let a = t;
          while (src[a] === " ") a++;
          if (src[a] === ",") a++;
          while (src[a] === " " && a < le) a++;
          if (put != null) line += `${put}, `;
          p = Math.max(p, a);
        }
        left += src.slice(p, le);
        line += src.slice(p, le);
        const puts = rs.filter((r) => r[2] != null).map((r) => r[2]);
        if (!/[^\s,]/.test(left)) replace(ls, Math.min(le + 1, src.length), puts.map((x) => `${IND}${x},\n`).join(""));
        else replace(ls, le, line.replace(/[ \t]+$/, ""));
      }
    }
    /* Insert after an entry (past its comma), or before the table's closing bracket. */
    function after(end, text) {
      let p = end;
      while (src[p] === " ") p++;
      if (src[p] === ",") insert(p + 1, `\n${IND}${indent(text)},`);
      else insert(end, `,\n${IND}${indent(text)}`);
    }
    const commaDone = new Set();
    function atEnd(node, text, head = "") {
      const ls = lineStart(src, node.end - 1);
      let q = ls - 1;
      while (q > node.start && /\s/.test(src[q])) q--;
      if (src[q] !== "," && q !== node.start && !commaDone.has(node)) insert(q + 1, ",");
      commaDone.add(node);
      insert(ls, `${head}${IND}${indent(text)},\n`);
    }

    const orig = model.entries;
    const now = new Map(d.entries.map((e) => [e.id, e]));
    const labelOf = (key) => (d.groups.find((g) => g.key === key) || model.groups.find((g) => g.key === key) || { label: key || "Terminal" }).label;
    /* A new part goes after the last part of its set in that table that stays where it is. */
    const headDone = new Set();
    function place(field, e, text, head) {
      let last = null;
      for (const id of model.order) {
        const o = orig.get(id);
        const n = now.get(id);
        const stays = n && (field === "egg" ? n.secret : n[field] != null);
        if (o.at[field] && stays && o.group === e.group) last = o.at[field];
      }
      if (last) return after(last[1], text);
      atEnd({ egg: T.EGGS, run: T.SECRETS, anim: T.ANIM }[field], text, headDone.has(`${field}\u0000${e.group}`) ? "" : head);
      headDone.add(`${field}\u0000${e.group}`);
    }

    // entries that are gone
    for (const id of model.order) {
      if (now.has(id)) continue;
      const refs = references(model, id);
      if (refs.hard.length) throw new Error(`${id} is still used at line ${refs.hard[0].line}; nothing was written.`);
      const o = orig.get(id);
      ["egg", "run", "anim", "react"].forEach((k) => o.at[k] && cuts.push([o.at[k][0], o.at[k][1]]));
      o.at.words.forEach(([s, t]) => cuts.push([s, t]));
      Object.values(o.at.skins).forEach(([s, t]) => cuts.push([s, t]));
      o.extraWords.filter((x) => x.targets.length === 1).forEach((x) => cuts.push([x.at[0], x.at[1]]));
    }

    const eggText = (e) => `[${str(e.id)}, ${str(e.hint)}${e.group != null ? `, ${str(e.group)}` : ""}]`;
    const wordLine = (e) => e.words.map((w) => `${keyText(w)}: SECRETS.${e.id}`).join(", ");
    for (const e of d.entries) {
      const o = orig.get(e.id);
      const label = inComment(labelOf(e.group));

      // the secret's line in EGGS
      if (o && o.at.egg && !e.secret) cuts.push([...o.at.egg]);
      else if (o && o.at.egg) {
        if (o.hint !== e.hint || o.group !== e.group) replace(...o.at.egg, eggText(e));
      } else if (e.secret) place("egg", e, eggText(e), `${IND}// ${label}\n`);

      // output and effect: one method each
      for (const field of ["run", "anim"]) {
        const was = o && o.at[field];
        const text = tx(e[field]);
        if (was && text == null) cuts.push([...was]);
        else if (was && text !== o[field]) replace(was[0], was[1], indent(text));
        else if (!was && text != null) place(field, e, text, field === "run" ? `\n${IND}/* ----- ${label} ----- */\n` : `${IND}/* ${label} */\n`);
      }

      // typed words: written again as one line, where the first of them stood
      const before = o ? o.words : [];
      if (before.join("\n") !== e.words.join("\n")) {
        o && o.at.words.forEach(([s, t], i) => cuts.push([s, t, i === 0 && e.words.length ? wordLine(e) : null]));
        if (!before.length && e.words.length) atEnd(T.SECRET_WORDS, wordLine(e));
      }

      // reaction and skin lines: one value each
      const one = (was, before, value, table) => {
        if (was && value == null) cuts.push([was[0], was[1]]);
        else if (was && value !== before) replace(was[2], was[3], indent(value));
        else if (!was && value != null) atEnd(table, `${keyText(e.id)}: ${value}`);
      };
      one(o && o.at.react, o && o.react, tx(e.react), T.REACT);
      for (const [skin, table] of Object.entries(SKINS)) one(o && o.at.skins[skin], o && o.skins[skin], tx(e.skins[skin]), T[table]);
    }

    // sets: only the ones that changed; new ones go after the last that stays
    const gText = (g) => `[${g.key == null ? "undefined" : str(g.key)}, ${str(g.label)}]`;
    const gNow = new Map(d.groups.map((g) => [g.key, g]));
    const added = d.groups.filter((g) => !model.groupsAt.has(g.key));
    const anchor = [...model.groups].reverse().find((g) => gNow.has(g.key));
    for (const g of model.groups) {
      const n = gNow.get(g.key);
      const [s, t] = model.groupsAt.get(g.key);
      const extra = g === anchor ? added : [];
      if (!n) cuts.push([s, t]);
      else if (n.label !== g.label || extra.length) cuts.push([s, t, [n, ...extra].map(gText).join(", ")]);
    }
    if (!anchor) added.forEach((g) => atEnd(T.GROUPS, gText(g)));

    removeAll();
    // apply from the end, so earlier positions hold; at one spot a removal goes first, and insertions keep their order
    edits.sort((a, b) => b.s - a.s || b.t - a.t || b.i - a.i);
    for (let i = 1; i < edits.length; i++) {
      if (edits[i].t > edits[i - 1].s) throw new Error("Two changes overlap in app.js; nothing was written. Save fewer changes at once.");
    }
    let out = src;
    for (const x of edits) out = out.slice(0, x.s) + x.text + out.slice(x.t);
    parse(out, acorn); // the result must read back, or nothing is written
    return out;
  }

  return { parse, draft, sig, merge, readLines, buildLines, readSteps, buildSteps, parseMethod, parseValue, problems, references, apply, ID_RE, SKINS };
});
