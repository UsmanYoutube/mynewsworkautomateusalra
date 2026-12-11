import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/*
 * Where the bot remembers things.
 * On GitHub it keeps them on its own branches ("state" and "images"). Each branch is
 * re-created from scratch every time, so the repository never grows.
 * On your own computer (no GitHub) it uses the local folder .local/ instead.
 */
const repo = process.env.GITHUB_REPOSITORY || '';
const remote = process.env.BOT_GIT_REMOTE || (repo ? `https://github.com/${repo}.git` : '');
export const usesGit = !!remote;
const LOCAL = path.resolve('.local');

function git(args, cwd) {
  const pre = [];
  const tok = process.env.GITHUB_TOKEN;
  if (tok && remote.startsWith('https://')) {
    pre.push('-c', 'http.https://github.com/.extraheader=AUTHORIZATION: basic ' + Buffer.from('x-access-token:' + tok).toString('base64'));
  }
  try {
    return execFileSync('git', [...pre, ...args], {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
  } catch (e) {
    throw new Error('git ' + args[0] + ' failed: ' + String(e.stderr || e.message).replace(/AUTHORIZATION: basic \S+/g, '***').trim().slice(0, 300));
  }
}

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'newsbot-')); }

export function readFile(branch, file) {
  if (!usesGit) {
    const p = path.join(LOCAL, branch, file);
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  }
  const d = tmp();
  try {
    git(['init', '-q'], d);
    git(['remote', 'add', 'origin', remote], d);
    git(['fetch', '-q', '--depth=1', 'origin', branch], d);
    return git(['show', 'FETCH_HEAD:' + file], d);
  } catch {
    return null;                       // branch does not exist yet (first run)
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
}

/** Replace the whole branch with exactly these files. */
export function writeBranch(branch, files, message) {
  if (!usesGit) {
    const dir = path.join(LOCAL, branch);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    for (const [n, data] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), data);
    return;
  }
  const d = tmp();
  try {
    git(['init', '-q'], d);
    git(['checkout', '-q', '-b', 'work'], d);
    for (const [n, data] of Object.entries(files)) fs.writeFileSync(path.join(d, n), data);
    git(['add', '-A'], d);
    git(['-c', 'user.name=news-bot', '-c', 'user.email=news-bot@users.noreply.github.com', 'commit', '-q', '-m', message], d);
    git(['remote', 'add', 'origin', remote], d);
    git(['push', '-q', '--force', 'origin', 'HEAD:refs/heads/' + branch], d);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
}

const EMPTY = { v: 1, seen: [], last: {}, day: { k: '', n: 0 }, lastPostAt: 0, posts: [] };

export function loadState() {
  try {
    const raw = readFile('state', 'state.json');
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

export function saveState(s) {
  s.seen = s.seen.slice(-800);
  s.posts = s.posts.slice(-30);
  writeBranch('state', { 'state.json': JSON.stringify(s, null, 1) }, 'news-bot state');
}
