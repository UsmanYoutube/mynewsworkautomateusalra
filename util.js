import * as cheerio from 'cheerio';

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/** Download a URL. Returns text, or a Buffer when binary is true. Throws on HTTP errors and timeouts. */
export async function get(url, { timeout = 15000, binary = false, headers = {} } = {}) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeout);
  try {
    const r = await fetch(url, {
      signal: c.signal,
      redirect: 'follow',
      headers: { 'user-agent': UA, accept: '*/*', 'accept-language': 'en-US,en;q=0.8', ...headers },
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return binary ? Buffer.from(await r.arrayBuffer()) : await r.text();
  } finally {
    clearTimeout(t);
  }
}

/** Try the address directly first. If the site blocks the GitHub server, try two free relay services. */
export async function getText(url, opts = {}) {
  const enc = encodeURIComponent(url);
  const tries = [url];
  if (!process.env.BOT_NO_PROXY) {
    tries.push('https://api.allorigins.win/raw?url=' + enc, 'https://corsproxy.io/?' + enc);
  }
  let last;
  for (const u of tries) {
    try {
      const txt = await get(u, opts);
      if (txt && txt.length > 50) return txt;
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error('empty response');
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** HTML to plain text, with entities decoded. */
export function strip(html) {
  if (!html) return '';
  const $ = cheerio.load('<div>' + String(html) + '</div>', null, false);
  return $('div').text().replace(/\s+/g, ' ').trim();
}

export const norm = (t) =>
  String(t || '')
    .toLowerCase()
    .replace(/[^a-z0-9؀-ۿ]+/g, ' ')
    .trim();

export function cut(s, n) {
  if (s.length <= n) return s;
  return s.slice(0, n).replace(/\s+\S*$/, '') + '…';
}

export function validDate(d) {
  const x = new Date(d);
  return isNaN(x) ? new Date() : x;
}

/** Current day and hour in the page's time zone. */
export function clock(tz, now = new Date()) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export const log = (...a) => console.log(...a);
