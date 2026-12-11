import { XMLParser } from 'fast-xml-parser';
import * as cheerio from 'cheerio';
import { getText, strip, norm, validDate } from './util.js';

/** Built-in news sources. Each type can be switched on or off in config.json. */
export const CATS = {
  top: { label: 'LATEST', feeds: [
    ['Dawn', 'https://www.dawn.com/feeds/home'],
    ['Dawn Pakistan', 'https://www.dawn.com/feeds/pakistan'],
    ['Express Tribune', 'https://tribune.com.pk/feed/home'],
    ['ARY News', 'https://arynews.tv/feed/'],
  ] },
  business: { label: 'BUSINESS', feeds: [
    ['Business Recorder', 'https://www.brecorder.com/feeds/latest-news'],
    ['Dawn Business', 'https://www.dawn.com/feeds/business'],
  ] },
  showbiz: { label: 'SHOWBIZ', feeds: [['PakShowbiz', 'https://www.pakshowbiz.com/feed/']] },
  tech: { label: 'TECH', feeds: [
    ['ProPakistani', 'https://propakistani.pk/feed/'],
    ['TechJuice', 'https://www.techjuice.pk/feed/'],
  ] },
  sports: { label: 'SPORTS', feeds: [
    ['Dawn Sport', 'https://www.dawn.com/feeds/sport'],
    ['Express Tribune Sports', 'https://tribune.com.pk/sports/feed/'],
  ] },
};

const GNEWS = process.env.GNEWS_BASE || 'https://news.google.com/rss/search';

export function buildJobs(cfg) {
  const jobs = [];
  for (const [k, c] of Object.entries(CATS)) {
    if (cfg.categories?.[k]) c.feeds.forEach(([name, url]) => jobs.push({ name, url, label: c.label }));
  }
  for (const f of cfg.extraFeeds || []) {
    const url = typeof f === 'string' ? f : f.url;
    if (!/^https?:\/\//i.test(url || '')) continue;
    jobs.push({ name: f.name || new URL(url).hostname.replace(/^www\./, ''), url, label: (f.label || 'LATEST').toUpperCase() });
  }
  for (const t of cfg.topics || []) {
    if (!t.query) continue;
    const label = String(t.label || t.query).toUpperCase().slice(0, 22);
    jobs.push({
      name: 'Google News', g: true, label,
      url: `${GNEWS}?q=${encodeURIComponent(t.query + ' when:2d')}&hl=en-PK&gl=PK&ceid=PK:en`,
    });
  }
  return jobs;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ['item', 'entry'].includes(name),
});

const text = (v) => {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object') return text(v['#text']);
  return String(v);
};
const attr = (v, a) => (Array.isArray(v) ? attr(v[0], a) : v && typeof v === 'object' ? v['@_' + a] || '' : '');

const cleanDesc = (t) =>
  t.replace(/The post .{0,300}? appeared first on .*$/i, '').replace(/\[…\]|\[&#8230;\]/g, '').replace(/\s+/g, ' ').trim();

export function parseFeed(xml, g) {
  const doc = parser.parse(xml);
  const list = doc?.rss?.channel?.item || doc?.feed?.entry || doc?.['rdf:RDF']?.item || [];
  return list.map((n) => {
    let link = text(n.link).trim();
    if (!link && n.link) {
      const l = Array.isArray(n.link) ? n.link.find((x) => x['@_rel'] === 'alternate') || n.link[0] : n.link;
      link = (l && l['@_href']) || '';
    }
    const html = text(n['content:encoded']) || text(n.description) || text(n.summary) || text(n.content);
    let image = attr(n['media:content'], 'url') || attr(n['media:thumbnail'], 'url');
    if (!image && n.enclosure && /image/.test(attr(n.enclosure, 'type'))) image = attr(n.enclosure, 'url');
    if (!image) {
      const m = /<img[^>]+src=["']([^"']+)["']/i.exec(html);
      if (m) image = cheerio.load('<a href="' + m[1] + '"></a>')('a').attr('href') || '';
    }
    const date = validDate(text(n.pubDate) || text(n.published) || text(n.updated) || text(n['dc:date']));
    let title = strip(text(n.title)), source = '', related = [], desc = '';
    if (g) {
      source = text(n.source).trim();
      if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3)).trim();
      const $ = cheerio.load(html);
      related = $('li').map((_, li) => ({ t: $(li).find('a').first().text().trim(), s: $(li).find('font').first().text().trim() })).get()
        .filter((r) => r.t && norm(r.t) !== norm(title)).slice(0, 6);
      image = '';
    } else {
      desc = cleanDesc(strip(html));
    }
    return { title, link, image, date, desc, source, related };
  });
}

/** Load all sources (a few at a time), label, de-duplicate and sort. Returns the items and a health report. */
export async function loadNews(cfg) {
  const jobs = buildJobs(cfg);
  const results = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      const j = jobs[i];
      try {
        const xml = await getText(j.url, { timeout: 15000 });
        results[i] = { ok: true, items: parseFeed(xml, j.g) };
      } catch (e) {
        results[i] = { ok: false, err: String(e.message || e) };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, jobs.length) }, worker));

  const rules = (cfg.labelRules || []).map((r) => ({ re: new RegExp(r.match, 'i'), label: String(r.label).toUpperCase() }));
  let all = [];
  const health = [];
  results.forEach((r, i) => {
    const j = jobs[i];
    health.push({ name: j.name, url: j.url, ok: r.ok, count: r.ok ? r.items.length : 0, err: r.err });
    if (!r.ok) return;
    for (const it of r.items.slice(0, 12)) {
      if (!it.title || it.title.length < 15) continue;
      let label = j.label;
      if (!j.g) {
        const rule = rules.find((x) => x.re.test(it.title));
        if (rule) label = rule.label;
      }
      all.push({ ...it, source: j.g ? it.source || 'Google News' : j.name, label, g: !!j.g });
    }
  });
  all.sort((a, b) => (a.g ? 1 : 0) - (b.g ? 1 : 0));      // regular sources first, so a story keeps its photo
  const dup = new Set();
  all = all.filter((i) => { const k = norm(i.title); if (dup.has(k)) return false; dup.add(k); return true; });
  all.sort((a, b) => b.date - a.date);
  return { items: all.slice(0, 80), health };
}
