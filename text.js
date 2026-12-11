import * as cheerio from 'cheerio';
import { getText, get, norm, cut } from './util.js';

const BAD = /^(also read|read more|read also|follow us|subscribe|click here|related|advertisement|sign up|download the|join our|share this|tags?:)|all rights reserved|whatsapp channel|copyright/i;

export const sentences = (t) =>
  String(t || '').replace(/\s+/g, ' ').split(/(?<=[.!?۔؟])\s+/).map((s) => s.trim()).filter((s) => s.length > 25 && !BAD.test(s));

/** Open the article page and pull out the paragraphs and the main photo address. */
export async function fetchArticle(link) {
  try {
    const html = await getText(link, { timeout: 15000 });
    const $ = cheerio.load(html);
    const og = $('meta[property="og:image"]').attr('content') || $('meta[name="twitter:image"]').attr('content') || '';
    $('script,style,nav,footer,aside,header,form,noscript,iframe,figure,.related,.social,.share,.comments,.newsletter,.advert').remove();
    let root = $('article').first();
    if (!root.length) root = $('[itemprop=articleBody]').first();
    if (!root.length) root = $('.story__content,.entry-content,.post-content,.article-content,.td-post-content,.story-content,.detail-content').first();
    if (!root.length) root = $('body');
    const ps = root.find('p').map((_, p) => $(p).text().replace(/\s+/g, ' ').trim()).get().filter((t) => t.length >= 60 && !BAD.test(t));
    return { text: [...new Set(ps)].join(' '), og };
  } catch {
    return { text: '', og: '' };
  }
}

/** Optional: rewrite the description in the page's own words with Google Gemini (key is a GitHub secret). */
async function aiWrite(it, text, cfg, key) {
  const lang = { same: 'the same language as the article', en: 'English', ur: 'Urdu (اردو script)', rur: 'Roman Urdu (Urdu written in English letters)' }[cfg.language] || 'English';
  const prompt =
    `You are the editor of a Facebook news page called "${cfg.pageName}". Using ONLY the facts in the article text below (never invent facts, names, numbers or quotes), write in ${lang}. ` +
    'Reply with JSON exactly like {"description":"2 to 3 short engaging sentences for the post text","details":["5 to 8 short bullet points with the key facts, one sentence each"]}.\n\n' +
    `Headline: ${it.title}\nSource: ${it.source || ''}\n\nArticle text:\n${text.slice(0, 7000)}`;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.geminiModel || 'gemini-flash-latest')}:generateContent`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.4 } }),
    signal: AbortSignal.timeout(40000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || 'AI answered ' + r.status);
  const parts = j.candidates?.[0]?.content?.parts;
  if (!parts) throw new Error('AI gave no text');
  const o = JSON.parse(parts.map((p) => p.text || '').join('').replace(/^\s*```(?:json)?|```\s*$/g, '').trim());
  return {
    description: String(o.description || '').trim(),
    bullets: (Array.isArray(o.details) ? o.details : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 8),
  };
}

/** Collect article text, then write the description and the detail points. */
export async function prepare(it, cfg, warn) {
  let text = it.desc || '';
  let og = '';
  if (it.link && !/news\.google\.com/.test(it.link)) {
    const a = await fetchArticle(it.link);
    og = a.og;
    if (a.text.length > text.length) text = a.text;
  }
  const prep = { description: '', bullets: [], related: it.related || [], ai: false, og, textLength: text.length };
  const key = process.env.GEMINI_API_KEY;
  if (key && text.length > 200) {
    try {
      const a = await aiWrite(it, text, cfg, key);
      if (a.description || a.bullets.length) return Object.assign(prep, a, { ai: true });
    } catch (e) {
      warn?.('AI description failed (' + (e.message || e) + '). Used a plain summary instead.');
    }
  }
  const sents = sentences(text).filter((s) => norm(s) !== norm(it.title));
  prep.description = cut(sents.slice(0, 2).join(' '), 340);
  let total = 0;
  prep.bullets = sents.slice(2, 10).map((s) => cut(s, 300)).filter((s) => (total += s.length) < 1400);
  return prep;
}

/** Final texts: the post text (caption) and the details comment. */
export function buildPost(it, prep, cfg) {
  const src = [it.source ? '📰 Source: ' + it.source : '', cfg.includeLink && it.link ? '🔗 ' + it.link : ''].filter(Boolean).join('\n');
  const lines = prep.bullets.length
    ? prep.bullets.map((b) => '▪ ' + b)
    : prep.related.length
      ? ['More coverage:'].concat(prep.related.map((r) => '▪ ' + r.t + (r.s ? ' (' + r.s + ')' : '')))
      : [];
  const details = lines.join('\n');
  const tail = [(cfg.hashtags || '').trim(), cfg.pageName ? 'Follow ' + cfg.pageName + ' for more updates.' : ''];
  let caption, comment = '';
  if (cfg.details === 'caption') caption = [it.title, prep.description, details && '📋 Details:\n' + details, src].concat(tail);
  else caption = [it.title, prep.description, src + (cfg.details === 'comment' ? '\n👇 Full details in the first comment' : '')].concat(tail);
  if (cfg.details === 'comment') {
    comment = ['📋 Full details', details, src || (it.source ? '📰 Source: ' + it.source : '')].filter(Boolean).join('\n\n');
  }
  return { caption: caption.filter(Boolean).join('\n\n'), comment };
}

export async function downloadPhoto(url) {
  if (!url) return null;
  if (url.startsWith('//')) url = 'https:' + url;
  const tries = [url];
  if (!process.env.BOT_NO_PROXY) tries.push('https://images.weserv.nl/?url=' + encodeURIComponent(url.replace(/^https?:\/\//, '')) + '&w=1400&output=jpg&q=85');
  for (const u of tries) {
    try {
      const b = await get(u, { binary: true, timeout: 20000 });
      if (b.length > 3000) return b;
    } catch { /* try next */ }
  }
  return null;
}
