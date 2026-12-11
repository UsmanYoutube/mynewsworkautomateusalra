import { writeBranch, usesGit } from './store.js';
import { get, sleep } from './util.js';

const repo = process.env.GITHUB_REPOSITORY || '';
const rawBase = process.env.BOT_RAW_BASE || `https://raw.githubusercontent.com/${repo}/images`;

async function repoIsPrivate() {
  if (process.env.BOT_PRIVATE) return process.env.BOT_PRIVATE === '1';
  try {
    const r = await fetch('https://api.github.com/repos/' + repo, {
      headers: { authorization: 'Bearer ' + process.env.GITHUB_TOKEN, 'user-agent': 'news-bot' },
      signal: AbortSignal.timeout(15000),
    });
    const j = await r.json();
    return j.private === true;
  } catch {
    return false;
  }
}

/** Put the picture on the repo's "images" branch so Make/Facebook can download it from a normal link. */
export async function hostImage(name, buffer) {
  if (!usesGit) return { url: '', note: 'not running on GitHub, picture is not hosted' };
  if (await repoIsPrivate()) return { url: '', note: 'repository is private, so the picture link would not open for Make. Make the repository public to get image_url (image_base64 is still sent)' };
  writeBranch('images', { [name]: buffer }, 'news-bot picture');
  const url = `${rawBase}/${name}`;
  if (!process.env.BOT_RAW_BASE) {
    for (let i = 0; i < 10; i++) {                       // wait until GitHub serves it
      try { await get(url, { binary: true, timeout: 8000 }); return { url }; } catch { await sleep(2000); }
    }
    return { url, note: 'picture link was not reachable yet after 20 seconds' };
  }
  return { url };
}

export async function sendWebhook(webhook, payload) {
  const r = await fetch(webhook, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const body = (await r.text().catch(() => '')).slice(0, 200);
  if (!r.ok) throw new Error(`Make answered HTTP ${r.status} ${body}`.trim());
  return `Make answered HTTP ${r.status} ${body}`.trim();
}

/** Direct posting for people who already have a Page access token (optional). */
export async function sendGraph(pageId, token, buffer, caption, comment) {
  const fd = new FormData();
  fd.append('source', new Blob([buffer], { type: 'image/jpeg' }), 'news.jpg');
  fd.append('message', caption);
  fd.append('access_token', token);
  const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos`, { method: 'POST', body: fd, signal: AbortSignal.timeout(60000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || 'Facebook answered ' + r.status);
  let note = 'Posted to the Page';
  if (comment) {
    try {
      await sleep(2000);
      const c = new FormData();
      c.append('message', comment);
      c.append('access_token', token);
      const rc = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(j.post_id || j.id)}/comments`, { method: 'POST', body: c, signal: AbortSignal.timeout(30000) });
      const jc = await rc.json().catch(() => ({}));
      if (!rc.ok || jc.error) throw new Error(jc.error?.message || 'Facebook answered ' + rc.status);
      note += ' and added the details comment (tap ⋯ → Pin on it)';
    } catch (e) {
      note += ', but the details comment failed: ' + (e.message || e);
    }
  }
  return note;
}
