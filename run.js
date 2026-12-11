import fs from 'node:fs';
import path from 'node:path';
import { loadNews } from './feeds.js';
import { prepare, buildPost, downloadPhoto } from './text.js';
import { drawPicture, loadImage } from './render.js';
import { loadState, saveState, usesGit } from './store.js';
import { hostImage, sendWebhook, sendGraph } from './publish.js';
import { clock, norm } from './util.js';

const DEFAULTS = {
  pageName: 'My News Page', brandColor: '#0b5cad', template: 'bold', size: '1080x1080', logo: 'logo.jpg',
  logoPosition: 'tl', logoShape: 'square', logoSize: 20, labelMode: 'auto', fixedLabel: 'LATEST',
  hashtags: '', includeLink: true, details: 'comment', language: 'same', useArticlePhoto: true, hostImages: true,
  categories: { top: true, business: true, showbiz: true, tech: true, sports: true },
  topics: [], extraFeeds: [], labelRules: [],
  maxAgeHours: 4, maxPerDay: 12, minGapMinutes: 45, activeHours: [7, 23], timezone: 'Asia/Karachi', geminiModel: 'gemini-flash-latest',
};
const cfgPath = process.env.BOT_CONFIG || 'config.json';
const user = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const cfg = { ...DEFAULTS, ...user, categories: { ...DEFAULTS.categories, ...(user.categories || {}) } };

const out = [];
const say = (s = '') => { console.log(s); out.push(s); };
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'news';
const keysOf = (it) => [it.link || it.title, 'T:' + norm(it.title).slice(0, 90)];

function finish() {
  const f = process.env.GITHUB_STEP_SUMMARY;
  if (f) fs.appendFileSync(f, out.join('\n') + '\n');
}

async function main() {
  const force = /^true$/i.test(process.env.FORCE || '');
  const webhook = (process.env.WEBHOOK_URL || '').trim();
  const pageId = (process.env.FB_PAGE_ID || '').trim();
  const token = (process.env.FB_PAGE_TOKEN || '').trim();
  const dest = pageId && token ? 'graph' : /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost))/i.test(webhook) ? 'webhook' : 'preview';

  say(`## ${cfg.pageName} news bot`);
  say(`Sending to: **${dest === 'graph' ? 'Facebook Page directly' : dest === 'webhook' ? 'Make webhook' : 'nowhere yet (preview only: add the WEBHOOK_URL secret)'}**${force ? ' · forced run' : ''}`);

  const state = loadState();
  const before = JSON.stringify(state);
  const now = Date.now();

  if (dest !== 'preview' && !force) {
    const { day, hour } = clock(cfg.timezone);
    const [h0, h1] = cfg.activeHours || [0, 24];
    if (hour < h0 || hour >= h1) return say(`Outside posting hours (${h0}:00 to ${h1}:00, ${cfg.timezone}). Nothing to do.`);
    const n = state.day.k === day ? state.day.n : 0;
    if (n >= cfg.maxPerDay) return say(`Daily limit reached (${n} of ${cfg.maxPerDay}). Nothing to do.`);
    const gap = (now - state.lastPostAt) / 60000;
    if (gap < cfg.minGapMinutes) return say(`Last post was ${Math.round(gap)} minutes ago (minimum gap ${cfg.minGapMinutes}). Nothing to do.`);
  }

  const { items, health } = await loadNews(cfg);
  const okN = health.filter((h) => h.ok).length;
  say(`News sources working: **${okN} of ${health.length}** · ${items.length} headlines`);
  const bad = health.filter((h) => !h.ok);
  if (bad.length) say('Not working right now (skipped): ' + bad.map((h) => `${h.name} (${h.err})`).join(', '));
  if (!items.length) { process.exitCode = 1; return say('⚠ No news could be loaded from any source.'); }

  const seen = new Set(state.seen);
  const isSeen = (it) => keysOf(it).some((k) => seen.has(k));
  const maxAge = cfg.maxAgeHours * 3600e3;
  let pick;
  if (force) pick = items[0];
  else {
    const cand = items.filter((i) => !isSeen(i));
    cand.filter((i) => now - i.date > maxAge).forEach((i) => keysOf(i).forEach((k) => seen.add(k)));   // too old: skip for good
    const fresh = cand.filter((i) => now - i.date <= maxAge);
    fresh.sort((a, b) => ((state.last[a.label] || 0) - (state.last[b.label] || 0)) || b.date - a.date);  // rotate between news types
    pick = fresh[0];
  }
  state.seen = [...seen];
  if (!pick) {
    say('No fresh, unposted news right now.');
    if (JSON.stringify(state) !== before) saveState(state);
    return;
  }
  say(`### [${pick.label}] ${pick.title}`);
  say(`Source: ${pick.source} · ${pick.link}`);

  const prep = await prepare(pick, cfg, (m) => say('⚠ ' + m));
  say(`Article text found: ${prep.textLength} characters${prep.ai ? ' · description written by AI' : ''}`);
  const post = buildPost(pick, prep, cfg);

  let bg = null;
  if (cfg.useArticlePhoto) {
    const buf = await downloadPhoto(pick.image || prep.og);
    if (buf) { try { bg = await loadImage(buf); } catch { /* use gradient */ } }
    say(bg ? 'Photo: article photo' : 'Photo: none found, using the brand background');
  }
  let logo = null;
  try { logo = await loadImage(fs.readFileSync(cfg.logo)); } catch { say('⚠ Logo file not found: ' + cfg.logo); }
  const jpg = drawPicture(pick, cfg, bg, logo);

  fs.mkdirSync('out', { recursive: true });
  fs.writeFileSync('out/post.jpg', jpg);
  fs.writeFileSync('out/post.json', JSON.stringify({ title: pick.title, label: pick.label, source: pick.source, link: pick.link, caption: post.caption, comment: post.comment }, null, 2));

  let sent = false;
  try {
    if (dest === 'webhook') {
      const name = `${Date.now()}-${slug(pick.title)}.jpg`;
      let image_url = '';
      if (cfg.hostImages) {
        const h = await hostImage(name, jpg);
        image_url = h.url || '';
        if (h.note) say('⚠ ' + h.note);
      }
      const res = await sendWebhook(webhook, {
        title: pick.title, caption: post.caption, comment: post.comment, link: pick.link, source: pick.source,
        label: pick.label, filename: 'news.jpg', image_url, image_base64: jpg.toString('base64'), forced: force,
      });
      say('✅ ' + res);
      sent = true;
    } else if (dest === 'graph') {
      say('✅ ' + (await sendGraph(pageId, token, jpg, post.caption, post.comment)));
      sent = true;
    } else {
      say('Picture made (download it from the "last-post" file at the bottom of this page). Add the WEBHOOK_URL secret to start posting.');
      sent = true;
    }
  } catch (e) {
    process.exitCode = 1;
    say('❌ Could not send: ' + (e.message || e));
  }

  if (sent) {
    keysOf(pick).forEach((k) => seen.add(k));
    state.seen = [...seen];
    state.last[pick.label] = now;
    if (dest !== 'preview') {
      const { day } = clock(cfg.timezone);
      state.day = { k: day, n: (state.day.k === day ? state.day.n : 0) + 1 };
      state.lastPostAt = now;
    }
    state.posts.push({ t: new Date(now).toISOString(), title: pick.title, label: pick.label, source: pick.source, link: pick.link });
  }
  if (JSON.stringify(state) !== before) {
    try { saveState(state); say(usesGit ? 'State saved.' : 'State saved in .local/'); }
    catch (e) { process.exitCode = 1; say('❌ Could not save state (posts may repeat): ' + (e.message || e)); }
  }

  say('\n**Post text**\n```\n' + post.caption + '\n```');
  if (post.comment) say('**Details comment** (open the post and tap ⋯ → Pin on it)\n```\n' + post.comment + '\n```');
}

try { await main(); }
catch (e) { process.exitCode = 1; say('❌ ' + (e.stack || e)); }
finish();
