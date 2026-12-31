/**
 * Curated catalog for TruEKami (vVKamiVv): the handwritten half of the site.
 * Summaries, VN commentary, routes and trace edges live here.
 * Stars, dates, release tags and commits come from github-data.js
 * (written by scripts/sync-github.mjs) and are merged in by app.js.
 *
 * Adding Japanese text here? Add its characters to the Noto Serif JP
 * `&text=` list in index.html too, or they fall back to a system Mincho.
 */
window.VVKAMI_PROFILE = {
  handle: "vVKamiVv",
  displayName: "TruEKami",
  jpName: "真神",
  bio: "One, two, three, four. I've decided. I'll make those stars... Fall~",
  githubUrl: "https://github.com/vVKamiVv",
  siteUrl: "https://vvkamivv.github.io/",
};

/**
 * The three routes. `label` is the one name used everywhere (hero choices,
 * archive tabs, dossier); `card` is the longer line on the chapter title card.
 */
window.VVKAMI_ARCS = [
  { path: "vn-research", no: "01", kanji: "壱", short: "Visual novels", label: "Route 01 · Visual novels", card: "Catbox & visual novel engineering" },
  { path: "recomp", no: "02", kanji: "弐", short: "Recompilations", label: "Route 02 · Recompilations", card: "Native static recompilations" },
  { path: "baiser", no: "03", kanji: "参", short: "Tools & libraries", label: "Route 03 · Tools & libraries", card: "The Baiser renderers & tools" },
];

window.VVKAMI_PROJECTS = [
  {
    id: "open-catbox-project",
    name: "Open-Catbox-Project",
    plate: "うみねこ",
    kicker: "CATBOX",
    path: "vn-research",
    status: "Active",
    language: "Rust",
    platforms: ["Windows", "Linux", "macOS", "Android", "iOS"],
    repoUrl: "https://github.com/vVKamiVv/Open-Catbox-Project",
    docsUrl: "https://vvkamivv.github.io/Open-Catbox-Project/",
    preview: {
      src: "./previews/open-catbox-project.jpg",
      width: 1120,
      height: 630,
      ratio: "16 / 9",
      spec: "Launcher window · 1280×720",
      alt: "The Open Catbox launcher: a language picker, a save slot and a gold Play button over the game's mansion.",
      caption: "The launcher, ready to play",
    },
    summary:
      "Umineko: The Symphony of Catbox and Dreams, the Switch release, running natively on PC and phones in English. Built on DCNick3's shin engine and developed further here as its own project. You bring your own copy.",
    vnLine:
      "Built on the shin engine, in Rust, so the witch's tea party can go on outside the console. You bring your own copy of the game.",
    tags: ["Visual novel", "Engine", "Reverse engineering"],
  },
  {
    id: "kidoku",
    name: "Kidoku",
    plate: "既読",
    kicker: "VN TRANSLATOR",
    path: "vn-research",
    status: "Active",
    language: "Rust",
    platforms: ["Windows", "Ollama", "22 engines"],
    repoUrl: "https://github.com/vVKamiVv/Kidoku",
    docsUrl: "https://vvkamivv.github.io/Kidoku/",
    preview: {
      src: "./previews/kidoku.jpg",
      width: 1200,
      height: 698,
      ratio: "1100 / 640",
      spec: "App window · 1100×640",
      alt: "Kidoku's window under a pixel-art night sky: the game folder on the left, a log styled like a forum thread on the right, and a pink Translate button below.",
      caption: "The start screen, with a game folder picked",
    },
    summary:
      "Translates Japanese visual novels on your own PC with local models through Ollama. Text never leaves your machine. Reads 22 engines, among them KiriKiri, BGI, RealLive and Malie.",
    vnLine:
      "Pick the game folder, pick a model, press Translate. Each finished line lands in the log like a post in a thread.",
    tags: ["Visual novel", "Local models", "Slint"],
  },
  {
    // The id keeps the repository's old name: shared links (#bakemonogatari-portable-research)
    // and secrets.js depend on it.
    id: "bakemonogatari-portable-research",
    name: "kamimashita-engine",
    plate: "化物語",
    kicker: "ENGINE RESEARCH",
    path: "vn-research",
    status: "Research",
    language: "Rust",
    platforms: ["PSP source", "Windows"],
    repoUrl: "https://github.com/vVKamiVv/kamimashita-engine",
    docsUrl: null,
    summary:
      "Notes and tools on how Bakemonogatari Portable (PSP, 2012) works, toward a native reimplementation of its engine: the Kamimashita Engine. It already plays the game's battles in a window, read straight from your ISO. No game data included.",
    vnLine:
      "The engine is called Kamimashita. Its scenes, menus and battle timing are compared with the game running in PPSSPP, a PSP emulator.",
    tags: ["Monogatari", "PSP", "File formats"],
  },
  {
    id: "persona-psp-recomp",
    name: "persona-psp-recomp",
    plate: "ペルソナ",
    kicker: "PSP RECOMP",
    path: "recomp",
    status: "Active",
    language: "C",
    platforms: ["Windows", "Linux", "macOS"],
    repoUrl: "https://github.com/vVKamiVv/persona-psp-recomp",
    docsUrl: "https://vvkamivv.github.io/persona-psp-recomp/",
    preview: {
      src: "./previews/persona-psp-recomp.jpg",
      width: 1200,
      height: 680,
      ratio: "480 / 272",
      spec: "PSP 480×272 · captured at 4× · 1920×1088",
      alt: "Persona on PC: the party stands before the Agastya Tree, with the moon phase dial in the corner and a dialogue box below.",
      caption: "Agastya Tree, drawn by the GPU renderer",
    },
    summary:
      "Shin Megami Tensei: Persona for the PSP, recompiled ahead of time into a native program. No emulator runs it, and a GPU renderer draws it at up to 8 times the PSP's resolution. The launcher builds it from your own disc image.",
    vnLine:
      "No emulator in the loop. The PSP's code becomes a native program, and BaiserPortableRenderer draws it at up to 8x.",
    tags: ["Static recomp", "PSP", "Shin Megami Tensei"],
  },
  {
    id: "new-persona-3d",
    name: "New-Persona-3D",
    plate: "ペルソナQ",
    kicker: "3DS RECOMP",
    path: "recomp",
    status: "Active",
    language: "C",
    platforms: ["Windows", "3DS source"],
    repoUrl: "https://github.com/vVKamiVv/New-Persona-3D",
    docsUrl: null,
    summary:
      "Persona Q and Persona Q2 (Nintendo 3DS) running natively on PC: recompiled with 3dsrecomp, run by Zakuro. Both play from a new game through their first labyrinth. True 60 FPS is in progress.",
    vnLine:
      "Both games reach their first labyrinth. The current job is true 60 FPS: 60 real updates a second, with no frame interpolation.",
    tags: ["Static recomp", "3DS", "Persona Q"],
  },
  {
    id: "hyperdimension-neptunia",
    name: "HyperdimensionNeptunia",
    plate: "ネプテューヌ",
    kicker: "PS3 RECOMP",
    path: "recomp",
    status: "Early stage",
    language: "C++",
    platforms: ["Windows", "PS3 source"],
    repoUrl: "https://github.com/vVKamiVv/HyperdimensionNeptunia",
    docsUrl: null,
    summary:
      "Hyperdimension Neptunia (PlayStation 3, USA) statically recompiled to run natively on Windows, built on ps3recomp and BaiserRSXRenderer. It boots, mounts its archives, decodes the opening movie and renders frames on Direct3D 12, though textures still sample white until texture support lands in BaiserRSXRenderer. You bring your own copy.",
    vnLine:
      "First PS3 game on the stack. It boots and renders frames through BaiserRSXRenderer, though textures are still plain white until the renderer gets them.",
    tags: ["Static recomp", "PS3", "Neptunia"],
  },
  {
    id: "baiser-portable-renderer",
    name: "BaiserPortableRenderer",
    plate: "ベーゼ",
    plateSub: "PSP",
    kicker: "PSP GPU",
    path: "baiser",
    status: "Active",
    language: "C",
    platforms: ["Direct3D 12", "Vulkan", "Metal"],
    repoUrl: "https://github.com/vVKamiVv/BaiserPortableRenderer",
    docsUrl: "https://vvkamivv.github.io/BaiserPortableRenderer/",
    preview: {
      src: "./previews/baiser-portable-renderer.jpg",
      width: 1200,
      height: 680,
      ratio: "480 / 272",
      spec: "PSP 480×272 · drawn at 4× · 1920×1088",
      alt: "The renderer's own demo scene: a glowing crystal over a tiled floor, ringed by dark cubes, under an orange sky.",
      caption: "bpr_demo, the renderer's own test scene",
    },
    summary:
      "A GPU renderer for PSP static recompilations built on psprecomp. It draws on Direct3D 12, Vulkan or Metal through SDL3, at up to 8 times the PSP's resolution, and checks itself frame by frame against the software rasterizer.",
    vnLine:
      "It draws what the PSP's graphics chip was asked to draw, then checks every frame against the software rasterizer.",
    tags: ["GPU renderer", "SDL3 GPU", "Texture packs"],
  },
  {
    id: "baiser-portable-ge",
    name: "BaiserPortableGE",
    plate: "ベーゼ",
    plateSub: "GE",
    kicker: "PSP GE LIBRARY",
    path: "baiser",
    status: "Active",
    language: "C",
    platforms: ["PSP GE", "C library"],
    repoUrl: "https://github.com/vVKamiVv/BaiserPortableGE",
    docsUrl: null,
    summary:
      "The PSP's graphics chip (the GE) and display as a small C library for any PSP recomp runtime. Its software rasterizer draws by itself, or it hands each primitive to BaiserPortableRenderer.",
    vnLine:
      "Lifted out of psprecomp, so a runtime with its own CPU and threads can still run the game's display lists.",
    tags: ["PSP GE", "Display lists", "Runtime library"],
  },
  {
    id: "baiser-rsx-renderer",
    name: "BaiserRSXRenderer",
    plate: "ベーゼ",
    plateSub: "RSX",
    kicker: "PS3 RSX",
    path: "baiser",
    status: "Early stage",
    language: "C",
    platforms: ["PS3 RSX", "SDL3 GPU"],
    repoUrl: "https://github.com/vVKamiVv/BaiserRSXRenderer",
    docsUrl: null,
    summary:
      "The PS3 sibling of BaiserPortableRenderer, for static recompilations built on ps3recomp. It clears render targets, keeps them in step with the PS3's memory, translates the game's own shaders and draws shapes on Direct3D 12 and Vulkan—Hyperdimension Neptunia already draws its first frames with it. Textures come next; until then every texture reads as plain white.",
    vnLine:
      "The PS3's RSX, now translating game shaders and drawing shapes. Textures come next—until then, every texture reads as plain white.",
    nextEpisode: "The PS3's RSX. It now translates game shaders and draws Hyperdimension Neptunia's first frames—textures come next.",
    tags: ["PS3", "RSX", "ps3recomp"],
  },
  {
    id: "baiserkit",
    name: "BaiserKit",
    plate: "道具箱",
    kicker: "OFFLINE TOOLBOX",
    path: "baiser",
    status: "Active",
    language: "JavaScript",
    platforms: ["Windows", "Command line"],
    repoUrl: "https://github.com/vVKamiVv/BaiserKit",
    docsUrl: "https://vvkamivv.github.io/BaiserKit/",
    preview: {
      src: "./previews/baiserkit.jpg",
      width: 1200,
      height: 794,
      ratio: "1360 / 900",
      spec: "App window · 1360×900",
      alt: "BaiserKit's home page: a box to drop a file into, tools to start with, and the list of categories.",
      caption: "The home page: drop a file to start",
    },
    summary:
      "More than 500 tools for images, PDFs, data, code, text, sound and video in one Windows app. None of the tools can go online, so your files stay on your PC. The app itself connects only to update, and only if you tell it to. The idea and much of the tool list come from the website Jellykit; the code and design are its own.",
    vnLine:
      "Drop a file on it and it shows the tools that can open it. None of them can go online, so nothing you open leaves your PC.",
    tags: ["Toolbox", "Offline", "Electron"],
  },
  {
    id: "baiser-music-player",
    name: "BaiserMusicPlayer",
    plate: "音楽",
    kicker: "MUSIC PLAYER",
    path: "baiser",
    status: "Early stage",
    language: "TypeScript",
    platforms: ["Windows"],
    repoUrl: "https://github.com/vVKamiVv/BaiserMusicPlayer",
    docsUrl: "https://vvkamivv.github.io/BaiserMusicPlayer/",
    preview: {
      src: "./previews/baiser-music-player.jpg",
      width: 1200,
      height: 794,
      ratio: "1360 / 900",
      spec: "App window · 1360×900",
      alt: "BaiserMusicPlayer in its dark theme with gold and magenta: a song's cover in the middle, the queue beside it and the player bar below.",
      caption: "UNDEAD by YOASOBI, in the Baiser Nocturne theme",
    },
    summary:
      "A YouTube Music desktop app for Windows, based on Pear Desktop. It adds a settings window with search, a mini player, equal volume for all songs and a sleep timer. Made mostly for personal use. Most of the credit goes to Pear Desktop's creators and the authors of the pull requests it includes.",
    vnLine:
      "Pear Desktop underneath, plus many changes people proposed to it. CREDITS.md in the repository names them all.",
    tags: ["YouTube Music", "Pear Desktop", "Electron"],
  },
];

/**
 * Upstream projects the stack stands on. They are other people's work:
 * the constellation shows them as dimmer stars that link out.
 */
window.VVKAMI_UPSTREAM = [
  {
    id: "psprecomp",
    name: "psprecomp",
    note: "PSP static recompiler · sp00nznet",
    url: "https://github.com/sp00nznet/psprecomp",
    vnLine: "Not mine. sp00nznet's PSP static recompiler, used through a fork whose fixes are offered upstream.",
  },
  {
    id: "sdl3-gpu",
    name: "SDL3 GPU",
    note: "Direct3D 12 · Vulkan · Metal",
    url: "https://wiki.libsdl.org/SDL3/CategoryGPU",
    vnLine: "Not mine. SDL3's GPU API is how one renderer reaches Direct3D 12, Vulkan and Metal.",
  },
  {
    id: "ps3recomp",
    name: "ps3recomp",
    note: "PS3 static recompiler · sp00nznet",
    url: "https://github.com/sp00nznet/ps3recomp",
    vnLine: "Not mine. sp00nznet's PS3 static recompiler. BaiserRSXRenderer is being built to draw for it.",
  },
  {
    id: "shin",
    name: "shin",
    note: "Umineko engine in Rust · DCNick3",
    url: "https://github.com/DCNick3/shin",
    vnLine: "Not mine. DCNick3's shin, the engine Open Catbox grew from before it went its own way.",
  },
  {
    id: "3dsrecomp-zakuro",
    name: "3dsrecomp + Zakuro",
    note: "3DS recompiler and runtime · fearkov",
    url: "https://github.com/fearkov/3dsrecomp",
    vnLine: "Not mine. fearkov's 3DS recompiler and the Zakuro runtime, tracked through forks with fixes found in Persona Q.",
  },
  {
    id: "pear-desktop",
    name: "Pear Desktop",
    note: "YouTube Music app · th-ch",
    url: "https://github.com/pear-devs/pear-desktop",
    vnLine: "Not mine. The YouTube Music app by th-ch and its contributors, which BaiserMusicPlayer is based on.",
  },
];

/**
 * Trace Constellation: which star hangs from which.
 * An edge is only listed when the READMEs say so.
 *   kind "runs"    : `from` draws for `to`
 *   kind "base"    : `to` is built on `from` (an upstream project)
 *   kind "sibling" : same design, different console
 */
window.VVKAMI_TRACES = {
  tiers: [
    { label: "Layer 00 · Foundations, not mine", nodes: ["psprecomp", "sdl3-gpu", "ps3recomp", "shin", "3dsrecomp-zakuro", "pear-desktop"] },
    { label: "Layer 01 · GPU renderers", nodes: ["baiser-portable-renderer", "baiser-rsx-renderer"] },
    {
      label: "Layer 02 · Engines, native ports & apps",
      nodes: ["persona-psp-recomp", "baiser-portable-ge", "hyperdimension-neptunia", "open-catbox-project", "new-persona-3d", "baiser-music-player"],
    },
  ],
  edges: [
    { from: "psprecomp", to: "baiser-portable-renderer", kind: "base", verb: "foundation of", verbBack: "built on" },
    { from: "sdl3-gpu", to: "baiser-portable-renderer", kind: "base", verb: "foundation of", verbBack: "built on" },
    { from: "sdl3-gpu", to: "baiser-rsx-renderer", kind: "base", verb: "foundation of", verbBack: "built on" },
    { from: "ps3recomp", to: "baiser-rsx-renderer", kind: "base", verb: "foundation of", verbBack: "built on" },
    { from: "psprecomp", to: "persona-psp-recomp", kind: "base", verb: "foundation of", verbBack: "built on" },
    { from: "psprecomp", to: "baiser-portable-ge", kind: "base", verb: "origin of", verbBack: "lifted from" },
    { from: "ps3recomp", to: "hyperdimension-neptunia", kind: "base", verb: "foundation of", verbBack: "built on" },
    { from: "shin", to: "open-catbox-project", kind: "base", verb: "foundation of", verbBack: "built on" },
    { from: "3dsrecomp-zakuro", to: "new-persona-3d", kind: "base", verb: "foundation of", verbBack: "built on" },
    { from: "pear-desktop", to: "baiser-music-player", kind: "base", verb: "foundation of", verbBack: "built on" },
    { from: "baiser-portable-renderer", to: "persona-psp-recomp", kind: "runs", verb: "draws", verbBack: "drawn by" },
    { from: "baiser-portable-renderer", to: "baiser-portable-ge", kind: "runs", verb: "GPU backend for", verbBack: "drawn by" },
    { from: "baiser-rsx-renderer", to: "hyperdimension-neptunia", kind: "runs", verb: "draws", verbBack: "drawn by" },
    { from: "baiser-portable-renderer", to: "baiser-rsx-renderer", kind: "sibling", verb: "PS3 sibling", verbBack: "PSP sibling" },
  ],
  notes: {
    "baiser-portable-renderer": "PSP GE on the GPU, up to 8x",
    "baiser-rsx-renderer": "PS3 RSX · early stage",
    "baiser-portable-ge": "PSP GE display lists",
    "persona-psp-recomp": "SMT: Persona (PSP)",
    "open-catbox-project": "Umineko Saku · built on shin",
    "new-persona-3d": "Persona Q / Q2 (3DS)",
    "hyperdimension-neptunia": "Hyperdimension Neptunia (PS3)",
    "baiser-music-player": "YouTube Music · early stage",
  },
};

/** The narrator's opening lines in the VN box. Click the box to advance. */
window.VVKAMI_INTRO = [
  "Pick a route, or choose a record and I'll tell you what it is.",
  "AUTO walks through every record. LOG holds the latest commits.",
  "If you count to four on the emblem up there... well. You'll see.",
];
