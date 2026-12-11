import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
GlobalFonts.registerFromPath(path.join(ROOT, 'Poppins-ExtraBold.ttf'), 'DPBold');
GlobalFonts.registerFromPath(path.join(ROOT, 'Poppins-Medium.ttf'), 'DPMedium');
GlobalFonts.registerFromPath(path.join(ROOT, 'NotoNastaliqUrdu-Bold.ttf'), 'DPUrdu');

export { loadImage };

function cover(c, img, x, y, w, h) {
  const r = Math.max(w / img.width, h / img.height);
  const iw = w / r, ih = h / r;
  c.drawImage(img, (img.width - iw) / 2, (img.height - ih) / 2, iw, ih, x, y, w, h);
}
function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function shade(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = a < 0 ? 0 : 255, p = Math.abs(a);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return `rgb(${r},${g},${b})`;
}
function wrap(c, text, maxW) {
  const lines = []; let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? line + ' ' + w : w;
    if (c.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
function fit(c, text, fam, maxW, maxH, max, min, lh, maxLines) {
  for (let s = max; s >= min; s -= 2) {
    c.font = `${s}px ${fam}`;
    const L = wrap(c, text, maxW);
    if (L.length <= maxLines && L.length * s * lh <= maxH) return { s, L };
  }
  c.font = `${min}px ${fam}`;
  let L = wrap(c, text, maxW);
  if (L.length > maxLines) { L = L.slice(0, maxLines); L[maxLines - 1] = L[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
  return { s: min, L };
}
function trunc(c, t, max) {
  if (c.measureText(t).width <= max) return t;
  let s = t;
  while (s.length > 1 && c.measureText(s + '…').width > max) s = s.slice(0, -1);
  return s + '…';
}
function fallbackBg(c, W, H, brand) {
  const g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, shade(brand, -0.05)); g.addColorStop(1, '#07101f');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.save(); c.globalAlpha = 0.07; c.strokeStyle = '#fff'; c.lineWidth = 2;
  for (let i = -H; i < W; i += 48) { c.beginPath(); c.moveTo(i, H); c.lineTo(i + H, 0); c.stroke(); }
  c.restore();
}
function drawLines(c, lines, s, lh, x, y, align, rtl) {
  c.textAlign = align; c.textBaseline = 'middle'; c.direction = rtl ? 'rtl' : 'ltr'; c.fillStyle = '#fff';
  c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = s * 0.35; c.shadowOffsetY = 2;
  lines.forEach((l, i) => c.fillText(l, x, y + (i + 0.5) * s * lh));
  c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
}
function pill(c, W, x, y, align, text, brand) {
  const t = (text || '').trim().toUpperCase();
  if (!t) return;
  const fs = Math.round(W * 0.03);
  c.font = `${fs}px DPBold`; c.direction = 'ltr';
  const tw = c.measureText(t).width, ph = Math.round(fs * 1.9), pw = Math.round(tw + fs * 1.6);
  const px = align === 'left' ? x : align === 'right' ? x - pw : x - pw / 2;
  c.fillStyle = brand; rr(c, px, y, pw, ph, Math.round(ph * 0.22)); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; c.stroke();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, px + pw / 2, y + ph / 2 + 1);
}
function drawLogo(c, W, cfg, logo) {
  const size = Math.round((W * (cfg.logoSize || 20)) / 100), m = Math.round(W * 0.05);
  const orig = cfg.logoShape === 'original';
  let w = size, h = size;
  if (logo && orig) { const a = logo.width / logo.height; w = Math.min(Math.round(size * 2.4), Math.round(size * a)); h = Math.round(w / a); }
  let x = m;
  if (cfg.logoPosition === 'tr') x = W - m - w; else if (cfg.logoPosition === 'tc') x = Math.round((W - w) / 2);
  const y = m;
  c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = W * 0.015;
  if (logo && orig) { c.drawImage(logo, x, y, w, h); c.restore(); return; }
  const ring = Math.max(3, Math.round(W * 0.005)), circle = cfg.logoShape === 'circle';
  const p = (ins) => {
    if (circle) { c.beginPath(); c.arc(x + size / 2, y + size / 2, size / 2 - ins, 0, Math.PI * 2); }
    else rr(c, x + ins, y + ins, size - ins * 2, size - ins * 2, Math.max(4, size * 0.2 - ins));
  };
  c.fillStyle = '#fff'; p(0); c.fill(); c.shadowColor = 'transparent';
  c.save(); p(ring); c.clip();
  if (logo) cover(c, logo, x, y, size, size);
  else {
    c.fillStyle = cfg.brandColor; c.fillRect(x, y, size, size); c.fillStyle = '#fff';
    c.font = `${Math.round(size * 0.5)}px DPBold`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'ltr';
    c.fillText((cfg.pageName || 'N').trim().charAt(0).toUpperCase(), x + size / 2, y + size / 2 + 2);
  }
  c.restore(); c.restore();
}
function footer(c, W, H, footH, it, cfg) {
  c.direction = 'ltr'; c.textBaseline = 'middle'; c.shadowColor = 'transparent';
  const y = H - footH / 2 - Math.round(H * 0.006);
  c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(W * 0.07, H - footH); c.lineTo(W * 0.93, H - footH); c.stroke();
  const fs = Math.round(W * 0.027);
  c.font = `${fs}px DPBold`; c.fillStyle = '#fff'; c.textAlign = 'left';
  c.fillText(trunc(c, cfg.pageName || '', W * 0.4), W * 0.07, y);
  const date = it.date ? new Date(it.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: cfg.timezone }) : '';
  const right = [it.source, date].filter(Boolean).join('  •  ');
  c.font = `${Math.round(fs * 0.82)}px DPMedium`; c.fillStyle = 'rgba(255,255,255,.78)'; c.textAlign = 'right';
  c.fillText(trunc(c, right, W * 0.46), W * 0.93, y);
}

/** Draw the news picture and return it as a JPEG buffer. */
export function drawPicture(it, cfg, bg, logo) {
  const [W, H] = String(cfg.size || '1080x1080').split('x').map(Number);
  const cv = createCanvas(W, H);
  const c = cv.getContext('2d');
  const brand = cfg.brandColor || '#0b5cad';
  const title = it.title || '';
  const tag = cfg.labelMode === 'fixed' ? cfg.fixedLabel : it.label || cfg.fixedLabel;
  const rtl = /[؀-ۿ]/.test(title);
  const fam = rtl ? 'DPUrdu' : 'DPBold';
  const lh = rtl ? 1.85 : 1.2;
  const pad = Math.round(W * 0.07), footH = Math.round(H * 0.1), PH = Math.round(W * 0.03 * 1.9), gap = Math.round(W * 0.025);
  const T = cfg.template || 'bold';
  const photoH = T === 'card' ? Math.round(H * 0.58) : H;
  c.fillStyle = '#07101f'; c.fillRect(0, 0, W, H);
  if (bg) cover(c, bg, 0, 0, W, photoH); else fallbackBg(c, W, photoH, brand);
  const maxW = W - pad * 2;
  const align = T === 'center' ? 'center' : rtl ? 'right' : 'left';
  const x = align === 'center' ? W / 2 : align === 'right' ? W - pad : pad;
  const topShade = () => {
    const g = c.createLinearGradient(0, 0, 0, H * 0.25);
    g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H * 0.25);
  };
  if (T === 'bold') {
    const g = c.createLinearGradient(0, H * 0.25, 0, H);
    g.addColorStop(0, 'rgba(4,10,22,0)'); g.addColorStop(0.55, 'rgba(4,10,22,.82)'); g.addColorStop(1, 'rgba(4,10,22,.97)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    topShade(); drawLogo(c, W, cfg, logo);
    const f = fit(c, title, fam, maxW, H * 0.38, Math.round(W * 0.075), Math.round(W * 0.04), lh, 6);
    const bh = f.L.length * f.s * lh;
    const yTop = H - footH - Math.round(pad * 0.45) - bh;
    pill(c, W, x, yTop - PH - gap, align, tag, brand);
    c.font = `${f.s}px ${fam}`; drawLines(c, f.L, f.s, lh, x, yTop, align, rtl);
  } else if (T === 'card') {
    topShade(); drawLogo(c, W, cfg, logo);
    c.fillStyle = '#07101f'; c.fillRect(0, photoH, W, H - photoH);
    c.fillStyle = brand; c.fillRect(0, photoH, W, Math.round(H * 0.008));
    pill(c, W, x, photoH - PH / 2, align, tag, brand);
    const topY = photoH + PH / 2 + Math.round(W * 0.03);
    const maxH = H - footH - topY - Math.round(H * 0.02);
    const f = fit(c, title, fam, maxW, maxH, Math.round(W * 0.065), Math.round(W * 0.034), lh, 6);
    const bh = f.L.length * f.s * lh;
    c.font = `${f.s}px ${fam}`; drawLines(c, f.L, f.s, lh, x, topY + Math.max(0, (maxH - bh) / 2), align, rtl);
  } else {
    c.fillStyle = 'rgba(6,12,26,.66)'; c.fillRect(0, 0, W, H);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, shade(brand, 0).replace('rgb', 'rgba').replace(')', ',.35)')); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    drawLogo(c, W, cfg, logo);
    const f = fit(c, title, fam, maxW, H * 0.46, Math.round(W * 0.08), Math.round(W * 0.04), lh, 7);
    const bh = f.L.length * f.s * lh;
    const yTop = H / 2 - bh / 2 + (PH + gap) / 2;
    pill(c, W, x, yTop - PH - gap, align, tag, brand);
    c.font = `${f.s}px ${fam}`; drawLines(c, f.L, f.s, lh, x, yTop, align, rtl);
  }
  footer(c, W, H, footH, it, cfg);
  const sh = Math.round(H * 0.012);
  const sg = c.createLinearGradient(0, 0, W, 0);
  sg.addColorStop(0, brand); sg.addColorStop(1, '#34d399');
  c.fillStyle = sg; c.fillRect(0, H - sh, W, sh);
  return cv.toBuffer('image/jpeg', 92);
}
