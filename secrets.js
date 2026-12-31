/* ==========================================================================
   secrets.js: what the page keeps to itself.

   Seventeen secrets in five series. Most of them need others: one changes the order of the
   page, another only happens in that order, a third is solved with what the first two taught.
   app.js tells `hear` what happens on the page; the scenes are drawn by secret-scenes.js.

     SERIES   the five series, the colours each one leaves behind (secrets.css, HubGuise)
     SECRETS  every secret: name, hint for the second log, what must be found first, its scene
     DUETS    what two characters say to each other once both have been met

   A scene is a list of steps:
     { cut: "order.0", s: 1, say: ["WHO", "line"], num: [from, to] }   a picture and a line
     { ask: ["WHO", "line"], options: [...], right: 0, wrong: ["WHO", "line"] }
     { yuki: ["line", ...], key: "ENTER" }                             a prompt on a dark page
   Everything found is kept in this browser only (vvkami-hub-secrets).
   ========================================================================== */
(function () {
  "use strict";

  /* false: nothing can be found and all five colours are in CONFIG. What a visitor found before stays saved, unread. */
  const SECRETS_ON = false;

  const Hub = window.Hub;
  if (!Hub) return;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const main = document.querySelector("main.shell");
  const PS = window.PageStage;
  const scenes = window.SecretScenes || {};
  const { projects, state, store } = Hub;
  const now = () => performance.now();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const DIGITS = "〇一二三四五六七八九";
  const kanji = (n) => (n < 10 ? `〇${DIGITS[n]}` : n < 20 ? `十${n % 10 ? DIGITS[n % 10] : ""}` : String(n).replace(/\d/g, (d) => DIGITS[d]));

  /* ==========================================================================
     The series and the secrets
     ========================================================================== */
  const SERIES = {
    fall: { name: "The vow" },
    haruhi: { name: "The Melancholy of Haruhi Suzumiya", guise: "closed", wear: "CLOSED SPACE" },
    mono: { name: "Monogatari", guise: "title", wear: "TITLE CARD" },
    umineko: { name: "Umineko When They Cry", guise: "gold", wear: "GOLDEN LAND" },
    amphoreus: { name: "Honkai: Star Rail, Amphoreus", guise: "elysiae", wear: "ELYSIAE", paper: true },
    akogarete: { name: "Mahou Shoujo ni Akogarete", guise: "verita", wear: "LA VERITA" },
    keys: { name: "All of them" },
  };
  /* What each guise looks like to the canvases (page-stage.js, page-fx.js). The page's own colours are in secrets.css. */
  const GUISES = {
    closed: { gold: "#cfe6f7", star: "#ffffff", hot: "#8cc6f0", dust: ["#cfe6f7", "#ffffff", "#8cc6f0"], sky: ["#a9c3d6", "#4d5d69"], sound: "All the colour drained out of the world—only the light's still breathing." },
    title: { gold: "#ffffff", star: "#ffffff", hot: "#ff4a3d", dust: ["#ffffff", "#ff4a3d"], sky: ["#ff5a4a", "#c01226"], sound: "Black frame. Red frame. Cut to the next card." },
    gold: { gold: "#ffd469", star: "#fff3c0", hot: "#ff6a78", dust: ["#ffd469", "#fff3c0", "#ff6a78"], sky: ["#ffcf5c", "#a3142e"], sound: "Gold butterflies in the rose garden—careful where you step." },
    elysiae: { gold: "#b3741a", star: "#cf3f78", hot: "#cf3f78", dust: ["#e0a63c", "#f08cb2"], sky: ["#ffd98a", "#f08cb2"], sound: "Golden wheat, warm wind, and a dawn that finally came." },
    verita: { gold: "#f0c46c", star: "#c07bff", hot: "#ff3385", dust: ["#c07bff", "#ff3385", "#f0c46c"], sky: ["#9b38ff", "#38084f"], sound: "Violet silk, black stars, and four golden marks. La Verita—try not to look away. ♡" },
  };
  window.HubGuise = () => GUISES[root.getAttribute("data-guise")] || null;

  const NEXT = $("next-open") ? (projects.find((p) => p.nextEpisode) || {}).id : null;
  const KAMI = "bakemonogatari-portable-research";
  const BOX = "open-catbox-project";

  const SECRETS = [
    { id: "fall", of: "fall", kanji: "紫", name: "One, two, three, four", hint: "The first line of the page is a button. It counts." },

    /* ---------- Haruhi ---------- */
    {
      id: "order", of: "haruhi", kanji: "順", name: "Broadcast order",
      hint: "This page has three chapters and a trailer. Someone insists they were aired in another order. Ask the chapter marks.",
      scene: [
        { cut: "order.0", say: ["HARUHI", "Start at chapter one? How painfully ordinary! From today, this page airs in official SOS Brigade Broadcast Order!"] },
        { cut: "order.1", say: ["KYON", "And so chapter three aired first. For the record, I'd like it entered into the minutes that I objected."] },
        { say: ["HARUHI", "Read it in *this* exact order! If anyone up there's actually watching, they'll know it's us."] },
      ],
    },
    {
      id: "august", of: "haruhi", kanji: "夏", name: "The last two weeks of August", needs: ["order"],
      hint: "In that order, let the narrator read all eleven records by itself. Then find out what was never finished, and finish it on the 30th.",
      scene: [
        { cut: "august.0", say: ["KYON", "The pool, the festival, the cicadas screaming in the trees... I had this creeping feeling I'd lived every second of it before."] },
        { cut: "august.1", num: [15498, 15532], say: ["NAGATO", "This is the 15,532nd time."] },
        { cut: "august.2", say: ["KYON", "My summer homework! That's what we never finished! Nobody leaves this booth until it's done!"] },
        { say: ["HARUHI", "Wait—that's it?! Why didn't you say so sooner? A whole summer stuck on *homework*?!"] },
      ],
    },
    {
      id: "closed", of: "haruhi", kanji: "閉", name: "Closed space", needs: ["august"],
      hint: "Put the talking box away. Then do nothing. Really nothing, for as long as it takes.",
      scene: [
        { cut: "closed.0", say: ["ITSUKI", "No sound, no colour, nobody left but us. She must be terribly bored today."] },
        { say: ["ITSUKI", "I can hold the giant off for a while, though I can't open the exit. Fortunately, I'm told someone else holds the key."] },
        { yuki: ["Can you see this?", "The way out is the one you came in by.", "You decide."], key: "ENTER" },
        { cut: "closed.1", say: ["KYON", "I woke up on my bedroom floor with all the colour back. Don't ask how. Seriously, I'm not talking about it."] },
      ],
    },

    /* ---------- Monogatari ---------- */
    {
      id: "snail", of: "mono", kanji: "迷", name: "The lost snail", needs: ["order"],
      hint: "While the page airs out of order, walk between its two links, back and forth, until they stop leading anywhere. Then stop following them.",
      scene: [
        { cut: "snail.0", say: ["HACHIKUJI", "Every single street sign is pointing the right way, you know? That's the whole trouble with being lost."] },
        { cut: "snail.1", say: ["ARARAGI", "She finally set the backpack down at the curb. Somehow it'd looked twice as heavy while she was carrying it."] },
        { say: ["HACHIKUJI", "You only made it here because you stopped following me. Keep quiet about it—it's the only trick I have!"] },
      ],
    },
    {
      id: "stutter", of: "mono", kanji: "噛", name: "On purpose", needs: ["snail"],
      hint: "Since you met her, one record's title is spelled wrong. Correct it. A joke has three beats and does not wait.",
      scene: [
        { cut: "stutter.0", s: 1, say: ["HACHIKUJI", "Shitsurei, kamimashita—I mean, excuse me, I bit my tongue!"] },
        { cut: "stutter.0", s: 2, say: ["ARARAGI", "You totally did that on purpose."] },
        { cut: "stutter.0", s: 3, say: ["HACHIKUJI", "I fwubbed it!"] },
        { say: ["ARARAGI", "Wait—so it really *wasn't* on purpose?!"] },
      ],
    },
    {
      id: "farewell", of: "mono", kanji: "別", name: "The crossing", needs: ["snail", "stutter"],
      hint: "Get lost once more. This time something without a name is coming up behind you, and it only stops for the truth: her name, spelled right.",
      scene: [
        { cut: "farewell.0", s: 0, say: ["OUGI", "A lost child who isn't lost anymore—doesn't that sound like a lie? Oh, I don't know anything. You're the one who knows."] },
        { say: ["ARARAGI", "Then I'll say it straight! She isn't lost—she stayed here because of us!"] },
        { cut: "farewell.0", s: 1, say: ["HACHIKUJI", "Honestly? Getting lost wasn't bad at all. Thank you so much for getting lost with me, Araragi-san."] },
        { say: ["ARARAGI", "The crosswalk light turned green. For once, she made it to the other side first."] },
      ],
    },

    /* ---------- Umineko ---------- */
    {
      id: "gulls", of: "umineko", kanji: "鴎", name: "When the gulls cry",
      hint: "Ten titles cross the page on a ribbon. One of them is a bird. Catch it three times before it notices.",
      scene: [
        { cut: "gulls.0", say: ["MARIA", "Uu-uu! Listen, they're crying! They were quiet all morning and now they're crying!"] },
        { cut: "gulls.1", say: ["BEATRICE", "No boat will come, the typhoon won't break—and waiting inside that catbox is a letter addressed to you."] },
      ],
    },
    {
      id: "twilight", of: "umineko", kanji: "黄", name: "The tenth twilight", needs: ["gulls"],
      hint: "There is a letter in the box with the cat. Ten lines, ten records, one order.",
      scene: [
        { cut: "twilight.0", say: ["BEATRICE", "One, and two, and three... Oh, do keep going. I've waited a thousand years; a few more twilights are nothing."] },
        { cut: "twilight.1", say: ["BEATRICE", "The Golden Land opens, and the gold is yours! Ahahaha! Splendid—I never dreamed anyone would actually read the thing!"] },
        { say: ["BEATRICE", "And yet you still refuse to kneel! Say it was magic, human—admit a witch did it!"] },
      ],
    },
    {
      id: "witch", of: "umineko", kanji: "魔", name: "Blue truth", needs: ["twilight"], others: 2,
      hint: "A second letter. She will say it was magic. Answer her with things you did yourself, in at least two other series.",
      scene: [
        { cut: "witch.0", s: 0, say: ["BEATRICE", "You claimed the gold and still deny me? Very well! Explain this page without magic—slice me in Blue Truth, if you dare!"] },
        { cut: "witch.0", s: 1, say: ["THE VISITOR", "No witch touched this page. I was there, and I did every single one of those myself!"] },
        { cut: "witch.1", say: ["BEATRICE", "...Hmph. Fair enough. Sit down, then—it's still pouring outside, and I've just poured fresh tea."] },
        { say: ["BEATRICE", "Though just between us... didn't it feel a tiny bit like magic?"] },
      ],
    },

    /* ---------- Amphoreus ---------- */
    {
      id: "chase", of: "amphoreus", kanji: "火", name: "The Flame-Chase",
      hint: "The star chart has twelve lines. Rest on one star, then on the next one it touches, and a flame goes with you. Walk a line twice and it goes out.",
      scene: [
        { cut: "chase.0", num: [1, 12], say: ["PHAINON", "Twelve Coreflames, and someone has to bear them home. Come on—I was heading that way anyway."] },
        { cut: "chase.1", say: ["CYRENE", "And just like that, the last page burns away—and opens right back on page one. ♪ Remember how our story began?"], restart: true },
      ],
    },
    {
      id: "cerydra", of: "amphoreus", kanji: "律", name: "Knight of the Law", needs: ["chase"],
      hint: "Records one to nine, three by three. Leave the middle one alone and visit the rest like the piece that jumps.",
      scene: [
        { cut: "cerydra.0", say: ["CERYDRA", "Eight outer squares, eight leaps, the center untouched. Do not mistake obedience for wandering—you marched on my board."] },
        { cut: "cerydra.1", say: ["CERYDRA", "Tyrant, empress, Imperator—subjects may argue the title. I chose the Law."] },
        { say: ["CERYDRA", "One royal indulgence, then: once, a single misstep of yours shall be struck from the record. That is my decree."] },
      ],
    },
    {
      id: "khaslana", of: "amphoreus", kanji: "救", name: "33,550,336", needs: ["chase", "august"],
      hint: "You know what repeating means now. Carry the twelve flames again, without one step back, in 33.55 seconds.",
      scene: [
        { cut: "khaslana.0", say: ["PHAINON", "There was a village once, with wheat swaying up to your shoulders. I still know every floorboard that creaks."] },
        { cut: "khaslana.1", num: [1, 33550336], say: ["KHASLANA", "Again. And again. Every time I fell, I drove the blade into the ash so the next me wouldn't lose the road."] },
        { cut: "khaslana.2", num: [33550336, 402604032], say: ["KHASLANA", "Four hundred million Coreflames—not a single one for myself. Burn, then! Split the sky and bring the dawn!"] },
        { say: ["PHAINON", "...Morning! You're up early. Did I miss anything?"] },
      ],
    },
    {
      id: "cyrene", of: "amphoreus", kanji: "憶", name: "What you remember", needs: ["khaslana"], finds: 8,
      hint: "When the fire is out, a petal comes down now and then. Catch it. She only asks about your own story.",
      scene: [
        { cut: "cyrene.0", say: ["CYRENE", "You caught it! ♪ Come sit with me for a bit—I write everyone else's stories, so today let's tell yours."] },
        { cut: "cyrene.1", say: ["CYRENE", "That's how it went, word for word. Now there are two of us who remember—and that's enough to keep anything alive."] },
        { say: ["CYRENE", "The golden wheat, the warm wind, and the boy who always woke up too early. I wrote every page down for you. ♪"] },
      ],
    },

    /* ---------- Akogarete ---------- */
    {
      id: "tres", of: "akogarete", kanji: "三", name: "Tres Magia",
      hint: "Four stars are counted. Stop at three, and reach for the three that are hanging there.",
      scene: [
        { cut: "tres.0", say: ["MAGENTA, AZURE, SULFUR", "One's petals, two's frost, and three's a fistful of lightning—so keep your hands off our stars!"] },
        { cut: "tres.1", say: ["MAGENTA", "All together—Tres Magia! ...Wait, who was counting just now?"] },
        { say: ["BAISER", "N-nobody! Nobody was counting! ♡ (...They stood shoulder to shoulder right below me—how is my heart supposed to survive that?!)"] },
      ],
    },
    {
      id: "verita", of: "akogarete", kanji: "真", name: "La Verita", needs: ["tres"],
      hint: "Make the stars fall. While the sky is still red, take the count back, last word first.",
      scene: [
        { cut: "verita.0", say: ["BAISER", "You put all four stars back up? ♡ Oh, how thoughtful—now I get to pull them down all over again, and this time I won't hold back!"] },
        { cut: "verita.1", say: ["BAISER", "La Verita—Veil of the Night Spider. Everything I adore about them, spun inside out. Keep your eyes wide open~"] },
        { say: ["BAISER", "One, two, three, four... no. Four, three, two, one... me. ♡"] },
      ],
    },

    /* ---------- and then ---------- */
    {
      id: "keys", of: "keys", kanji: "鍵", name: "Five keys", all: true,
      hint: "Five series leave five colours behind. Wear all of them in one visit.",
      scene: [
        { yuki: ["All five keys are present.", "This program runs once. Nothing here will be lost.", "Ready?"], key: "ENTER" },
        { cut: "keys.0", say: ["NAGATO", "A street sign. A next-episode card. A butterfly. A Coreflame. A star. You gathered every one yourself."] },
        { cut: "keys.1", say: ["HARUHI", "Hold on—SO THIS is what everyone was doing behind my back?! Without the Brigade Chief?! Emergency club meeting, RIGHT NOW!"] },
        { say: ["HACHIKUJI, BEATRICE, CYRENE, BAISER", "“Late as always!” “Ahaha, magic!” “I'm writing this down. ♪” “One, two, three...”"] },
        { say: ["TruEKami // Narrator", "Four. And that's every last secret the page kept to itself. Thanks for looking this closely."] },
      ],
    },
  ];
  const byId = Object.fromEntries(SECRETS.map((s) => [s.id, s]));

  const DUETS = [
    [["order", "gulls"], "HARUHI, BEATRICE", "“Wait—a real witch? An actual, genuine witch?!” “Deny me and see.” “Are you kidding?! Welcome to the SOS Brigade!”"],
    [["august", "chase"], "NAGATO, PHAINON", "“15,532 summers.” “Mine were shorter... though there were a few more.” “...Understood.”"],
    [["stutter", "cerydra"], "HACHIKUJI, CERYDRA", "“Good evening, Miss Cereal!” “It is Cerydra. Imperator.” “Shitsurei, kamimashita—I bit the crown!”"],
    [["closed", "snail"], "HACHIKUJI, ITSUKI", "“Wait, are you lost too?” “Not quite. I simply have no way out.” “Yep, that's what lost means.”"],
    [["twilight", "verita"], "BAISER, BEATRICE", "“One, two, three, four~ ♡” “First, second, third... My, you stop far too soon, child.”"],
    [["tres", "witch"], "MAGENTA, BEATRICE", "“We transform, and then love wins!” “Out of thin air? With ribbons?! See that, Battler—MAGIC!”"],
    [["khaslana", "farewell"], "PHAINON, ARARAGI", "“If I shoulder it all, nobody else has to.” “Yeah, I tried that line once. Everyone got furious with me.”"],
    [["cyrene", "farewell"], "CYRENE, HACHIKUJI", "“I'll never forget your name. ♪” “Then please make sure you spell it right!”"],
    [["cerydra", "twilight"], "CERYDRA, BEATRICE", "“Your move, witch.” “I have a thousand years of moves!” “Then you have a thousand years of sitting in check.”"],
    [["august", "stutter"], "KYON, ARARAGI", "“Yours also refuses to explain anything and drags you around by the collar?” “Every single day, pal.”"],
    [["order", "chase"], "KYON, PHAINON", "“So your story loops back to the start at the end.” “And yours starts straight in the middle.” “Don't remind me.”"],
    [["closed", "khaslana"], "ITSUKI, KHASLANA", "“You shattered the entire sky?” “It was standing in the way of the morning.”"],
    [["tres", "cyrene"], "SULFUR, CYRENE", "“Those petals actually do somethin', or are they just for show?” “They remember you. ♪” “...Creepy. Cute. Still creepy.”"],
    [["verita", "order"], "BAISER, HARUHI", "“A true form is meant to be unveiled only before the right person~” “Really? I announced mine to the whole class on day one!”"],
  ];

  /* ==========================================================================
     What has been found
     ========================================================================== */
  const KEY = "vvkami-hub-secrets";
  const fresh = () => ({ found: [], at: {}, duets: [], cycles: 0, letter: false, unseen: false });
  const S = fresh();
  try {
    const kept = SECRETS_ON && JSON.parse(store.get(KEY) || "null");
    if (kept && Array.isArray(kept.found)) Object.assign(S, kept, { found: kept.found.filter((id) => byId[id]) });
  } catch (e) { /* unreadable: start over */ }
  const keep = () => store.set(KEY, JSON.stringify(S));
  const has = (...ids) => ids.every((id) => S.found.includes(id));
  const seriesOf = (id) => SECRETS.filter((s) => s.of === id);
  const whole = (id) => seriesOf(id).every((s) => has(s.id));
  const guised = () => Object.keys(SERIES).filter((id) => SERIES[id].guise && (!SECRETS_ON || whole(id)));
  const foreign = (id) => new Set(S.found.map((x) => byId[x].of).filter((o) => o !== id && SERIES[o].guise)).size;
  function open(id) {
    const s = byId[id];
    if (!SECRETS_ON || has(id)) return false;
    return has(...(s.needs || [])) && (!s.others || foreign(s.of) >= s.others) && (!s.finds || S.found.length >= s.finds) && (!s.all || guised().length === 5);
  }

  /* A guise only stays on while its series is complete (somebody may have made the page forget). */
  const worn = root.getAttribute("data-guise");
  if (worn && !guised().some((id) => SERIES[id].guise === worn)) {
    root.removeAttribute("data-guise");
    store.set("vvkami-guise", "");
  }

  /* ==========================================================================
     Speaking through the page's own box
     ========================================================================== */
  let floor = 0; // until when a passing hover preview may not talk over it
  function say(who, line, voice = "") {
    if (Hub.hudHidden()) Hub.setHudHidden(false, false); // for this visit only: what you chose stays saved
    floor = now() + 1600 + line.length * 38;
    Hub.speak(who, line, { mine: true, voice });
  }
  /* Something small over the page: butterflies, sparks. Nothing when things may not move. */
  function puff(at, o) {
    if (!PS || !Hub.motionOn() || !at) return;
    const r = at.getBoundingClientRect ? at.getBoundingClientRect() : at;
    PS.front.resize();
    PS.front.emit({ at: () => [rnd(r.left, r.right), PS.Y(rnd(r.top, r.bottom))], add: root.getAttribute("data-skin") === "paper" ? 0 : 1, ...o });
  }

  /* ==========================================================================
     A scene over the page
     ========================================================================== */
  let filming = null;
  const film = el("div", "secret");
  film.id = "secret";
  film.hidden = true;
  film.tabIndex = -1;
  film.setAttribute("role", "dialog");
  film.setAttribute("aria-modal", "true");
  film.setAttribute("aria-label", "A hidden scene");
  film.innerHTML = `
    <div class="secret-still" aria-hidden="true"></div>
    <p class="secret-num" aria-hidden="true"></p>
    <div class="secret-card" hidden><b lang="ja" aria-hidden="true"></b><div><span></span><strong></strong><small></small></div></div>
    <div class="secret-box"><span class="secret-who"></span><p class="secret-line" aria-hidden="true"></p><p class="sr-only" aria-live="polite"></p><div class="secret-options"></div><span class="secret-caret" aria-hidden="true">▼</span></div>
    <button class="secret-skip" type="button">SKIP</button>`;
  document.body.append(film);
  const part = (c) => film.querySelector(c);
  const box = part(".secret-box");
  const who = part(".secret-who");
  const lineEl = part(".secret-line");
  const live = film.querySelector("[aria-live]");
  const options = part(".secret-options");
  const numEl = part(".secret-num");
  const card = part(".secret-card");
  const parallel = PS && PS.front.gl ? PS.front.gl.getExtension("KHR_parallel_shader_compile") : null;

  const wait = (ms) => new Promise((ok) => { filming.wake = ok; filming.timer = setTimeout(ok, ms); });
  const nudge = () => { if (filming && filming.wake) { clearTimeout(filming.timer); const w = filming.wake; filming.wake = null; w(); } };
  const still = () => !Hub.motionOn();

  /* The pictures are compiled beforehand, off to the side where the browser can: `near` when somebody comes close. */
  const warm = (list) => PS && PS.front.warm(list.filter(Boolean));
  const near = (id) => warm(scenes[id] || []);
  const compiled = (cut) => {
    const prog = PS && PS.front.programs.get(`w:${cut}`);
    if (window.Paint && Paint.here(Paint.of(cut)) === null) return false;
    if (!(!prog || prog.ok !== null || !parallel || PS.front.gl.getProgramParameter(prog.p, parallel.COMPLETION_STATUS_KHR))) return false;
    const next = prog && Paint.of(cut).find((n) => !PS.front.layers.has(n)); // the paintings go to the graphics card one at a time, so that nothing stutters
    return !(next && PS.front.layer(next));
  };
  async function drawn(cut, me, ms) {
    const from = now();
    while (filming === me && !me.skip && !compiled(cut) && now() - from < ms) await new Promise((ok) => setTimeout(ok, 40));
    return compiled(cut);
  }
  /* Without the graphics card the same paintings are laid over each other as pictures, without the moving parts. */
  const stillEl = part(".secret-still");
  function place() {
    const wide = innerWidth / innerHeight / 2;
    const unit = innerHeight / (wide < 0.42 ? 0.42 / wide : wide > 1.25 ? Math.max(1.25 / wide, 0.8) : 1); // as `view` in secret-scenes.js
    [...stillEl.children].forEach((img) => {
      const [x0, x1, y0, y1] = window.ART[img.dataset.name];
      img.style.cssText = `left:${innerWidth / 2 + x0 * unit}px;top:${innerHeight / 2 - y1 * unit}px;width:${(x1 - x0) * unit}px;height:${(y1 - y0) * unit}px`;
    });
  }
  function stand(cut, s) {
    const names = cut && window.Paint ? (window.WORLD_STILL[cut] || ((face) => Paint.of(cut, face)))(s) : [];
    stillEl.replaceChildren(...names.map((name) => {
      const img = el("img");
      img.alt = "";
      img.dataset.name = name;
      img.src = Paint.src(name);
      return img;
    }));
    place();
  }
  window.addEventListener("resize", () => stillEl.firstChild && place());

  function show(cut, s = 0, len = 6) {
    if (!cut) { stand(); if (PS) { PS.front.worlds = []; PS.front.start(); } return; }
    if (!PS || Paint.of(cut, s).some((n) => !PS.front.layer(n))) {
      if (PS) PS.front.worlds = [];
      film.classList.add("plain");
      return stand(cut, s);
    }
    stand();
    const w = PS.front.world(cut, { ms: Infinity, fadeIn: 1, s: [s, 0, 0, 0], k: (x, t) => clamp(t / len, 0, 1) });
    if (!w) { film.classList.add("plain"); return stand(cut, s); } // the graphics card is away
    w.print = 0.97; // flat colour: it hardly glows
    if (still()) { w.t = len * 0.62; w.hold = true; }
    PS.front.worlds = [w];
  }
  /* Letters come one by one. A press shows them all, the next one goes on. */
  async function speakLine(name, text) {
    who.textContent = name;
    who.hidden = !name;
    const lower = (name || "").toLowerCase();
    const whoKey = ["baiser", "beatrice", "khaslana", "phainon", "cerydra", "cyrene", "haruhi", "kyon", "nagato", "itsuki", "hachikuji", "araragi", "ougi", "maria", "magenta", "azure", "sulfur", "visitor"].find((k) => lower.includes(k)) || "";
    if (whoKey) box.dataset.who = whoKey;
    else delete box.dataset.who;
    live.textContent = `${name ? `${name}: ` : ""}${Hub.plain(text)}`;
    box.classList.remove("done");
    const per = still() ? 0 : { normal: 24, fast: 9 }[state.speed] || 0;
    if (per) {
      const from = now();
      const length = Hub.plain(text).length;
      filming.typing = true;
      while (filming && filming.typing) {
        const n = Math.floor((now() - from) / per);
        Hub.write(lineEl, text, n);
        if (n >= length) break;
        await new Promise((ok) => setTimeout(ok, 24));
      }
      if (!filming) return;
      filming.typing = false;
    }
    Hub.write(lineEl, text);
    box.classList.add("done");
  }
  function count([from, to], ms) {
    const el_ = numEl;
    numEl.hidden = false;
    const start = now();
    const own = filming;
    const put = (v) => (el_.textContent = Math.round(v).toLocaleString("en-US"));
    if (still()) return put(to);
    (function step() {
      if (filming !== own || numEl.hidden) return;
      const k = clamp((now() - start) / ms, 0, 1);
      put(from + (to - from) * (to > 1e5 ? k ** 4 : k));
      if (k < 1) requestAnimationFrame(step);
    })();
  }
  function choose(list) {
    return new Promise((ok) => {
      filming.answer = ok;
      options.replaceChildren(...list.map((t, i) => {
        const b = el("button", "secret-option", t);
        b.type = "button";
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          options.replaceChildren();
          filming.answer = null;
          film.focus({ preventScroll: true });
          ok(i);
        });
        return b;
      }));
      options.firstChild.focus({ preventScroll: true });
    });
  }

  /* Plays the steps. Resolves to true when it was seen to its end or skipped, false when it was lost or left. */
  async function play(steps, { of = "", after = null, again = false } = {}) {
    if (filming) return false;
    const me = (filming = { skip: false });
    const behind = [document.querySelector(".hud-top"), main, document.querySelector(".hud-footer"), $("vn-hud"), $("vn-reopen")];
    const focus = document.activeElement;
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    behind.forEach((b) => b && (b.inert = true));
    film.hidden = false;
    film.className = `secret${PS ? "" : " plain"}`;
    film.dataset.of = of;
    delete film.dataset.cut;
    numEl.hidden = card.hidden = true;
    box.hidden = true;
    lineEl.textContent = "";
    options.replaceChildren();
    part(".secret-skip").textContent = "SKIP";
    film.focus({ preventScroll: true });
    if (PS) PS.open();
    warm([...new Set(steps.map((s) => s.cut))]);
    // whatever still has to be answered cannot be skipped into being true
    const gate = again ? -1 : steps.reduce((n, s, i) => (s.ask || s.yuki ? i : n), -1);
    let at = 0;
    let won = true;
    for (const [i, s] of steps.entries()) {
      if (me.skip) break;
      at = i;
      if (s.cut) {
        me.cut = i;
        film.classList.add("waits");
        if (PS) PS.front.tidy(false, Paint.of(s.cut));
        const ready = await drawn(s.cut, me, 2600);
        film.classList.remove("waits");
        if (me.skip) break;
        const lines = [s, ...steps.slice(i + 1, steps.findIndex((x, j) => j > i && (x.cut || x.yuki)) >>> 0)];
        const len = lines.reduce((n, x) => n + (x.say ? x.say[1].length * 0.062 + 1.6 : 4), 0.6);
        film.classList.toggle("plain", !PS || !ready);
        if (ready) show(s.cut, s.s, clamp(len, 5, 11));
        else drawn(s.cut, me, 30000).then((ok) => { // the words go ahead, the picture follows
          if (!ok || filming !== me || me.cut !== i) return;
          film.classList.remove("plain");
          show(s.cut, s.s, clamp(len, 5, 11));
        });
        film.dataset.cut = s.cut.split(".")[0];
        if (Hub.motionOn()) Hub.stage.replay(film, "cut-in", 220);
        numEl.hidden = true;
        if (s.num) count(s.num, 3400);
        if (Hub.motionOn()) await wait(s.quick || 520);
        if (me.skip) break;
      }
      if (s.yuki) {
        show(null);
        numEl.hidden = true;
        film.classList.add("yuki");
        box.hidden = false;
        for (const t of s.yuki) {
          await speakLine("", `YUKI.N> ${t}`);
          if (me.skip) break;
          if (t !== s.yuki[s.yuki.length - 1]) await wait(900);
        }
        if (me.skip) break;
        await choose([s.key]);
        if (me.skip) break;
        film.classList.remove("yuki");
        continue;
      }
      if (s.say) {
        box.hidden = false;
        await speakLine(s.say[0], s.say[1]);
        if (me.skip) break;
        await wait(still() ? 9e6 : 1500 + s.say[1].length * 30);
      }
      if (s.ask) {
        box.hidden = false;
        await speakLine(...s.ask);
        if (me.skip) break;
        let list = s.options.map((t, n) => [t, n]).sort(() => Math.random() - 0.5);
        let got = -1;
        while (got !== s.right) {
          film.classList.add("asks");
          got = list[await choose(list.map((o) => o[0]))][1];
          film.classList.remove("asks");
          if (me.skip || got === s.right) break;
          if (!s.mercy || !s.mercy()) break;
          await speakLine("CERYDRA", "That answer was never spoken. I have struck it from the record. Look again.");
          list = list.filter((o) => o[1] !== got);
        }
        if (me.skip) break;
        if (got !== s.right) {
          film.classList.add("red");
          await speakLine(...s.wrong);
          if (!me.skip) await wait(still() ? 9e6 : 1700 + s.wrong[1].length * 34);
          won = false;
          break;
        }
      }
    }
    if (me.skip && at <= gate) won = false;
    film.classList.remove("yuki", "asks", "red");
    if (won && after) await after(me);
    // back to the page
    if (PS) PS.close();
    film.classList.add("leaves");
    behind.forEach((b) => b && (b.inert = false));
    setTimeout(() => {
      if (!filming) film.hidden = true;
      film.classList.remove("leaves");
    }, Hub.motionOn() ? 340 : 0);
    filming = null;
    if (PS) setTimeout(tidy, 2500);
    quiet = now();
    if (focus && focus.isConnected && focus !== document.body) focus.focus({ preventScroll: true });
    return won;
  }
  /* Lets go of the pictures of all scenes, also of those that were skipped before they were drawn. */
  function tidy() {
    if (filming) return;
    PS.front.tidy();
    const kept = [...PS.front.keeps, ...PS.back.layers.keys()];
    Paint.drop(Object.values(scenes).flat().flatMap((cut) => Paint.of(cut)).filter((n) => !kept.includes(n)));
  }
  function press() {
    if (!filming) return;
    if (filming.typing) filming.typing = false;
    else nudge();
  }
  function skip() {
    if (!filming) return;
    filming.skip = true;
    filming.typing = false;
    if (filming.answer) { const a = filming.answer; filming.answer = null; options.replaceChildren(); a(0); }
    nudge();
  }
  film.addEventListener("click", (e) => (e.target.closest(".secret-skip") ? skip() : press()));
  film.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); return skip(); }
    if (e.key === "Tab") { // stays inside
      const stops = [...film.querySelectorAll("button:not([hidden])")];
      const at = stops.indexOf(document.activeElement);
      e.preventDefault();
      if (stops.length) stops[(at + (e.shiftKey ? stops.length - 1 : 1) + stops.length) % stops.length].focus();
      return;
    }
    if (/^Arrow(Up|Down)$/.test(e.key) && options.children.length) {
      const list = [...options.children];
      e.preventDefault();
      return list[(list.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length].focus();
    }
    if ((e.key === "Enter" || e.key === " ") && e.target.tagName !== "BUTTON") { e.preventDefault(); if (!e.repeat) press(); }
  });
  ["wheel", "touchmove"].forEach((t) => film.addEventListener(t, (e) => { if (!e.target.closest(".secret-box")) e.preventDefault(); }, { passive: false }));
  // whoever moves the pointer leans a little into the picture
  if (window.matchMedia("(pointer: fine)").matches && PS) film.addEventListener("pointermove", (e) => {
    PS.front.pointer[0] += ((e.clientX / innerWidth) * 2 - 1 - PS.front.pointer[0]) * 0.12;
    PS.front.pointer[1] += (1 - (e.clientY / innerHeight) * 2 - PS.front.pointer[1]) * 0.12;
  }, { passive: true });

  /* The card at the end: what it was, and how many that makes. */
  async function title(of, big, over, name, under, me) {
    [["b", big], ["span", over], ["strong", name], ["small", under]].forEach(([tag, t]) => (card.querySelector(tag).textContent = t));
    live.textContent = `${over}. ${name}. ${under}`;
    box.hidden = numEl.hidden = true;
    film.dataset.of = of;
    card.hidden = false;
    Hub.stage.replay(card, "comes", 900);
    me.skip = false;
    part(".secret-skip").textContent = "CLOSE";
    await wait(still() ? 9e6 : 3000);
  }

  /* ---------- found ---------- */
  function write(id) {
    if (has(id)) return false;
    S.found.push(id);
    S.at[id] = Date.now();
    S.unseen = true;
    keep();
    mark();
    return true;
  }
  async function found(id, steps = byId[id].scene, again = false) {
    const s = byId[id];
    leave();
    const before = guised().length;
    const seen = await play(steps, {
      of: s.of,
      again,
      after: async (me) => {
        const first = write(id);
        const own = SERIES[s.of];
        await title(s.of, s.kanji, own.name, s.name, `${S.found.length} of ${SECRETS.length}`, me);
        if (first && guised().length > before) await title(s.of, "装", `${own.name}, complete`, own.wear, "Its colours are yours now. Open CONFIG, last row.", me);
      },
    });
    if (seen && id === "closed") Hub.setHudHidden(false, false);
    if (seen && !again) {
      if (steps.some((x) => x.restart) && PS && Hub.motionOn()) PS.restart();
      setTimeout(duet, steps.some((x) => x.restart) ? 9000 : 900);
    }
    return seen;
  }
  function duet() {
    if (filming || mode) return;
    const i = DUETS.findIndex(([ids], n) => has(...ids) && !S.duets.includes(n));
    if (i < 0) return;
    S.duets.push(i);
    keep();
    say(DUETS[i][1], DUETS[i][2]);
  }

  /* ==========================================================================
     Something is going on: one thing at a time
     ========================================================================== */
  let mode = null;
  function enter(m) {
    leave();
    mode = m;
    root.dataset.secret = m.id;
    if (m.start) m.start();
  }
  function leave() {
    if (!mode) return;
    const m = mode;
    mode = null;
    delete root.dataset.secret;
    if (m.stop) m.stop();
  }

  /* ---------- the order the page was aired in ---------- */
  const reel = document.querySelector(".title-reel");
  const PARTS = { hero: document.querySelector(".title-hero"), archive: $("archive"), traces: $("traces"), next: $("next-episode") };
  const CHIPS = { hero: ".episode-tag", archive: "#archive .ep-chip", traces: "#traces .ep-chip", next: ".next-kanji" };
  const AIRED = ["traces", "next", "hero", "archive"];
  const PREVIEW = {
    hero: "“Next time on this page: Episode One!” “Which naturally airs right before the finale.”",
    archive: "“Next time on this page: Episode Two!” “Somehow making it the season finale. Sure.”",
    traces: "“Next time on this page: Episode Three!” “So obviously we're opening with it!”",
    next: "“Next time on this page: the preview for this page!” “A trailer for something we already aired. It goes second.”",
  };
  const inAir = () => root.dataset.order === "air";
  let presses = [];
  function number(parts) {
    let n = 0;
    parts.forEach((p) => { n += 1; if (p !== "next") document.querySelector(CHIPS[p]).textContent = `第${kanji(n)}話`; });
  }
  function reorder(air) {
    if (air) {
      root.dataset.order = "air";
      main.append(PARTS.traces, PARTS.next, PARTS.hero, reel, PARTS.archive);
      number(AIRED);
    } else {
      delete root.dataset.order;
      main.append(PARTS.hero, reel, PARTS.archive, PARTS.traces, PARTS.next);
      number(["hero", "archive", "traces"]);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
    window.dispatchEvent(new Event("resize")); // the chart measures its lines again
  }
  Object.entries(CHIPS).forEach(([id, sel]) => {
    if (!SECRETS_ON) return;
    const c = document.querySelector(sel);
    c.classList.add("aired");
    c.addEventListener("click", () => {
      if (filming || mode) return;
      const t = now();
      presses = presses.filter((p) => t - p[1] < 45000);
      presses.push([id, t]);
      if (!has("order")) near("order");
      const last = presses.slice(-4).map((p) => p[0]);
      Hub.stage.replay(c, "pressed", 400);
      if (last.join() === AIRED.join() && !inAir()) {
        presses = [];
        if (has("order")) {
          reorder(true);
          return say("KYON", "Chapter three first. Again. I've officially stopped asking.");
        }
        reorder(true);
        return void found("order").then((ok) => ok || reorder(false));
      }
      if (inAir()) {
        // pressed the way the page was written, it goes back to that
        if (last.filter((p) => p !== "next").slice(-3).join() === "hero,archive,traces") {
          presses = [];
          reorder(false);
          return say("HARUHI", "Boo! Fine, read it front-to-back like every boring normal person!");
        }
        return say("PREVIEW // HARUHI, KYON", `“And THAT was Episode ${{ traces: "One", next: "Two", hero: "Three", archive: "Four" }[id]}!” “No, it really wasn't.”`);
      }
      if (last.length === 4 && new Set(last).size === 4) {
        presses = [];
        return say("HARUHI", "No, no, NO! That's all four of them in the completely wrong order! From the top!");
      }
      say("PREVIEW // HARUHI, KYON", PREVIEW[id]);
    });
  });

  /* ---------- the last two weeks of August ---------- */
  const DAYS = [17, 18, 19, 20, 21, 23, 25, 27, 29, 30, 31];
  const DEJA = [
    ["HARUHI", "Only two weeks left! Pool first—everyone jot down whatever's still on your summer list!"],
    ["KYON", "The pool again. Wait, didn't we just... no, never mind."],
    ["HARUHI", "Bon Odori tonight, then the pool again tomorrow! Don't anyone dare fall behind!"],
    ["MIKURU", "The festival, the fireworks, the goldfish scooping... I've got the strangest feeling we've done all of this before..."],
    ["ITSUKI", "Cicada catching today. Oddly, I could tell you the exact count beforehand. No idea why."],
    ["HARUHI", "Stargazing tonight! Batting cages tomorrow! Then part-time shifts in those frog suits!"],
    ["KYON", "I know this café. I know this exact bill. I even know what she's about to say."],
    ["NAGATO", "It is identical. Every detail is identical."],
    ["KYON", "What am I missing? Every time she stands up to leave, there's something I'm supposed to say."],
    ["KYON", "August 30th. Something never got finished—it's sitting right there in the list, saying so itself."],
    ["HARUHI", "All right, summer's a wrap! Everything crossed off! Brigade dismissed!"],
  ];
  const august = {
    id: "august",
    start() {
      this.n = 15498;
      this.i = 0;
      this.turns = 0;
      this.card = el("div", "loop-card");
      this.card.setAttribute("aria-hidden", "true");
      this.card.innerHTML = "<span>AUGUST</span><b></b><small></small>";
      document.body.append(this.card);
      near("august");
      this.step();
    },
    step() {
      if (mode !== this || filming) return;
      const p = projects[this.i];
      this.day = DAYS[this.i];
      Hub.selectProject(p.id, { auto: true, announce: false });
      const [a, b, c] = this.card.children;
      void a;
      b.textContent = this.day;
      c.textContent = `${this.n.toLocaleString("en-US")}th time`;
      Hub.stage.replay(b, "torn", 300);
      const d = DEJA[this.i];
      say(`${d[0]} // AUGUST ${this.day}`, d[1]);
      const pace = clamp(4200 - this.turns * 700, 2100, 4200);
      this.timer = setTimeout(() => {
        this.i += 1;
        if (this.i >= projects.length) {
          this.i = 0;
          this.turns += 1;
          this.n += this.turns < 4 ? 1 : 9;
          if (this.n > 15532) {
            leave();
            return say("NAGATO", "This one ended by itself. It will start again when you let it.");
          }
        }
        this.step();
      }, pace);
    },
    hear(what, p) {
      if (what !== "record") return false;
      if (p.id === NEXT && this.day === 30) { found("august"); return true; }
      if (p.id === NEXT) say(`KYON // AUGUST ${this.day}`, this.day > 30 ? "Too late—it's already the 31st, and she just walked out the café door." : `Homework? On August ${this.day}th? Nobody does it that early. Not in fifteen thousand summers.`);
      else say(`KYON // AUGUST ${this.day}`, "That one's already finished. Not what was nagging at me.");
      return true;
    },
    stop() {
      clearTimeout(this.timer);
      this.card.remove();
    },
  };

  /* ---------- a page nobody touches ---------- */
  let quiet = now(); // the last time anything moved
  ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach((t) => window.addEventListener(t, () => (quiet = now()), { passive: true, capture: true }));
  setInterval(() => {
    if (document.hidden) return (quiet = now());
    if (filming || mode || !open("closed") || !Hub.hudHidden()) return 0;
    if (now() - quiet > 15000) near("closed");
    if (now() - quiet > 45000) found("closed");
    return 0;
  }, 1000);

  /* ---------- lost ---------- */
  let walk = [];
  const pills = [...document.querySelectorAll(".hud-nav [data-spy]")];
  const SIGNS = ["THIS WAY", "THE PARK", "BACK", "STRAIGHT ON", "HOME", "NOT HERE", "ARCHIVE?", "TRACES?"];
  function lostStep(m) {
    m.n += 1;
    pills.forEach((p, i) => (p.textContent = SIGNS[(m.n * 3 + i * 5) % SIGNS.length]));
    document.querySelectorAll(".ep-chip, .episode-tag").forEach((c, i) => (c.textContent = `第${kanji(3 + m.n * 4 + i * 7)}話`));
    const room = document.documentElement.scrollHeight - innerHeight;
    const to = clamp(rnd(0.25, 0.9) * room, 320, room);
    const jump = () => window.scrollTo({ top: to, behavior: "instant" });
    if (Hub.motionOn()) Hub.stage.leap(jump, main);
    else jump();
    m.nav = now();
  }
  function signsBack() { // labels and chapter marks as they were
    pills.forEach((p) => (p.textContent = p.dataset.spy.toUpperCase()));
    number(inAir() ? AIRED : ["hero", "archive", "traces"]);
  }
  const lost = {
    id: "lost",
    start() {
      this.n = 0;
      this.since = this.top = 0;
      near("snail");
      lostStep(this);
      say("HACHIKUJI", "Oh! You're tagging along after me? Sorry to break it to you, nobody who follows me ever arrives.");
      this.timer = setInterval(() => {
        if (now() - this.nav > 90000) { leave(); return say("HACHIKUJI", "Stopped looking, huh? Well, that's one way to make it home."); }
        const up = window.scrollY < 8 && now() - this.nav > 1500;
        if (!up) this.top = 0;
        else if (!this.top) {
          this.top = now();
          say("HACHIKUJI", "...Wait, you climbed back up on your own? Hold still a second. Don't touch anything.");
        } else if (now() - Math.max(this.top, quiet) > 5000) found("snail");
        return 0;
      }, 250);
    },
    hear(what) {
      if (what !== "nav") return false;
      lostStep(this);
      if (this.n === 3) say("HACHIKUJI", "All the street signs are right, you know! Walking where they point is the part that goes wrong.");
      else if (this.n === 5) say("HACHIKUJI", "A snail carries its own house. No links needed—it just climbs straight up, nice and slow.");
      else if (this.n > 1) say("HACHIKUJI", ["Left. Wait, no, the *other* left.", "Didn't we pass this chapter? Pretty sure it had a smaller number.", "You're awfully persistent, Arararagi-san... wait, you're not him? My bad."][this.n % 3]);
      return true;
    },
    stop() {
      clearInterval(this.timer);
      signsBack();
    },
  };

  /* ---------- lost again, with something behind ---------- */
  const BITTEN = ["kamimamita-engine", "kaimamita-engine", "kamimashita-engine", "kamikamita-engine", "kamimasita-engine"];
  const RIGHT = 2;
  const dark = {
    id: "dark",
    start() {
      this.n = 0;
      this.deep = 0;
      this.at = 0;
      this.last = now();
      this.shade = el("div", "the-dark");
      this.shade.setAttribute("aria-hidden", "true");
      document.body.append(this.shade);
      near("farewell");
      say("OUGI", "Lost again? My, how cheerful. Whatever you do, don't look down—and definitely don't tell the truth.");
      this.spell();
      this.names = setInterval(() => { this.at = (this.at + 1 + Math.floor(Math.random() * 3)) % BITTEN.length; this.spell(); }, 1050);
      this.timer = setInterval(() => {
        const dt = (now() - this.last) / 1000;
        this.last = now();
        if (document.hidden || filming) return;
        this.deep += dt / (has("august") ? 58 : 46); // whoever has lived one summer 15,532 times is not in such a hurry
        this.shade.style.setProperty("--deep", clamp(this.deep, 0, 1).toFixed(4));
        if (this.deep >= 1) {
          leave();
          say("OUGI", "There—all swallowed up, and nobody had to say a word. Shall we pretend this never happened?");
        }
      }, 60);
    },
    spell() {
      const put = (n) => n && n.textContent !== BITTEN[this.at] && (n.textContent = BITTEN[this.at]);
      put(document.querySelector(`#project-list [data-id="${KAMI}"] .item-title`));
      put(document.querySelector(`#grid-view h3 [data-id="${KAMI}"]`));
    },
    hear(what, p) {
      if (what === "drawn") this.spell();
      if (what === "nav") {
        this.deep += 0.07;
        lostStep(this);
        say("OUGI", "Running? Oh, it isn't behind you—it's right underneath.");
        return true;
      }
      if (what !== "record") return false;
      if (p.id === KAMI && this.at === RIGHT) { found("farewell"); return true; }
      if (p.id === KAMI) {
        this.deep += 0.16;
        say("OUGI", `“${BITTEN[this.at]}”? That isn't her name—just a little joke you two shared. How terribly sad.`);
        return true;
      }
      return false;
    },
    stop() {
      clearInterval(this.timer);
      clearInterval(this.names);
      this.shade.remove();
      signsBack();
      const n = document.querySelector(`#project-list [data-id="${KAMI}"] .item-title`);
      if (n) n.textContent = BITTEN[RIGHT];
      const g = document.querySelector(`#grid-view h3 [data-id="${KAMI}"]`);
      if (g) g.textContent = BITTEN[RIGHT];
    },
  };

  /* ---------- a title that was bitten ---------- */
  let bite = 0;
  let biteAt = 0;
  const heading = () => document.querySelector("#record-card h3");
  function misspell() {
    const h = heading();
    if (!h || state.selectedId !== KAMI || !open("stutter")) return;
    const b = el("button", "bitten", [BITTEN[0], BITTEN[1], BITTEN[3]][bite]);
    b.type = "button";
    h.replaceChildren(b);
    near("stutter");
  }
  $("record-card").addEventListener("click", (e) => {
    const h = e.target.closest(".bitten") && heading();
    if (!h || filming || mode || !open("stutter")) return;
    const late = bite && now() - biteAt > 3200;
    if (late) {
      bite = 0;
      misspell();
      return say("HACHIKUJI", "Too slow, Arararagi-san! You have to interrupt me—that's how the routine goes!");
    }
    bite += 1;
    biteAt = now();
    Hub.stage.replay(h, "bite", 340);
    if (bite === 3) {
      bite = 0;
      h.textContent = BITTEN[RIGHT];
      return found("stutter");
    }
    misspell();
    h.firstChild.focus({ preventScroll: true });
    say("ARARAGI, HACHIKUJI", bite === 1 ? "“Hey, that's spelled wrong.” “Shitsurei, kamimashita—I bit my tongue!”" : "“No, you did that on purpose!” “I fwubbed it!”");
  });

  /* ---------- a bird on the ribbon ---------- */
  const track = $("title-reel");
  let gullHits = 0;
  let gullAt = 0;
  let gullFrom = 0;
  const pace = (v) => track.getAnimations().forEach((a) => (a.playbackRate = v));
  function gullsOff() {
    gullHits = 0;
    reel.classList.remove("hunt");
    pace(1);
    track.querySelectorAll(".caught").forEach((n) => n.classList.remove("caught"));
  }
  setInterval(() => { if (gullHits && now() - gullFrom > 42000) { gullsOff(); if (!filming) say("MARIA", "Uu-uu... They all flew away."); } }, 1000);
  track.addEventListener("click", (e) => {
    const item = e.target.closest(".reel-item");
    if (!item || filming || mode || !open("gulls")) return;
    if (!item.textContent.startsWith("うみねこ")) {
      if (gullHits) { gullsOff(); say("MARIA", "Uu! That's not a seagull!"); }
      return;
    }
    const t = now();
    if (gullHits && t - gullAt < 1500) return; // the same one, still in the hand
    if (!gullHits) gullFrom = t;
    gullHits += 1;
    gullAt = t;
    item.classList.add("caught");
    near("gulls");
    puff(item, { s: "feather", n: 9, vx: [-90, 90], vy: [-150, -30], g: 90, drag: 1.2, size: [10, 22], spin: [-160, 160], life: [1200, 2200], c: ["#ffffff", "#dfe6f2"], add: 0 });
    if (gullHits === 3) { gullsOff(); return found("gulls"); }
    reel.classList.add("hunt");
    if (Hub.motionOn()) pace(2.2 + gullHits);
    say("MARIA", gullHits === 1 ? "Uu! A seagull! You caught one—and it wasn't even crying!" : "Uu-uu! Two! Watch out, they're speeding up!");
  });

  /* ---------- the letter ---------- */
  const EPITAPH = [
    [NEXT || "baiser-rsx-renderer", "On the first twilight, offer the key to the star pulled down last—already drawing frames, yet still painted in plain white without its textures."],
    ["kidoku", "On the second twilight, the one that reads twenty-two tongues yet never speaks a word of what it read."],
    ["baiserkit", "On the third twilight, the vessel of five hundred hands with not a single wire leading out."],
    ["new-persona-3d", "On the fourth twilight, twin labyrinths sealed behind a single door."],
    ["baiser-portable-ge", "On the fifth twilight, the heart torn from another's chest that still refuses to stop beating."],
    ["persona-psp-recomp", "On the sixth twilight, stand beneath Agastya's tree—eight times taller than the world it left behind."],
    ["baiser-portable-renderer", "On the seventh twilight, the crystal guarded round by dark cubes."],
    [KAMI, "On the eighth twilight, the one whose battles are fought yet whose tale remains untold."],
    ["baiser-music-player", "On the ninth twilight, bite the pear—and hear it sing."],
    [BOX, "And on the tenth twilight, return to the catbox and lift the lid. The gold was sleeping beside the cat all along."],
  ];
  const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
  const letter = el("dialog", "letter");
  letter.setAttribute("aria-label", "A letter");
  letter.tabIndex = -1;
  letter.autofocus = true;
  letter.innerHTML = `<div class="letter-in"><p class="letter-to">To whoever opens the box</p><ol></ol><p class="letter-by">Open them in this order and none other. Begin again if you slip. I shall be watching. <b>Beatrice</b></p><button type="button" class="ctrl-pill" data-close>FOLD IT UP</button></div>`;
  letter.querySelector("ol").append(...EPITAPH.map(([, t]) => el("li", "", t)));
  letter.addEventListener("click", (e) => { if (e.target === letter || e.target.closest("[data-close]")) letter.close(); });
  document.body.append(letter);
  let step = 0; // how many twilights have passed
  let spared = false;
  function addLetter() {
    if (state.selectedId !== BOX || !has("gulls")) return;
    const second = open("witch");
    if (has("witch")) return;
    const b = el("button", `letter-btn${second ? " second" : ""}`);
    b.type = "button";
    b.innerHTML = `<i aria-hidden="true"></i><span>${second ? "A second letter, still warm" : "A letter, sealed in red wax"}</span>`;
    b.addEventListener("click", () => {
      if (second) return duel();
      letter.showModal();
      letter.scrollTop = 0; // it starts at its first line, not at its button
      if (!S.letter) { S.letter = true; keep(); }
      return 0;
    });
    $("record-card").querySelector(".record-footer").before(b);
    if (second) near("witch");
  }
  function twilight(p) {
    if (!S.letter || !open("twilight")) return false;
    if (p.id === EPITAPH[step][0]) {
      step += 1;
      if (step === 7) near("twilight");
      puff($("record-card").querySelector("h3"), { s: "wing", n: 3 + step, flap: 13, vx: [-70, 70], vy: [-120, -40], turb: 160, size: [16, 30], life: [1900, 3200], c: ["#ffd469", "#fff3c0"] });
      if (step === 10) { step = 0; spared = false; found("twilight"); return true; }
      say("BEATRICE", `The ${ORDINAL[step - 1]} twilight.${step === 1 ? " Oh, so you *can* read." : step === 5 ? " Halfway home—the easy half." : step === 9 ? " One last step. Tell me, where did it all begin?" : ""}`, "gold");
      return true;
    }
    if (!step || p.id === EPITAPH[step - 1][0]) return false;
    if (p.id === BOX) { say("BEATRICE", "Checking the epitaph again? Take your time—I'll keep your place.", "gold"); return true; }
    if (has("cerydra") && !spared) {
      spared = true;
      say("CERYDRA", `That move never happened. You remain at the ${ORDINAL[step - 1]} twilight.`);
      return true;
    }
    step = 0;
    spared = false;
    say("BEATRICE", "Ahahaha! Wrong! Utterly, hopelessly wrong! Back to the first twilight with you!", "red");
    return true;
  }

  /* ---------- red and blue ---------- */
  const MAGIC = {
    order: ["The third chapter leaped to the front of the page without a single hand touching it—MAGIC!", "The chapter marks were pressed in the exact order they aired.", ["The page was printed that way.", "The wind turned the pages."]],
    august: ["Eleven records looped endlessly on their own while not a soul was reading—MAGIC!", "The narrator was left on its own, and something from August 30th was still undone.", ["It was one very long summer.", "The narrator had forgotten them."]],
    closed: ["Every drop of colour bled out of the page while nobody even breathed near it—MAGIC!", "Nobody touched the screen, and the talking box was hidden away.", ["Someone had switched the theme.", "The screen had gone to sleep."]],
    snail: ["Two honest links suddenly led nowhere at all—MAGIC!", "Someone kept chasing a snail; the links were never broken.", ["The links had been swapped overnight.", "The page had grown a new chapter."]],
    stutter: ["A title warped three times right under the reader's eyes—MAGIC!", "A girl bit her tongue—and yes, it was on purpose.", ["The spelling had been wrong all year.", "Three people corrected it at once."]],
    farewell: ["Pitch-black darkness swallowed the screen and stopped dead at the last line—MAGIC!", "Someone opened the record under its true, unbitten name.", ["Morning came early that day.", "It had only ever been a shadow."]],
    chase: ["Twelve star lines burst into flame without a single spark or match—MAGIC!", "A single Coreflame was carried from star to star.", ["The chart had been drawn in gold ink.", "Lightning struck it twelve times."]],
    cerydra: ["Eight outer records opened in perfect symmetry around a sealed center—MAGIC!", "A knight leaped across the board.", ["The fifth record was locked.", "It was the alphabet."]],
    khaslana: ["The same fire blazed across the sky twice—the second time in half a minute—MAGIC!", "The visitor burned straight through without a single step back.", ["There had been two visitors.", "The clock had stopped."]],
    cyrene: ["A falling pink petal whispered the visitor's entire story—MAGIC!", "The visitor told the story themselves, one memory at a time.", ["It had been reading the log.", "All petals say the same thing."]],
    tres: ["Three stars shifted colour in a sky no human hand can reach—MAGIC!", "The count stopped at three, and the visitor reached up to touch them.", ["They were painted before nightfall.", "The fourth star was only hiding."]],
    verita: ["Four fallen stars rose back into the heavens—MAGIC!", "They were counted backwards, four to one.", ["They were four different stars.", "They had only been resting."]],
  };
  function duel() {
    const mine = S.found.filter((id) => MAGIC[id]);
    // three things from as many series as possible
    const picks = [];
    const pool = mine.sort(() => Math.random() - 0.5);
    [...new Set(pool.map((id) => byId[id].of))].forEach((o) => picks.length < 3 && picks.push(pool.find((id) => byId[id].of === o)));
    pool.forEach((id) => picks.length < 3 && !picks.includes(id) && picks.push(id));
    let mercy = has("cerydra") ? 1 : 0;
    const [opens, ...ends] = byId.witch.scene;
    const asks = picks.map((id) => ({
      ask: ["BEATRICE", MAGIC[id][0]], options: [MAGIC[id][1], ...MAGIC[id][2]], right: 0,
      wrong: ["BEATRICE", "Nonsense! I slice that excuse down in Red Truth! Come back when you've an actual argument!"],
      mercy: () => mercy-- > 0,
    }));
    found("witch", [opens, ...asks, ...ends]);
  }

  /* ---------- the Flame-Chase ---------- */
  const svg = $("trace-lines");
  const board = $("trace-board");
  const LINES = Hub.edges.map((e) => [e.from, e.to]);
  let lit = new Set();
  let at = null; // the star the flame stands on
  let dwell = 0;
  let chaseFrom = 0;
  let pardon = false;
  const clock = el("div", "flame-count");
  clock.setAttribute("aria-hidden", "true");
  clock.hidden = true;
  document.body.append(clock); // it stays in view while the chart is scrolled
  const strict = () => has("chase") && !has("khaslana");
  const limit = () => (strict() ? 33550.336 : has("august") ? 80000 : 60000);
  const chasing = () => (open("chase") || strict()) && !mode && !filming;
  const lineOf = (a, b) => LINES.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
  function paintFlames() {
    svg.querySelectorAll("path").forEach((p) => p.classList.toggle("flame", lit.has(lineOf(p.dataset.from, p.dataset.to))));
    board.classList.toggle("chasing", lit.size > 0);
    clock.hidden = lit.size < 3;
  }
  function chaseOff(line) {
    const had = lit.size;
    lit = new Set();
    chaseFrom = 0;
    pardon = false;
    paintFlames();
    if (had >= 3) {
      S.cycles += 1;
      keep();
      if (line) say(...line);
    }
  }
  setInterval(() => {
    if (!chaseFrom) return;
    const left = limit() - (now() - chaseFrom);
    if (left <= 0 || !chasing()) return chaseOff(filming || mode ? null : ["PHAINON", `The flames went out. Cycle ${(S.cycles + 1).toLocaleString("en-US")}. Take a breath—we start from the first one.`]);
    clock.textContent = `${lit.size} / 12 · ${(left / 1000).toFixed(strict() ? 2 : 0)}`;
    return 0;
  }, 60);
  function rest(id) {
    const from = at;
    at = id;
    if (!from || from === id || !chasing()) return;
    const n = lineOf(from, id);
    if (n < 0) return;
    if (lit.has(n)) {
      if (strict() && has("cerydra") && !pardon) {
        pardon = true;
        return say("CERYDRA", "You never stepped back—I will attest to it. Keep marching.");
      }
      if (strict()) return chaseOff(["KHASLANA", "Not one step back! That was the oath. Begin again."]);
      lit.delete(n);
      paintFlames();
      if (lit.size < 2) return 0;
      return say("PHAINON", `That line was already lit—${lit.size} of 12 left burning. Careful not to double back.`);
    }
    if (!lit.size) { chaseFrom = now(); near(strict() ? "khaslana" : "chase"); }
    lit.add(n);
    paintFlames();
    const node = board.querySelector(`[data-node="${CSS.escape(id)}"]`);
    puff(node, { s: "dot", n: 26, vx: [-30, 30], vy: [-130, -30], size: [4, 13], end: 0, life: [500, 1300], c: ["#ffc23f", "#fff3c8", "#f0672a"] });
    if (lit.size === 12) {
      const id_ = strict() ? "khaslana" : "chase";
      if (id_ === "khaslana" && !open("khaslana")) return chaseOff(["PHAINON", "Twelve again... yet something's still missing. You haven't endured that endless summer yet."]);
      lit = new Set();
      chaseFrom = 0;
      paintFlames();
      S.cycles += 1;
      keep();
      return void found(id_);
    }
    if (lit.size === 3) say("PHAINON", strict() ? "Same twelve flames. Same road. Don't look back this time." : "There—it's following you! Three of twelve. Keep going, I've got your back.");
    else if (lit.size % 4 === 0) say("PHAINON", `${lit.size} of 12.${lit.size === 8 ? " Even the lone stars with a single path belong in the Flame-Chase." : ""}`);
  }

  /* ---------- the piece that jumps ---------- */
  let moves = [];
  function knight(p) {
    if (!open("cerydra") || p.index > 9 || p.index === 5) { moves = []; return false; }
    const place = (n) => [(n - 1) % 3, Math.floor((n - 1) / 3)];
    const last = moves[moves.length - 1];
    if (last === p.index) return false;
    const [x, y] = place(p.index);
    const [u, v] = last ? place(last) : [9, 9];
    const leap = Math.abs((x - u) * (y - v)) === 2;
    moves = last && leap && !moves.includes(p.index) ? [...moves, p.index] : [p.index];
    if (moves.length === 8) { moves = []; found("cerydra"); return true; }
    if (moves.length < 3 || step > 1) return false;
    near("cerydra");
    say("CERYDRA", moves.length === 3 ? "Two squares over, one across—twice. Good. You have the Imperator's attention." : `${moves.length} squares claimed. ${moves.length === 7 ? "One square remains—do not insult me by missing it." : "Proceed."}`);
    return true;
  }

  /* ---------- petals ---------- */
  let petalDue = now() + 14000;
  setInterval(() => {
    if (now() < petalDue || document.hidden || filming || mode || !open("cyrene")) return;
    petalDue = now() + rnd(24000, 34000);
    const b = el("button", "fallen-petal");
    b.type = "button";
    b.setAttribute("aria-label", "A petal");
    b.style.setProperty("--x", `${rnd(12, 84).toFixed(1)}vw`);
    if (Hub.motionOn()) b.addEventListener("animationend", (e) => e.target === b && b.remove());
    setTimeout(() => b.remove(), 14000); // also when motion is switched off while it falls
    b.addEventListener("click", () => { b.remove(); remember(); });
    document.body.append(b);
    near("cyrene");
  }, 1000);
  function remember() {
    const names = S.found.map((id) => byId[id].name);
    const others = (not) => names.filter((n) => !not.includes(n)).sort(() => Math.random() - 0.5).slice(0, 2);
    const mid = 1 + Math.floor(Math.random() * (names.length - 3));
    const wrong = ["CYRENE", "Mm, not quite! ♪ Don't worry—another petal will drift by soon, and we can try again."];
    const [opens, ...ends] = byId.cyrene.scene;
    found("cyrene", [
      opens,
      { ask: ["CYRENE", "First page of your chapter—what was the very first secret you uncovered here?"], options: [names[0], ...others([names[0]])], right: 0, wrong },
      { ask: ["CYRENE", `And right after “${names[mid]}”, which one came next?`], options: [names[mid + 1], ...others([names[mid], names[mid + 1]])], right: 0, wrong },
      { ask: ["CYRENE", "And just before you caught my petal—what was the very last one you found?"], options: [names[names.length - 1], ...others([names[names.length - 1]])], right: 0, wrong },
      ...ends,
    ]);
  }

  /* ---------- three of the four ---------- */
  const TRIO = [["#ff86b4", "#ffffff", "Magenta"], ["#7cc8ff", "#ffffff", "Azure"], ["#ffe27a", "#ffffff", "Sulfur"]];
  let hands = null;
  function handsOff() {
    if (!hands) return;
    clearTimeout(hands.timer);
    hands.box.remove();
    hands = null;
  }
  function reach() {
    handsOff();
    const wrap = el("div", `sky-stars${PS && Hub.motionOn() ? "" : " seen"}`);
    const places = [[0.17, 0.3], [0.39, 0.19], [0.61, 0.19]];
    const got = new Set();
    places.forEach(([x, y], i) => {
      const b = el("button", "sky-star");
      b.type = "button";
      b.setAttribute("aria-label", `Star ${i + 1}`);
      b.style.cssText = `left:${x * 100}%;top:${y * 100}%;--c:${TRIO[i][0]}`;
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        if (got.has(i)) return;
        got.add(i);
        b.classList.add("got");
        const r = b.getBoundingClientRect();
        const mid = [r.left + r.width / 2, r.top + r.height / 2];
        if (PS && Hub.motionOn()) {
          const p = [mid[0], PS.Y(mid[1])];
          PS.front.emit({ s: ["petal", "shard", "star"][i], n: 34, at: p, dir: [0, 360], v: [60, 420], drag: 2.4, size: [8, 24], spin: [-300, 300], life: [700, 1500], c: [TRIO[i][0], TRIO[i][1]] });
          PS.front.emit({ s: "flare", n: 1, at: p, size: 300, end: 0.2, life: 700, c: TRIO[i][0] });
          PS.holdStars(5000);
        }
        Hub.holdCount(5000);
        clearTimeout(hands.timer);
        hands.timer = setTimeout(handsOff, 5000);
        say(TRIO[i][2].toUpperCase(), ["Hey! That star's ours!", "Please don't touch the stars without asking.", "Took ya long enough—hurry up already!"][i]);
        if (got.size === 3) { handsOff(); setTimeout(() => found("tres"), Hub.motionOn() ? 500 : 0); }
      });
      wrap.append(b);
    });
    document.body.append(wrap);
    hands = { box: wrap, timer: setTimeout(handsOff, 6500) };
    if (PS) PS.holdStars(6500);
    Hub.holdCount(6500);
  }

  /* ---------- and back again ---------- */
  let fellAt = -1e9;
  let back = 0;
  function backwards(n) {
    if (!open("verita") || now() - fellAt > 30000) return false;
    if (n === 4 - back) {
      back += 1;
      near("verita");
      const w = document.querySelector(`.count[data-n="${n}"]`);
      Hub.stage.replay(w, "risen", 700);
      if (PS) PS.rise(n - 1, 12000);
      if (back === 4) { back = 0; fellAt = -1e9; setTimeout(() => found("verita"), Hub.motionOn() ? 900 : 0); return true; }
      say("TruEKami // …", ["Four.", "Three.", "Two."][back - 1]);
      return true;
    }
    if (!back) return false;
    back = 0;
    say("BAISER", "Ah, ah, no~ ♡ That star hasn't risen yet. Start from the *last* word, please.");
    return true;
  }

  /* ---------- five colours in one visit ---------- */
  const wornNow = new Set(window.HubGuise() ? [root.getAttribute("data-guise")] : []);

  /* ==========================================================================
     What the page tells
     ========================================================================== */
  function hear(what, data) {
    if (what === "speak") return !data.mine && (Boolean(filming) || (data.announce === false && now() < floor));
    if (!SECRETS_ON) {
      if (what === "advance") floor = 0;
      return false;
    }
    if (what === "drawn") { misspell(); addLetter(); }
    if (what === "edges") { paintFlames(); return false; }
    if (filming) return what === "nav" || what === "word" || what === "auto-end";
    if (mode && mode.hear && mode.hear(what, data)) return true;
    switch (what) {
      case "advance":
        floor = 0; // read: the page may speak again
        return false;
      case "nav": {
        const t = now();
        const last = walk[walk.length - 1];
        walk = last && last[0] !== data && t - last[1] < 9000 ? [...walk, [data, t]] : [[data, t]];
        if (walk.length < 5 || mode || !inAir()) return false;
        walk = [];
        if (open("snail")) enter(lost);
        else if (open("farewell")) enter(dark);
        else return false;
        return true;
      }
      case "auto-end":
        if (!has("order") || has("august") || mode) return false;
        if (data !== "all") { say("NAGATO", "That was only one route. August requires all of them."); return true; }
        if (!inAir()) { say("NAGATO", "The broadcast order is wrong. It is still the original one."); return true; }
        enter(august);
        return true;
      case "record":
        bite = 0;
        misspell();
        return !chaseFrom && (twilight(data) || knight(data));
      case "star":
        clearTimeout(dwell);
        if (data) dwell = setTimeout(() => rest(data), 280);
        return false;
      case "word":
        return backwards(data);
      case "count":
        if (data === 2 && open("tres")) near("tres");
        if (data === 3 && open("tres")) reach();
        else handsOff();
        return false;
      case "fall":
        handsOff();
        fellAt = now();
        back = 0;
        if (write("fall")) setTimeout(() => Hub.hudHidden() || say("SYSTEM // LOG", "Something has been written on the other side of the log."), Hub.motionOn() ? 11500 : 3500);
        else if (open("verita") && S.found.length > 2) setTimeout(() => !filming && !back && say("BAISER", "Every star's down on the floor now~ ♡ ...Be a dear and put them back up? Backwards, if you please."), Hub.motionOn() ? 11500 : 2500);
        return false;
      case "theme":
        if (!data) return false;
        wornNow.add(data);
        if (open("keys") && wornNow.size > 2) near("keys");
        if (open("keys") && wornNow.size >= 5) setTimeout(() => found("keys"), 1300);
        return false;
      default:
        return false;
    }
  }
  window.HubSecrets = { hear };
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || filming || !mode || document.querySelector("dialog[open]")) return;
    leave();
    say("TruEKami // Narrator", "Back on the page. It will still be here.");
  });

  /* ==========================================================================
     The other side of the log
     ========================================================================== */
  const logDialog = $("log-dialog");
  const logBtn = $("btn-log");
  const flip = el("button", "ctrl-pill log-flip", "OTHER SIDE");
  flip.type = "button";
  logDialog.querySelector(".modal-head [data-close]").before(flip);
  const side = el("div", "log-side");
  side.hidden = true;
  logDialog.append(side);
  const when = (t) => (t ? ` ${new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "");

  function mark() {
    const any = S.found.length > 0;
    flip.hidden = !any;
    logBtn.classList.toggle("noted", any && S.unseen);
    drawGuises();
  }
  function drawSide() {
    const total = S.found.length;
    side.replaceChildren();
    const head = el("p", "log-count");
    head.append(el("b", "", `${total}`), ` of ${SECRETS.length} found on this page.`);
    side.append(head);
    Object.entries(SERIES).forEach(([id, own]) => {
      const list = seriesOf(id);
      const known = list.some((s) => has(s.id) || (open(s.id) && !s.all));
      const block = el("section", "log-series");
      block.dataset.of = id;
      block.append(el("h3", "", known || (id === "keys" && open("keys")) ? own.name : "……"));
      const ul = el("ul");
      list.forEach((s) => {
        const li = el("li");
        if (has(s.id)) {
          li.className = "is-found";
          const k = el("span", "log-kanji", s.kanji);
          k.lang = "ja";
          k.setAttribute("aria-hidden", "true");
          const t = el("div");
          t.append(el("strong", "", s.name), el("small", "", when(S.at[s.id])));
          li.append(k, t);
          if (s.scene) {
            const b = el("button", "ctrl-pill", "AGAIN");
            b.type = "button";
            b.setAttribute("aria-label", `See ${s.name} again`);
            b.addEventListener("click", () => { logDialog.close(); found(s.id, s.scene.map((x) => ({ ...x, restart: false })), true); });
            li.append(b);
          }
        } else if (open(s.id)) {
          li.className = "is-open";
          li.append(el("span", "log-kanji", "？"), el("p", "", s.hint));
        } else {
          li.className = "is-shut";
          li.append(el("span", "log-kanji", "・"), el("p", "", "……"));
        }
        ul.append(li);
      });
      block.append(ul);
      if (own.guise && whole(id)) block.append(el("p", "log-wear", `${own.wear}: its colours are in CONFIG.`));
      side.append(block);
    });
    if (has("keys")) {
      const story = el("section", "log-series log-story");
      story.append(el("h3", "", "How you got here"));
      const ol = el("ol");
      S.found.forEach((id) => ol.append(el("li", "", byId[id].name)));
      story.append(ol);
      side.append(story);
    }
    const foot = el("div", "log-foot");
    const wipe = el("button", "ctrl-pill", "MAKE THE PAGE FORGET");
    wipe.type = "button";
    let sure = 0;
    wipe.addEventListener("click", () => {
      if (!sure) {
        wipe.textContent = "EVERYTHING? PRESS AGAIN";
        sure = setTimeout(() => { sure = 0; wipe.textContent = "MAKE THE PAGE FORGET"; }, 4000);
        return;
      }
      clearTimeout(sure);
      leave();
      Object.keys(S).forEach((k) => delete S[k]);
      Object.assign(S, fresh());
      keep();
      wornNow.clear();
      if (window.HubGuise()) Hub.setTheme(root.getAttribute("data-skin"), false);
      if (inAir()) reorder(false);
      turn(false);
      mark();
      logDialog.close();
      Hub.selectProject(state.selectedId, { announce: false });
      say("NAGATO", "Reset complete.");
    });
    if (inAir()) {
      const o = el("button", "ctrl-pill", "PAGE ORDER");
      o.type = "button";
      o.addEventListener("click", () => { logDialog.close(); reorder(false); });
      foot.append(o);
    }
    foot.append(wipe);
    side.append(foot);
  }
  function turn(on) {
    side.hidden = !on;
    $("backlog-list").hidden = on;
    logDialog.classList.toggle("turned", on);
    $("log-title").textContent = on ? "THE OTHER SIDE OF THE LOG" : "TEXT BACKLOG // RECENT COMMITS";
    flip.textContent = on ? "COMMITS" : "OTHER SIDE";
    if (!on) return;
    S.unseen = false;
    keep();
    mark();
    drawSide();
  }
  flip.addEventListener("click", () => turn(side.hidden));
  logBtn.addEventListener("click", () => turn(S.unseen && S.found.length > 0));

  /* ---------- the row in CONFIG that is only there once it has something to offer ---------- */
  const row = el("div", "config-row guise-row");
  row.innerHTML = `<span id="cfg-guise-label">${SECRETS_ON ? "Colours you found" : "Colours"}</span><div class="seg" role="group" aria-labelledby="cfg-guise-label"></div>`;
  row.hidden = true;
  document.querySelector(".config-grid").append(row);
  let offered = "";
  function drawGuises() {
    const list = guised();
    const seg = row.querySelector(".seg");
    row.hidden = !list.length;
    if (offered !== list.join()) {
      offered = list.join();
      seg.replaceChildren(...[["", "NONE"], ...list.map((id) => [SERIES[id].guise, SERIES[id].wear, SERIES[id].paper])].map(([g, name, light]) => {
        const b = el("button", "seg-btn", name);
        b.type = "button";
        b.dataset.guiseSet = g;
        b.addEventListener("click", () => {
          Hub.setTheme(light ? "paper" : g ? "nocturne" : root.getAttribute("data-skin"), false, g);
          if (g) say(`COLOURS // ${name}`, GUISES[g].sound);
        });
        return b;
      }));
    }
    const on = root.getAttribute("data-guise") || "";
    [...seg.children].forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.guiseSet === on)));
  }
  new MutationObserver(drawGuises).observe(root, { attributes: true, attributeFilter: ["data-guise"] });

  mark();
  misspell();
  addLetter();
  if (window.HubGuise()) window.dispatchEvent(new Event("resize")); // a still sky was drawn before its colours were known
})();
