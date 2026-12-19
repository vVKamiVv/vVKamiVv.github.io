#!/usr/bin/env node
/**
 * Refreshes github-data.js from the GitHub REST API.
 *
 *   node scripts/sync-github.mjs
 *
 * For every project in projects.js it reads stars, last push, language,
 * homepage, the latest release tag and the four newest commits.
 * Needs Node 20 or newer and no packages. Set GITHUB_TOKEN to raise the rate
 * limit (the deploy workflow does). If a repository cannot be read, its
 * previous numbers are kept, and the file is left alone when nothing could be read.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = (process.env.GITHUB_API || "https://api.github.com").replace(/\/$/, "");
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const COMMITS = 4;
const MESSAGE_MAX = 150;

/** Runs one of the site's data scripts and returns what it put on `window`. */
async function loadWindow(file) {
  const sandbox = { window: {} };
  try {
    vm.runInNewContext(await readFile(path.join(root, file), "utf8"), sandbox, { filename: file });
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  return sandbox.window;
}

async function api(route) {
  const res = await fetch(API + route, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "hub-sync",
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${route}: HTTP ${res.status}`);
  return res.json();
}

const clip = (text) => {
  const line = String(text || "").split("\n")[0].trim();
  return line.length <= MESSAGE_MAX ? line : line.slice(0, MESSAGE_MAX - 1).trimEnd() + "…";
};

/* GitHub lists tags in no useful order, so "the first tag" can be an old one (v0.9 ahead of v0.10).
   When a repository has no Release, take the highest version-shaped tag, comparing numbers as numbers. */
const versionParts = (tag) => (String(tag).match(/\d+/g) || []).map(Number);
function newestTag(tags) {
  const versioned = (tags || []).map((t) => t.name).filter((n) => /\d/.test(n));
  versioned.sort((a, b) => {
    const x = versionParts(a), y = versionParts(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    }
    return 0;
  });
  return versioned[0] || null;
}

async function readRepo(user, name) {
  const repo = await api(`/repos/${user}/${name}`);
  if (!repo) throw new Error(`${name}: repository not found`);
  const [release, tags, commits] = await Promise.all([
    api(`/repos/${user}/${name}/releases/latest`),
    api(`/repos/${user}/${name}/tags?per_page=100`),
    api(`/repos/${user}/${name}/commits?per_page=${COMMITS}`),
  ]);
  return {
    stars: repo.stargazers_count,
    pushedAt: repo.pushed_at,
    language: repo.language,
    homepage: repo.homepage || null,
    release: release?.tag_name || newestTag(tags),
    commits: (commits || []).map((c) => ({
      date: c.commit.committer?.date || c.commit.author?.date,
      message: clip(c.commit.message),
    })),
  };
}

const curated = await loadWindow("projects.js");
const previous = (await loadWindow("github-data.js")).VVKAMI_GITHUB || { repos: {} };
const user = curated.VVKAMI_PROFILE?.handle;
const names = (curated.VVKAMI_PROJECTS || []).map((p) => p.name);
if (!user || !names.length) {
  console.error("projects.js has no VVKAMI_PROFILE.handle or no VVKAMI_PROJECTS.");
  process.exit(1);
}

const repos = {};
let read = 0;
for (const name of names) {
  try {
    repos[name] = await readRepo(user, name);
    read += 1;
    console.log(`ok    ${name}  ★${repos[name].stars}  ${repos[name].release || "no release"}`);
  } catch (err) {
    console.warn(`kept  ${name}  (${err.message})`);
    if (previous.repos?.[name]) repos[name] = previous.repos[name];
  }
}

if (!read) {
  console.error("No repository could be read. github-data.js was not changed.");
  process.exit(1);
}

const header = `/**
 * Live numbers from GitHub for the curated projects: stars, last push,
 * latest release tag and the newest commits (the VN LOG reads these).
 * Written by scripts/sync-github.mjs. Do not edit by hand: the next sync overwrites it.
 */
`;
const data = { syncedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"), user, repos };
await writeFile(path.join(root, "github-data.js"), `${header}window.VVKAMI_GITHUB = ${JSON.stringify(data, null, 2)};\n`);
console.log(`Wrote github-data.js: ${read} of ${names.length} repositories read.`);
