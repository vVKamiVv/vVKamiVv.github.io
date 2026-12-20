#!/usr/bin/env node
/* Terminal editor for the hub site: node tools/terminal-editor/server.mjs [--no-open]
   Serves the editor on http://127.0.0.1:8791 and its preview of the site on http://localhost:8791, opens the editor
   in the default browser, and writes app.js when the editor saves. It stops by itself a little while after the editor's tab is closed. */
import http from "node:http";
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
let saves = Promise.resolve();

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
