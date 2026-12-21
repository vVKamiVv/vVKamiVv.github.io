#!/usr/bin/env node
/* Terminal editor for the hub site: node tools/terminal-editor/server.mjs [--no-open]
   Serves the editor on http://127.0.0.1:8791 and its preview of the site on http://localhost:8791, opens the editor
   in the default browser, writes app.js when the editor saves, and commits and pushes it when the editor publishes.
   It stops by itself a little while after the editor's tab is closed. */
import http from "node:http";
import { existsSync } from "node:fs";
import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";

const require = createRequire(import.meta.url);
const acorn = require("./vendor/acorn.js");
const Model = require("./model.js");

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, "..", "..");
const appJs = path.join(site, "app.js");
const PORT = Number(process.env.TERMINAL_EDITOR_PORT) || 8791;
/* Two names for this machine, so two sites to the browser: the editor and its save API live on 127.0.0.1, the preview
   of the edited site on localhost. The preview's code cannot reach into the editor, its token or its API. */
const ORIGIN = `http://127.0.0.1:${PORT}`;
const PREVIEW_HOST = `localhost:${PORT}`;
const HOSTS = [`127.0.0.1:${PORT}`, PREVIEW_HOST];
const EDITOR = "/tools/terminal-editor/";
const token = randomBytes(24).toString("hex");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2",
};
const sha = (text) => createHash("sha256").update(text).digest("hex");

/* no other site may frame the editor: a framed editor carries the token and could be clicked into saving */
/* and no other site may load its files (an unsaved app.js holds secrets not yet published) */
const SAFE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'", "Cross-Origin-Resource-Policy": "same-origin" };
function send(res, code, body = "", type = "text/plain; charset=utf-8", extra = {}) {
  res.writeHead(code, { "Content-Type": type, ...SAFE, ...extra });
  res.end(body);
}
/* only the editor may frame the preview */
const PREVIEW_SAFE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": `frame-ancestors ${ORIGIN}`, "Cross-Origin-Resource-Policy": "same-origin" };
/* Windows device names, 8.3 short names (GIT~1) and stream names (tools::$INDEX_ALLOCATION) could slip past the
   folder rules */
const RISKY = /^(con|prn|aux|nul|com\d|lpt\d|conin\$|conout\$)(\..*)?$|~|:/i;
/* a file of the site folder for a request path, or null: nothing outside it, and no dot-folders such as .git */
function siteFile(pathname) {
  const file = path.resolve(site, `.${decodeURIComponent(pathname).replace(/\/$/, "/index.html")}`);
  const rel = path.relative(site, file);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel) || rel.split(path.sep).some((p) => p.startsWith(".") || RISKY.test(p))) return null;
  return { file, rel };
}
const typeOf = (file) => TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
let draft = null; // shortcut: one preview for the whole server; two editor tabs would share it
let saves = Promise.resolve(); // saves and publishes run one at a time

/* git by its full path from PATH: a git.exe in the working folder must not run instead */
const GIT = process.platform !== "win32" ? "git"
  : (process.env.PATH || "").split(path.delimiter).filter((d) => path.isAbsolute(d)).map((d) => path.join(d, "git.exe")).find((f) => existsSync(f));
/* git sees only the site's own repository (no GIT_DIR and the like from outside), shows no console window and never
   waits on a password prompt nobody can see */
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
gitEnv.GIT_TERMINAL_PROMPT = "0";
function git(args) {
  return new Promise((resolve) => {
    if (!GIT) return resolve({ code: -1, out: "", err: "Git was not found on PATH." });
    const p = spawn(GIT, args, { cwd: site, windowsHide: true, env: gitEnv });
    const out = [];
    const err = [];
    p.stdout.on("data", (c) => out.push(c));
    p.stderr.on("data", (c) => err.push(c));
    let ended = false;
    // `why`, when given, stands in for git's own output: it is the whole story
    function done(code, why = "") {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      resolve({ code, out: why ? "" : Buffer.concat(out).toString("utf8"), err: why || Buffer.concat(err).toString("utf8").trim() });
    }
    /* a push starts helpers that hold git's output open, so stop the whole tree and answer without waiting for them;
       five minutes leaves time to sign in to GitHub if it asks */
    const exited = () => p.exitCode !== null || p.signalCode !== null;
    const timer = setTimeout(() => {
      p.stdout.destroy();
      p.stderr.destroy();
      if (exited()) return done(p.exitCode ?? -1); // git is done; only a helper it left holds the pipes
      // only a git still running is killed: an exited one's process id may belong to another program by now
      if (process.platform === "win32") {
        const kill = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe");
        spawn(kill, ["/T", "/F", "/PID", String(p.pid)], { windowsHide: true, stdio: "ignore" }).on("error", () => p.kill());
      } else p.kill();
      done(-1, "Git took too long and was stopped (a sign-in window may be waiting). Nothing was confirmed.");
    }, 5 * 60 * 1000);
    p.on("error", (e) => done(-1, e.message));
    p.on("close", (code) => done(code ?? -1)); // null: stopped by a signal, which is no success
    // git's result is its exit code: a helper left running may hold the pipes open, so stop waiting soon after exit
    p.on("exit", (code) => setTimeout(() => {
      p.stdout.destroy();
      p.stderr.destroy();
      done(code ?? -1);
    }, 2000));
  });
}
// git's own words without its hint: lines
const gitError = (what, r) => `${what}: ${(r.err || r.out).split("\n").filter((l) => l.trim() && !/^hint:/.test(l)).slice(-3).join(" ") || `git stopped with code ${r.code}`}`;

/* What Publish would send: is app.js changed from the last commit, which commits wait to be pushed, a note naming the
   secrets that changed, whether app.js changed outside the terminal too, and anything that stops it going. */
async function publishState() {
  const top = await git(["rev-parse", "--show-toplevel"]);
  if (top.code) throw new Error(gitError("The site folder is not a git repository", top));
  const same = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
  if (!same(path.resolve(top.out.trim()), site)) throw new Error(`The site folder is not a repository of its own (git found ${top.out.trim()}). Nothing was sent.`);
  const branch = await git(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch.code) throw new Error(gitError("git could not read the branch", branch));
  const head = await git(["rev-parse", "HEAD"]);
  const status = await git(["status", "--porcelain", "--", "app.js"]);
  if (status.code) throw new Error(gitError("git status failed", status));
  const log = await git(["log", "--format=%h %s", "refs/remotes/origin/main..HEAD"]);
  if (log.code) throw new Error("This folder does not know GitHub's main branch (origin/main). Run git fetch in the site folder, then try again.");
  const text = await readFile(appJs, "utf8").catch(() => null);
  const commits = log.out.split("\n").filter(Boolean);
  const state = { branch: branch.out.trim(), head: head.out.trim(), version: text == null ? "" : sha(text), changed: status.out.trim() !== "", ahead: commits.length, commits: commits.slice(0, 12), summary: "Terminal: update", outside: false, problem: "" };
  // the same check as Save: an app.js that is missing or does not read never goes live
  if (text == null) return { ...state, problem: "app.js is missing from the site folder." };
  let work;
  try {
    work = Model.parse(text, acorn);
  } catch (e) {
    return { ...state, problem: `app.js does not read: ${e.message}` };
  }
  if (!state.changed) return state;
  const committed = await git(["show", "HEAD:app.js"]);
  let base;
  try {
    base = Model.parse(committed.out, acorn);
  } catch (e) {
    return { ...state, outside: true }; // the last commit's app.js is missing or does not read: nothing to compare with
  }
  const sig = (e) => Model.sig({ ...e, line: 0 }); // an entry that only moved has not changed
  const before = new Map(Model.draft(base).entries.map((e) => [e.id, sig(e)]));
  const after = Model.draft(work);
  const ids = after.entries.filter((e) => before.get(e.id) !== sig(e)).map((e) => e.id);
  const now = new Set(after.entries.map((e) => e.id));
  ids.push(...[...before.keys()].filter((id) => !now.has(id)));
  if (ids.length) state.summary = `Terminal: ${ids.slice(0, 6).join(", ")}${ids.length > 6 ? ` and ${ids.length - 6} more` : ""}`;
  // edited outside the editor: the two files differ once the tables the editor writes are blanked out (not COMMANDS,
  // which it only reads)
  const outsideTables = (m) => Object.entries(m.tables).filter(([k]) => k !== "COMMANDS").map(([, r]) => r).sort((a, b) => b.start - a.start).reduce((t, r) => t.slice(0, r.start) + "\u0000" + t.slice(r.end), m.src);
  state.outside = outsideTables(base) !== outsideTables(work);
  return state;
}
/* Commit app.js alone (other changes in the folder stay as they are), then push. */
/* `seen` is the state the confirm dialog showed: anything changed since, and nothing goes. */
async function publish(message, seen) {
  const state = await publishState();
  if (state.branch !== "main") return [409, `The site is published from main, and this folder is on ${state.branch}. Nothing was sent.`];
  if (seen.head !== state.head || seen.version !== state.version) return [409, "app.js or the repository changed after you pressed Publish. Nothing was sent; press Publish again."];
  if (state.problem) return [422, `${state.problem} Nothing was sent.`];
  if (!state.changed && !state.ahead) return [200, JSON.stringify({ commit: null })];
  if (state.changed) {
    const c = await git(["commit", "-m", message, "--", "app.js"]);
    if (c.code) return [500, gitError("The commit failed; nothing was sent", c)];
  }
  const commit = (await git(["rev-parse", "--short", "HEAD"])).out.trim();
  // main to main and nothing else, whatever git's push settings say
  const p = await git(["push", "--no-follow-tags", "origin", "HEAD:refs/heads/main"]);
  if (p.code) {
    // behind GitHub: pulling helps. Refused by GitHub (push protection, email privacy, a rule): its own words say why.
    if (/! \[rejected\]|\((fetch first|non-fast-forward)\)/.test(p.err)) return [409, `Committed as ${commit}, but GitHub has newer commits. Run git pull --rebase in the site folder, then press Publish again.`];
    const why = p.err.split("\n").filter((l) => /^(remote:|\s*! \[)/.test(l)).map((l) => l.replace(/^remote:/, "").trim()).filter(Boolean).join(" ");
    if (why) return [502, `Committed as ${commit}, but GitHub refused it: ${why.length > 300 ? `${why.slice(0, 300)}…` : why} The commit is still on this computer; undo it (git reset --soft HEAD~1), fix app.js, then publish again.`];
    return [502, `${gitError(`Committed as ${commit}, but the push failed`, p)} Press Publish again to retry.`];
  }
  return [200, JSON.stringify({ commit })];
}

/* the preview: the site's own files, with the editor's unsaved app.js and the preview's control script */
async function servePreview(req, res, url) {
  const reply = (code, body = "", type = "text/plain; charset=utf-8") => {
    res.writeHead(code, { "Content-Type": type, ...PREVIEW_SAFE });
    res.end(body);
  };
  if (req.method !== "GET" && req.method !== "HEAD") return reply(405, "Method not allowed");
  if (url.pathname === EDITOR) {
    res.writeHead(302, { Location: `${ORIGIN}${EDITOR}`, ...SAFE });
    return res.end();
  }
  if (url.pathname === "/__control.js") {
    const js = await readFile(path.join(here, "preview-control.js"), "utf8");
    return reply(200, js.replaceAll("%EDITOR_ORIGIN%", ORIGIN), TYPES[".js"]);
  }
  if (url.pathname === "/app.js" && draft !== null) return reply(200, draft, TYPES[".js"]);
  const found = siteFile(url.pathname);
  if (!found || found.rel.split(path.sep)[0].toLowerCase() === "tools") return reply(404, "Not found"); // Windows ignores case
  let body = await readFile(found.file).catch(() => null);
  if (!body) return reply(404, "Not found");
  if (found.rel === "index.html") body = body.toString("utf8").replace("<head>", '<head><script src="/__control.js"></script>');
  reply(200, body, typeOf(found.file));
}
function readBody(req, limit = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("Too large."));
        req.destroy();
      } else parts.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
    req.on("error", reject);
  });
}

/* The editor holds one live connection open; when the last one closes, the server waits, then stops. */
let live = 0;
let idleTimer = setTimeout(() => process.exit(0), 3 * 60 * 1000); // nobody came
function idle() {
  clearTimeout(idleTimer);
  if (live === 0) idleTimer = setTimeout(() => process.exit(0), 30 * 1000);
}

const server = http.createServer(async (req, res) => {
  try {
    // only this machine, under its own name: a web page cannot reach in through a host name it controls
    if (!HOSTS.includes(req.headers.host)) return send(res, 403, "Forbidden");
    const url = new URL(req.url, ORIGIN);
    if (req.headers.host === PREVIEW_HOST) return await servePreview(req, res, url);

    if (url.pathname.startsWith("/api/")) {
      // EventSource cannot send headers, so only the live stream takes the token in its address
      const given = url.pathname === "/api/live" ? url.searchParams.get("token") : req.headers["x-editor-token"];
      const origin = req.headers.origin;
      if (given !== token || (origin && origin !== ORIGIN)) return send(res, 403, "Forbidden");

      if (req.method === "GET" && url.pathname === "/api/live") {
        res.writeHead(200, { "Content-Type": "text/event-stream", ...SAFE });
        res.write("retry: 3000\n\n");
        live++;
        clearTimeout(idleTimer);
        const beat = setInterval(() => res.write(": beat\n\n"), 20000);
        req.on("close", () => {
          clearInterval(beat);
          live--;
          idle();
        });
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/app") {
        const text = await readFile(appJs, "utf8");
        return send(res, 200, text, TYPES[".js"], { "X-Version": sha(text) });
      }
      if (req.method === "POST" && url.pathname === "/api/save") {
        const text = await readBody(req);
        // one save at a time, so two can never both pass the version check
        const result = saves.then(async () => {
          const current = await readFile(appJs, "utf8");
          if (req.headers["x-base-version"] !== sha(current)) return [409, "app.js changed on disk after the editor read it. Nothing was written."];
          try {
            Model.parse(text, acorn);
          } catch (err) {
            return [422, `Nothing was written: ${err.message}`];
          }
          const tmp = `${appJs}.saving`;
          try {
            await writeFile(tmp, text, "utf8");
            await rename(tmp, appJs);
          } catch (err) {
            await unlink(tmp).catch(() => {}); // never leave the temporary file in the site
            throw err;
          }
          return [200, ""];
        });
        saves = result.catch(() => {});
        const [code, body] = await result;
        return send(res, code, body, undefined, code === 200 ? { "X-Version": sha(text) } : {});
      }
      if (url.pathname === "/api/publish") {
        if (req.method === "GET") {
          const run = saves.then(publishState);
          saves = run.catch(() => {});
          const state = await run.catch((e) => ({ error: e.message }));
          return state.error ? send(res, 500, state.error) : send(res, 200, JSON.stringify(state), TYPES[".json"]);
        }
        if (req.method === "POST") {
          let message = "";
          let seen;
          try {
            const body = JSON.parse(await readBody(req, 8192));
            message = String(body.message || "");
            seen = { head: String(body.head || ""), version: String(body.version || "") };
          } catch (e) {
            return send(res, 400, "Send the note as JSON.");
          }
          message = message.replace(/\s+/g, " ").trim().slice(0, 200);
          if (!message) return send(res, 422, "Write a short note for the commit.");
          const result = saves.then(() => publish(message, seen));
          saves = result.catch(() => {});
          const [code, body] = await result.catch((e) => [500, e.message]);
          return send(res, code, body, code === 200 ? TYPES[".json"] : undefined);
        }
      }
      if (req.method === "POST" && url.pathname === "/api/preview") {
        draft = await readBody(req);
        return send(res, 204);
      }
      return send(res, 404, "Not found");
    }

    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");
    if (url.pathname === "/") return send(res, 302, "", undefined, { Location: EDITOR });
    // the editor's own files: the site itself is shown through the preview host
    const found = siteFile(url.pathname);
    if (!found || !found.rel.startsWith(path.join("tools", "terminal-editor") + path.sep)) return send(res, 404, "Not found");
    let body = await readFile(found.file).catch(() => null);
    if (!body) return send(res, 404, "Not found");
    if (found.rel === path.join("tools", "terminal-editor", "index.html")) body = body.toString("utf8").replace("%EDITOR_TOKEN%", token);
    send(res, 200, body, typeOf(found.file));
  } catch (err) {
    send(res, 500, String((err && err.message) || err));
  }
});

function openEditor() {
  if (process.argv.includes("--no-open")) return;
  const url = `${ORIGIN}${EDITOR}`;
  // by full path: a file called explorer.exe in the working folder must not run instead
  const win = path.join(process.env.SystemRoot || "C:\\Windows", "explorer.exe");
  const [cmd, args] = process.platform === "win32" ? [win, [url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true }).on("error", () => {}).unref();
}

server.on("error", (err) => {
  // already running: show that one instead
  if (err.code === "EADDRINUSE") {
    openEditor();
    setTimeout(() => process.exit(0), 500);
  } else {
    console.error(err);
    process.exit(1);
  }
});
server.listen(PORT, "127.0.0.1", () => {
  console.log(`Terminal editor: ${ORIGIN}${EDITOR}`);
  openEditor();
});
