/* Checks the editor's model against the real app.js: node tools/terminal-editor/test.js
   Every edit kind is applied, read back, and checked to leave the rest of the file alone. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const acorn = require("./vendor/acorn.js");
const M = require("./model.js");

const src = fs.readFileSync(path.join(__dirname, "..", "..", "app.js"), "utf8");
const model = M.parse(src, acorn);
const fresh = () => M.draft(model);
const find = (d, id) => d.entries.find((e) => e.id === id);
const run = (name, fn) => {
  try {
    fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    console.log(`FAIL  ${name}\n${err.stack}`);
    process.exitCode = 1;
  }
};
/* everything but the named entries reads back exactly as before */
function othersUnchanged(out, ids) {
  const after = M.parse(out, acorn);
  for (const id of model.order) {
    if (ids.includes(id)) continue;
    const a = model.entries.get(id);
    const b = after.entries.get(id);
    assert.ok(b, `${id} went missing`);
    for (const f of ["secret", "group", "hint", "run", "anim", "react"]) assert.deepEqual(b[f], a[f], `${id}.${f} changed`);
    assert.deepEqual(b.words, a.words, `${id} words changed`);
    assert.deepEqual(b.skins, a.skins, `${id} skins changed`);
  }
  return after;
}

const lines = model.order.filter((id) => M.readLines(acorn, model.entries.get(id).run, id)).length;
const steps = model.order.filter((id) => M.readSteps(acorn, model.entries.get(id).anim, id)).length;
const locked = model.order.filter((id) => model.entries.get(id).locked.length);
console.log(`read  ${model.entries.size} entries, ${[...model.entries.values()].filter((e) => e.secret).length} secrets, ${model.groups.length} sets; ${lines} outputs as lines, ${steps} effects as steps; locked parts: ${locked.join(", ") || "none"}`);

run("nothing changed writes the same file", () => assert.equal(M.apply(model, fresh(), acorn), src));

run("lines and steps rebuild to the same text", () => {
  for (const id of model.order) {
    const e = model.entries.get(id);
    const l = M.readLines(acorn, e.run, id);
    if (l) assert.deepEqual(M.readLines(acorn, M.buildLines(id, l), id), l, id);
    const s = M.readSteps(acorn, e.anim, id);
    if (s) assert.deepEqual(M.readSteps(acorn, M.buildSteps(id, s), id), s, id);
  }
});

run("edit an output, a hint and a set", () => {
  const d = fresh();
  const e = find(d, "sayori");
  const l = M.readLines(acorn, e.run, "sayori");
  l.lines[0].text = "Art by Sayori — \"NEKO WORKs\".";
  e.run = M.buildLines("sayori", l);
  e.hint = "Credit the artist, please.";
  find(d, "sudo").group = "neko";
  const out = M.apply(model, d, acorn);
  const after = othersUnchanged(out, ["sayori", "sudo"]);
  assert.equal(M.readLines(acorn, after.entries.get("sayori").run, "sayori").lines[0].text, "Art by Sayori — \"NEKO WORKs\".");
  assert.equal(after.entries.get("sayori").hint, "Credit the artist, please.");
  assert.equal(after.entries.get("sudo").group, "neko");
  assert.ok(Math.abs(out.length - src.length) < 80, "the change stayed small");
});

run("add a secret with every part", () => {
  const d = fresh();
  d.entries.push({
    id: "testegg", secret: true, group: "neko", hint: "Test it.", words: ["testegg", "te", "テスト"], extraWords: [],
    run: M.buildLines("testegg", { lines: [{ text: "Hello there.", style: "" }, { text: "(quietly)", style: "dim" }], unlock: true }),
    anim: M.buildSteps("testegg", { steps: [{ fn: "typeOut", args: "r[0], 800" }, { fn: "shake", args: "3" }] }),
    react: '() => has("sayori") && aside("(Sayori waves.)")', skins: { baiser: '"BAISER> Tested."' }, locked: [],
  });
  const out = M.apply(model, d, acorn);
  const after = othersUnchanged(out, ["testegg"]);
  const t = after.entries.get("testegg");
  assert.ok(t.secret && t.group === "neko" && t.hint === "Test it.");
  assert.deepEqual(t.words, ["testegg", "te", "テスト"]);
  assert.deepEqual(M.readSteps(acorn, t.anim, "testegg").steps.map((s) => s.fn), ["typeOut", "shake"]);
  assert.equal(t.skins.baiser, '"BAISER> Tested."');
  assert.ok(t.react.includes("Sayori waves"));
  // it sits with its set
  const eggs = after.tables.EGGS.elements.map((el) => el.elements[0].value);
  const at = eggs.indexOf("testegg");
  assert.equal(after.entries.get(eggs[at - 1]).group, "neko");
});

run("add a secret in a new set", () => {
  const d = fresh();
  d.groups.push({ key: "newset", label: "A New Set" });
  d.entries.push({ id: "firstofset", secret: true, group: "newset", hint: "First.", words: ["firstofset"], extraWords: [], run: M.buildLines("firstofset", { lines: [{ text: "One.", style: "gold" }], unlock: true }), anim: null, react: null, skins: {}, locked: [] });
  const out = M.apply(model, d, acorn);
  const after = othersUnchanged(out, ["firstofset"]);
  assert.equal(after.groups.at(-1).label, "A New Set");
  assert.equal(after.entries.get("firstofset").group, "newset");
  assert.ok(out.includes("// A New Set") && out.includes("/* ----- A New Set ----- */"));
});

run("delete a secret and everything of it", () => {
  const d = fresh();
  const refs = M.references(model, "sayori");
  assert.equal(refs.hard.length, 0);
  d.entries = d.entries.filter((e) => e.id !== "sayori");
  const out = M.apply(model, d, acorn);
  const after = othersUnchanged(out, ["sayori"]);
  const left = after.entries.get("sayori");
  assert.ok(!left || (!left.secret && !left.run && !left.anim && !left.words.length), "sayori is gone from every table");
  assert.ok(!/\bSECRETS\.sayori\b/.test(out));
});

run("a delete that would break the page is refused", () => {
  const refs = M.references(model, "partytrick");
  assert.ok(refs.hard.length > 0, "partytrick is called from a word it shares with candyAnswer");
  const d = fresh();
  d.entries = d.entries.filter((e) => e.id !== "partytrick");
  assert.throws(() => M.apply(model, d, acorn), /still used/);
});

run("words on a shared line, and a line of their own", () => {
  const d = fresh();
  find(d, "red").words = ["red", "akai"];
  find(d, "hello").words = ["hello", "hey"];
  const out = M.apply(model, d, acorn);
  const after = othersUnchanged(out, ["red", "hello"]);
  assert.deepEqual(after.entries.get("red").words, ["red", "akai"]);
  assert.deepEqual(after.entries.get("hello").words, ["hello", "hey"]);
  assert.deepEqual(after.entries.get("blue").words, model.entries.get("blue").words);
  assert.ok(!/\n[ ]+\n/.test(out.slice(after.tables.SECRET_WORDS.start, after.tables.SECRET_WORDS.end)), "no blank line left in the words");
});

run("a taken word is refused", () => {
  const d = fresh();
  find(d, "sayori").words.push("sudo");
  assert.throws(() => M.apply(model, d, acorn), /already belongs to sudo/);
  const d2 = fresh();
  find(d2, "sayori").words.push("help");
  assert.throws(() => M.apply(model, d2, acorn), /listed command/);
});

run("drop an effect, make a secret a plain command, rename a set", () => {
  const d = fresh();
  find(d, "sudo").anim = null;
  const s = find(d, "sayori");
  s.secret = false;
  s.run = M.buildLines("sayori", { ...M.readLines(acorn, s.run, "sayori"), unlock: false }); // as the editor does
  d.groups.find((g) => g.key === "neko").label = "Nekopara (all-ages)";
  const out = M.apply(model, d, acorn);
  const after = othersUnchanged(out, ["sudo", "sayori"]);
  assert.equal(after.entries.get("sudo").anim, null);
  assert.equal(after.entries.get("sayori").secret, false);
  assert.equal(after.groups.find((g) => g.key === "neko").label, "Nekopara (all-ages)");
  assert.equal(after.groups.length, model.groups.length);
});

run("a syntax error is refused and names the part", () => {
  const d = fresh();
  find(d, "sudo").run = "sudo() {\n  print(\"oops\";\n}";
  assert.throws(() => M.apply(model, d, acorn), /sudo: Output/);
});

run("many changes at once", () => {
  const d = fresh();
  find(d, "red").words = ["red", "akai"];
  find(d, "blue").words = ["blue", "aoi"];
  find(d, "sudo").anim = null;
  find(d, "moon").hint = "Look up.";
  d.entries = d.entries.filter((e) => e.id !== "sayori");
  d.entries.push({ id: "zz", secret: false, group: null, hint: "", words: ["zz"], extraWords: [], run: M.buildLines("zz", { lines: [{ text: "z", style: "" }], unlock: false }), anim: null, react: null, skins: {}, locked: [] });
  const out = M.apply(model, d, acorn);
  const after = othersUnchanged(out, ["red", "blue", "sudo", "moon", "sayori", "zz"]);
  assert.deepEqual(after.entries.get("blue").words, ["blue", "aoi"]);
  assert.equal(after.entries.get("zz").secret, false);
});

/* ---------- from the review ---------- */

const problemsOf = (d) => M.problems(model, d, acorn).map(([id, m]) => `${id}: ${m}`).join("\n");

run("code that would break the page when it loads is refused", () => {
  const cases = [
    ["react", "moon", '() => aside("x"), notDefined'],
    ["react", "moon", 'has("sayori") && aside("hi")'],
    ["react", "moon", '() => aside("x") // a note'],
    ["react", "moon", 'aside("hi")'],
    ["react", "moon", "notDefined()"],
    ["react", "moon", "loopNote(notDefined)"],
    ["react", "moon", '(() => { throw new Error("x"); })()'],
    ["skin", "sudo", "notText"],
    ["skin", "sudo", "`BAISER> ${notDefined}`"],
    ["run", "sudo", '[sudo]() {\n  print("x");\n}'],
    ["run", "sudo", 'get sudo() {\n  print("x");\n}'],
    ["run", "sudo", 'sudo() {\n  print("x");\n} // a note'],
    ["run", "sudo", 'sudo() {\n  print("x");\n},'],
  ];
  for (const [part, id, text] of cases) {
    const d = fresh();
    const e = find(d, id);
    if (part === "skin") e.skins.baiser = text;
    else e[part] = text;
    assert.ok(problemsOf(d).startsWith(`${id}: `), `${part} ${JSON.stringify(text)} passed`);
  }
});

run("clearing an output that other code calls is refused", () => {
  const d = fresh();
  const e = find(d, "accept");
  e.run = null;
  e.words = [];
  assert.match(problemsOf(d), /accept: Line \d+ of app\.js calls its output/);
});

run("found() keeps its secret", () => {
  const d = fresh();
  find(d, "konami").secret = false;
  assert.match(problemsOf(d), /konami: Line \d+ of app\.js unlocks it/);
  const d2 = fresh();
  const s = find(d2, "sayori");
  s.secret = false;
  s.run = s.run.replace(/found\("sayori"\)/, "found('sayori')");
  assert.match(problemsOf(d2), /sayori: Only a secret can unlock itself/);
  const d3 = fresh();
  const t = find(d3, "sayori");
  t.run = M.buildLines("sayori", { ...M.readLines(acorn, t.run, "sayori"), unlock: false });
  assert.match(problemsOf(d3), /sayori: Nothing unlocks this secret/);
  const d4 = fresh();
  find(d4, "sayori").run = 'sayori() {\n  print("x";\n  found("sayori");\n}';
  assert.doesNotMatch(problemsOf(d4), /Nothing unlocks/, "a syntax error is the only problem named");
  const d5 = fresh();
  find(d5, "sayori").react = 'loopNote("(a note)")';
  assert.equal(problemsOf(d5), "", "a reaction made the way app.js makes them passes");
  assert.ok(M.references(model, "konami").hard.some((r) => r.kind === "found"), "a found() elsewhere blocks a delete");
});

run("a trailing newline in code view changes nothing", () => {
  const d = fresh();
  find(d, "sudo").run += "\n\n";
  find(d, "sudo").anim += "\n";
  assert.equal(M.apply(model, d, acorn), src);
});

run("a set name cannot break the comments it is written into", () => {
  const d = fresh();
  d.groups.push({ key: "odd", label: "A */ B\nC" });
  d.entries.push({ id: "oddone", secret: true, group: "odd", hint: "Odd.", words: ["oddone"], extraWords: [], run: M.buildLines("oddone", { lines: [{ text: "Odd.", style: "" }], unlock: true }), anim: M.buildSteps("oddone", { steps: [{ fn: "shake", args: "2" }] }), react: null, skins: {}, locked: [] });
  const after = othersUnchanged(M.apply(model, d, acorn), ["oddone"]);
  assert.equal(after.groups.at(-1).label, "A */ B\nC");
});

run("new parts keep the order they were added in, with one heading per new set", () => {
  const d = fresh();
  d.groups.push({ key: "zset", label: "Z Set" });
  const add = (id, group) => d.entries.push({ id, secret: true, group, hint: "H.", words: [id], extraWords: [], run: M.buildLines(id, { lines: [{ text: id, style: "" }], unlock: true }), anim: M.buildSteps(id, { steps: [{ fn: "shake", args: "2" }] }), react: null, skins: {}, locked: [] });
  add("alpha1", "zset");
  add("beta2", "zset");
  add("gamma3", "neko");
  add("delta4", "neko");
  const out = M.apply(model, d, acorn);
  const after = othersUnchanged(out, ["alpha1", "beta2", "gamma3", "delta4"]);
  const eggs = after.tables.EGGS.elements.map((el) => el.elements[0].value);
  assert.ok(eggs.indexOf("alpha1") < eggs.indexOf("beta2") && eggs.indexOf("gamma3") < eggs.indexOf("delta4"), eggs.slice(-6).join(" "));
  assert.equal(out.split("// Z Set").length - 1, 1);
  assert.equal(out.split("/* ----- Z Set ----- */").length - 1, 1);
  assert.equal(out.split("/* Z Set */").length - 1, 1);
});

run("renaming, adding and removing sets touches only those sets", () => {
  const d = fresh();
  d.groups.find((g) => g.key === "neko").label = "Nekopara (all-ages)";
  d.groups.push({ key: "emptyset", label: "Empty" });
  const out = M.apply(model, d, acorn);
  const a = src.split("\n");
  const b = out.split("\n");
  assert.equal(b.length, a.length);
  assert.ok(a.filter((l, i) => l !== b[i]).length <= 2, "at most the renamed line and the last line changed");
  const d2 = M.draft(M.parse(out, acorn));
  d2.groups = d2.groups.filter((g) => g.key !== "emptyset");
  assert.equal(M.apply(M.parse(out, acorn), d2, acorn).split("\n").length, a.length);
});

run("typed words leave no trailing spaces or blank lines", () => {
  const d = fresh();
  for (const e of d.entries.filter((x) => x.words.length).slice(0, 60)) e.words.push(`${e.id}zz`);
  const out = M.apply(model, d, acorn);
  othersUnchanged(out, d.entries.slice(0, 400).map((e) => e.id));
  assert.ok(!/[ \t]+$/m.test(out), "a line ends in a space");
  assert.ok(!/^[ \t]+$/m.test(out), "a line is only spaces");
});

run("__proto__ as a word and null as a set key are refused", () => {
  const d = fresh();
  find(d, "sayori").words.push("__proto__");
  d.groups.push({ key: "null", label: "Null" });
  const p = problemsOf(d);
  assert.match(p, /__proto__/);
  assert.match(p, /null is the Terminal set's/);
});

run("app.js with CRLF line endings is refused, not mangled", () => {
  assert.throws(() => M.parse(src.replace(/\n/g, "\r\n"), acorn), /CRLF/);
});

run("merge: changes from both sides are kept", () => {
  const base = fresh();
  // the file on disk changed: moon's output, a new set with a secret in it, and a set renamed
  const t = fresh();
  find(t, "moon").hint = "Changed on disk.";
  t.groups.push({ key: "disk", label: "From Disk" });
  t.entries.push({ id: "diskegg", secret: true, group: "disk", hint: "Disk.", words: ["diskegg"], extraWords: [], run: M.buildLines("diskegg", { lines: [{ text: "d", style: "" }], unlock: true }), anim: null, react: null, skins: {}, locked: [] });
  t.groups.find((g) => g.key === "tale").label = "Monogatari (disk)";
  const theirs = M.draft(M.parse(M.apply(model, t, acorn), acorn));
  // here: moon's output, sudo deleted, another set renamed, a new secret
  const mine = fresh();
  const moon = find(mine, "moon");
  moon.react = '() => aside("(here)")';
  mine.entries = mine.entries.filter((e) => e.id !== "sudo");
  mine.groups.find((g) => g.key === "neko").label = "Neko (here)";
  const m = M.merge(base, mine, theirs);
  assert.deepEqual(m.conflicts, []);
  const by = (id) => m.entries.find((e) => e.id === id);
  assert.equal(by("moon").hint, "Changed on disk.");
  assert.equal(by("moon").react, '() => aside("(here)")');
  assert.ok(by("diskegg") && !by("sudo"));
  assert.equal(m.groups.find((g) => g.key === "tale").label, "Monogatari (disk)");
  assert.equal(m.groups.find((g) => g.key === "neko").label, "Neko (here)");
  assert.ok(m.groups.some((g) => g.key === "disk"));
  assert.deepEqual(M.problems(M.parse(M.apply(model, t, acorn), acorn), m, acorn), []);
  // both sides changed the same field: this side wins, and it is listed
  find(mine, "moon").hint = "Changed here.";
  const m2 = M.merge(base, mine, theirs);
  assert.deepEqual(m2.conflicts, ["moon (hint)"]);
  assert.equal(m2.entries.find((e) => e.id === "moon").hint, "Changed here.");
});

run("random edits always write a clean file (seeded fuzz, 300 saves)", () => {
  let seed = 7;
  const rnd = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648) % n);
  const pickOne = (list) => list[rnd(list.length)];
  const keys = model.groups.map((g) => g.key).filter((k) => k !== null);
  let saves = 0;
  for (let i = 0; i < 400 && saves < 300; i++) {
    const d = fresh();
    const touched = new Set();
    for (let k = 0; k < 1 + rnd(5); k++) {
      const e = pickOne(d.entries);
      touched.add(e.id);
      const op = rnd(7);
      if (op === 0) d.entries = d.entries.filter((x) => x !== e);
      else if (op === 1) e.words.push(`w${i}x${k}`);
      else if (op === 2 && e.words.length > 1) e.words.splice(rnd(e.words.length), 1);
      else if (op === 3 && e.secret) e.hint = `Hint ${i}.`;
      else if (op === 4 && e.secret) e.group = pickOne(keys);
      else if (op === 5) e.anim = null;
      else if (op === 6) {
        const id = `new${i}x${k}`;
        touched.add(id);
        d.entries.push({ id, secret: true, group: pickOne(keys), hint: "N.", words: [id], extraWords: [], run: M.buildLines(id, { lines: [{ text: id, style: "" }], unlock: true }), anim: rnd(2) ? M.buildSteps(id, { steps: [{ fn: "shake", args: "2" }] }) : null, react: rnd(2) ? '() => aside("n")' : null, skins: rnd(2) ? { fool: '"FOOL> n"' } : {}, locked: [] });
      }
    }
    if (M.problems(model, d, acorn).length || d.entries.length !== new Set(d.entries.map((e) => e.id)).size) continue;
    let out;
    try {
      out = M.apply(model, d, acorn);
    } catch (err) {
      if (/still used/.test(err.message)) continue;
      throw err;
    }
    saves++;
    const after = othersUnchanged(out, [...touched]);
    for (const e of d.entries) {
      const a = after.entries.get(e.id);
      assert.ok(a, `${e.id} is missing after save ${i}`);
      for (const f of ["secret", "group", "hint", "words", "anim", "react"]) assert.deepEqual(a[f], e[f] == null ? (f === "words" ? [] : null) : e[f], `save ${i}: ${e.id}.${f}`);
    }
    assert.ok(!/^[ \t]+$/m.test(out), `save ${i} left a line of only spaces`);
    assert.ok(!/[ \t]+$/m.test(out), `save ${i} left a trailing space`);
  }
  assert.ok(saves >= 200, `only ${saves} random drafts were valid`);
  console.log(`      (${saves} random saves checked)`);
});
