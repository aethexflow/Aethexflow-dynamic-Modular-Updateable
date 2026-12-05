import { strToU8, zip } from './vendor/fflate.mjs';
import { formats } from './media.mjs';

function srtTime(milliseconds) {
  const ms = Math.max(0, Math.round(milliseconds));
  const part = (value, length = 2) => String(value).padStart(length, '0');
  return `${part(Math.floor(ms / 3600000))}:${part(Math.floor(ms / 60000) % 60)}:${part(Math.floor(ms / 1000) % 60)},${part(ms % 1000, 3)}`;
}

export function formatCaptions(cues) {
  return cues.map((cue, i) => `${i + 1}\r\n${srtTime(cue.start * 1000)} --> ${srtTime(cue.end * 1000)}\r\n${cue.text.trim().replace(/\r?\n/g, '\r\n')}\r\n`).join('\r\n');
}

function toSeconds(stamp) {
  const [hours, minutes, seconds, milliseconds] = stamp.split(/[:,.]/).map(Number);
  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

export function parseCaptions(input) {
  const blocks = input.replace(/^\uFEFF/, '').trim().split(/\r?\n[ \t]*\r?\n/);
  return blocks.map((block, index) => {
    const lines = block.split(/\r?\n/);
    if (/^\d+$/.test(lines[0].trim())) lines.shift();
    const timing = lines.shift()?.match(/^\s*(\d{2,}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2,}:\d{2}:\d{2}[,.]\d{3})(?:\s+.*)?\s*$/);
    const text = lines.join('\n').replace(/<[^>]+>/g, '').trim();
    if (!timing || !text) throw new Error(`Caption block ${index + 1} has invalid SRT timing or text.`);
    const start = toSeconds(timing[1]);
    const end = toSeconds(timing[2]);
    if (end <= start) throw new Error(`Caption block ${index + 1} ends before it starts.`);
    return { start, end, text };
  });
}

const escapeHtml = value => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

function reviewPage(edit, file, extension) {
  const title = escapeHtml(edit.name);
  const note = escapeHtml(edit.copy);
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Clip Review</title>
<style>*,*::before{box-sizing:border-box}body{margin:0;background:#15151d;color:#fafafd;font:16px system-ui;margin:auto;width:min(760px,100%);padding:28px 16px}p{line-height:1.55}h1{font-size:clamp(2.3rem,7vw,3.9rem);letter-spacing:-.06em;line-height:1.02;margin:.4em 0}video{display:block;width:100%;max-height:70vh;background:#000;border-radius:12px;margin:24px 0}a{color:#ffc0ce}nav{display:flex;flex-wrap:wrap;gap:14px}.note{white-space:pre-wrap;overflow-wrap:anywhere}small{color:#ff9ab0;font-weight:700;letter-spacing:.08em}</style>
<main><small>AETHEXFLOW / CLIP REVIEW</small><h1>${title}</h1><p>${formats[edit.format].label} · ${(edit.end - edit.start).toFixed(1)} seconds · ${extension.toUpperCase()}</p>
<video controls playsinline preload="metadata" poster="cover.jpg" src="${file}" aria-label="Launch clip"></video>
<nav aria-label="Package files"><a href="${file}" download>Video</a><a href="cover.jpg" download>Cover</a>${edit.cues.length ? '<a href="captions.srt" download>Captions</a>' : ''}${edit.copy ? '<a href="posting-copy.txt" download>Posting copy</a>' : ''}</nav>
${note ? `<h2>Posting copy</h2><p class="note">${note}</p>` : ''}</main></html>`;
}

export async function makePackage(edit, movie, cover, signal) {
  const extension = movie.type === 'video/mp4' ? 'mp4' : 'webm';
  const filename = `launch-clip.${extension}`;
  const files = {
    [filename]: [new Uint8Array(await movie.arrayBuffer()), { level: 0 }],
    'cover.jpg': [new Uint8Array(await cover.arrayBuffer()), { level: 0 }],
    'review.html': strToU8(reviewPage(edit, filename, extension)),
  };
  if (edit.cues.length) files['captions.srt'] = strToU8(formatCaptions(edit.cues));
  if (edit.copy) files['posting-copy.txt'] = strToU8(edit.copy + '\r\n');
  signal.throwIfAborted();

  return new Promise((resolve, reject) => {
    function abort() { cancelZip(); reject(signal.reason); }
    const cancelZip = zip(files, (error, output) => {
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve({ blob: new Blob([output], { type: 'application/zip' }), extension });
    });
    signal.addEventListener('abort', abort, { once: true });
  });
}
