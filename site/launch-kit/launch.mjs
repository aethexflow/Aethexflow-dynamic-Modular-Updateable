import { clamp, drawFrame, exportVideo, formats, openSource, releaseSource } from './media.mjs';
import { makePackage, parseCaptions } from './bundle.mjs';

const byId = id => document.getElementById(id);
const ui = Object.fromEntries([
  'source-file', 'load-demo', 'draft-file', 'status', 'frame', 'preview', 'empty', 'safe-area', 'guides', 'play', 'seek', 'time',
  'source-label', 'cut-controls', 'in', 'out', 'fit', 'position-row', 'position', 'audio', 'subtitle-file',
  'hook', 'captions', 'add-caption', 'project-name', 'copy', 'export', 'cancel', 'download-again', 'progress', 'export-detail',
].map(id => [id, byId(id)]));
const formatButtons = [...document.querySelectorAll('[data-format][type="button"]')];
const sample = new URL('./sample.mp4', import.meta.url);
const commandParameters = new URLSearchParams(window.location.search);
const commandFormat = commandParameters.get('format');
const commandSeconds = Number(commandParameters.get('seconds'));
const commandTitle = commandParameters.get('title')?.slice(0, 65) || '';
const summary = 'Video files stay in this tab. Export takes roughly as long as the selected clip.';
let source;
let sourceUrl;
let fromFile = false;
let usingDemo = false;
let format = 'portrait';
let cues = [];
let loadJob;
let exportJob;
let bundleUrl;
let animation = 0;
let previewVersion = 0;
let previewEnd = 0;

function announce(text, kind = 'notice') {
  ui.status.textContent = text;
  ui.status.dataset.kind = kind;
}

function clearDownload() {
  if (bundleUrl) URL.revokeObjectURL(bundleUrl);
  bundleUrl = undefined;
  ui['download-again'].hidden = true;
  ui['download-again'].removeAttribute('href');
  if (!exportJob) ui['export-detail'].textContent = summary;
}

function refreshControls() {
  const exporting = Boolean(exportJob);
  const busy = Boolean(loadJob) || exporting;
  ui['cut-controls'].disabled = !source || busy;
  ui.play.disabled = !source || busy;
  ui.seek.disabled = !source || busy;
  ui.export.disabled = !source || busy;
  ui['load-demo'].disabled = exporting;
  ui['source-file'].disabled = exporting;
  ui['draft-file'].disabled = exporting || Boolean(loadJob);
  ui['subtitle-file'].disabled = exporting;
  ui.hook.disabled = exporting;
  ui['project-name'].disabled = exporting;
  ui.copy.disabled = exporting;
  ui['add-caption'].disabled = exporting;
  ui.position.disabled = ui.fit.value === 'fit';
  ui['position-row'].hidden = ui.fit.value === 'fit';
  ui.cancel.hidden = !exporting;
  for (const control of ui.captions.querySelectorAll('input, textarea, button')) control.disabled = exporting;
  for (const button of formatButtons) button.disabled = exporting;
}

function currentEdit() {
  return {
    format,
    start: ui.in.valueAsNumber,
    end: ui.out.valueAsNumber,
    fit: ui.fit.value,
    position: Number(ui.position.value),
    audio: ui.audio.checked,
    hook: ui.hook.value.trim(),
    cues: cues.filter(cue => cue.text.trim() && Number.isFinite(cue.start) && cue.end > cue.start).sort((a, b) => a.start - b.start),
    name: ui['project-name'].value.trim() || 'Untitled launch',
    copy: ui.copy.value.trim(),
  };
}

function sLabel(seconds) {
  const value = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
}

function drawPreview() {
  if (!source) return;
  const edit = currentEdit();
  const cutLength = Math.max(0, edit.end - edit.start);
  const moment = clamp(source.currentTime - edit.start, 0, cutLength);
  drawFrame(ui.preview, source, moment, edit);
  ui.seek.max = cutLength;
  ui.seek.value = moment;
  ui.time.textContent = sLabel(moment) + ' / ' + sLabel(cutLength);
}

function pause() {
  previewVersion += 1;
  source?.pause();
  cancelAnimationFrame(animation);
  ui.play.textContent = 'Play clip';
}

function previewTick() {
  if (!source || source.paused) return;
  if (source.currentTime >= previewEnd || source.ended) {
    pause();
    drawPreview();
    return;
  }
  drawPreview();
  animation = requestAnimationFrame(previewTick);
}

function selectFormat(next) {
  format = next;
  ui.frame.dataset.format = next;
  const { width, height } = formats[next];
  ui.preview.width = width;
  ui.preview.height = height;
  formatButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.format === next)));
  drawPreview();
}

function renderCaptions() {
  ui.captions.replaceChildren(...cues.map((cue, index) => {
    const row = document.createElement('div');
    row.className = 'caption-row';
    function field(label, value, key, inputType) {
      const wrapper = document.createElement('label');
      wrapper.textContent = label;
      const input = document.createElement(key === 'text' ? 'textarea' : 'input');
      input.setAttribute('aria-label', `Caption ${index + 1} ${label.toLowerCase()}`);
      if (key === 'text') {
        input.rows = 1;
        input.placeholder = 'Caption text';
      } else {
        input.type = inputType;
        input.min = '0';
        input.step = '0.001';
      }
      input.value = value;
      input.addEventListener('input', () => {
        cue[key] = inputType === 'number' ? input.valueAsNumber : input.value;
        clearDownload();
        drawPreview();
      });
      wrapper.append(input);
      return wrapper;
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove caption ${index + 1}`);
    remove.addEventListener('click', () => {
      cues = cues.filter(item => item !== cue);
      clearDownload();
      renderCaptions();
      const next = ui.captions.children[Math.min(index, cues.length - 1)];
      (next?.querySelector('button') ?? ui['add-caption']).focus();
      drawPreview();
    });
    row.append(field('Start (s)', cue.start, 'start', 'number'), field('End (s)', cue.end, 'end', 'number'),
      field('Text', cue.text, 'text', 'text'), remove);
    return row;
  }));
  refreshControls();
}

function resetCreative(nextName) {
  cues = [];
  ui.hook.value = '';
  ui.copy.value = '';
  ui['project-name'].value = nextName;
  ui.fit.value = 'fill';
  ui.position.value = '50';
  ui.audio.checked = true;
}

async function loadVideo(file, demo = false) {
  if ((!file && !demo) || exportJob) return;
  const job = new AbortController();
  loadJob?.abort();
  loadJob = job;
  pause();
  const url = demo ? sample.href : URL.createObjectURL(file);
  announce('Opening the video…');
  refreshControls();
  try {
    const next = await openSource(url, job.signal);
    if (job.signal.aborted) {
      releaseSource(next);
      if (!demo) URL.revokeObjectURL(url);
      return;
    }
    releaseSource(source);
    if (fromFile && sourceUrl) URL.revokeObjectURL(sourceUrl);
    source = next;
    sourceUrl = url;
    fromFile = !demo;

    const name = file?.name ?? 'Coffee product launch · sample';
    if (demo || usingDemo) resetCreative(demo ? 'First Pour · Coffee Launch' : name.replace(/\.[^.]+$/, '').slice(0, 80));
    else if (!ui['project-name'].value.trim()) ui['project-name'].value = name.replace(/\.[^.]+$/, '').slice(0, 80);
    usingDemo = demo;
    ui['source-label'].textContent = name;
    ui.empty.hidden = true;
    ui['safe-area'].hidden = !ui.guides.checked;
    ui.in.max = String(source.duration);
    ui.out.max = String(source.duration);
    ui.in.value = '0';
    ui.out.value = String(Math.min(Math.floor(source.duration * 1000) / 1000, commandSeconds > 0 ? commandSeconds : 12));
    if (demo) {
      ui.hook.value = 'A better start to your morning';
      ui.copy.value = 'Meet First Pour, a new espresso roast for slow mornings.\nSave this for your next coffee break.\n#FirstPour #Coffee';
      cues = [
        { start: 0.35, end: 3.4, text: 'A small moment for a better morning.' },
        { start: 3.4, end: Math.min(7.6, Number(ui.out.value)), text: 'Make every first pour count.' },
      ].filter(cue => cue.end > cue.start);
      cues = cues.flatMap(cue => {
        const end = Math.min(cue.end, Number(ui.out.value));
        return cue.start < end ? [{ ...cue, end }] : [];
      });
      selectFormat(Object.hasOwn(formats, commandFormat) ? commandFormat : 'portrait');
    }
    if (commandTitle && (demo || !ui.hook.value.trim())) ui.hook.value = commandTitle;
    clearDownload();
    renderCaptions();
    drawPreview();
    announce(demo ? 'Sample ready. Try another aspect ratio or edit the caption and watch it change.' : 'Video ready. Choose the range and add your captions.', 'done');
    if (demo) byId('workbench').scrollIntoView({ block: 'start' });
  } catch (error) {
    if (!demo) URL.revokeObjectURL(url);
    if (!job.signal.aborted) announce(error.message || 'Could not open the video.', 'error');
  } finally {
    if (loadJob === job) { loadJob = undefined; refreshControls(); }
  }
}

function normalizeCut() {
  if (!source) return;
  pause();
  const end = clamp(Number(ui.out.value) || source.duration, 0.1, source.duration);
  const start = clamp(Number(ui.in.value) || 0, 0, Math.max(0, end - 0.1));
  ui.in.value = String(Number(start.toFixed(3)));
  ui.out.value = String(Math.floor(end * 1000) / 1000);
  source.currentTime = start;
  source.addEventListener('seeked', drawPreview, { once: true });
  drawPreview();
}

ui['source-file'].addEventListener('change', event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  void loadVideo(file);
});
ui['load-demo'].addEventListener('click', () => void loadVideo(undefined, true));
ui['subtitle-file'].addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || exportJob) return;
  try {
    const next = parseCaptions(await file.text());
    if (exportJob) return;
    cues = next;
    clearDownload();
    renderCaptions();
    drawPreview();
    announce(`Imported ${next.length} captions. Times are relative to this cut.`, 'done');
  } catch (error) { announce(error.message || 'Could not open the SRT.', 'error'); }
});
ui['draft-file'].addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || exportJob || loadJob) return;
  try {
    const draft = JSON.parse(await file.text());
    if (exportJob || loadJob) return;
    if (draft?.format !== 'aethexflow.launch-draft' || draft.version !== 1 ||
        [draft.name, draft.hook, draft.copy].some(value => typeof value !== 'string') || !Array.isArray(draft.captions)) {
      throw new Error('Choose the JSON saved with Aethi Local.');
    }
    const imported = draft.captions.map(cue => {
      if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.start < 0 || cue.end <= cue.start ||
          typeof cue.text !== 'string' || !cue.text.trim()) throw new Error('An Aethi caption is missing text or valid timing.');
      return { start: cue.start, end: cue.end, text: cue.text.trim() };
    });
    ui['project-name'].value = draft.name.slice(0, 80);
    ui.hook.value = draft.hook.slice(0, 65);
    ui.copy.value = draft.copy.slice(0, 3000);
    cues = imported;
    usingDemo = false;
    clearDownload();
    renderCaptions();
    drawPreview();
    announce(`Aethi draft imported with ${cues.length} captions. ${source ? 'Check the timing against this cut.' : 'Choose a video to see it live.'}`, 'done');
  } catch (error) {
    announce(error instanceof SyntaxError ? 'That file is not valid JSON.' : error.message, 'error');
  }
});

ui['add-caption'].addEventListener('click', () => {
  const cutDuration = Number(ui.out.value) - Number(ui.in.value);
  const start = Math.max(0, ...cues.map(cue => Number.isFinite(cue.end) ? cue.end : 0));
  const end = cutDuration > start ? Math.min(cutDuration, start + 2) : start + 2;
  cues.push({ start, end, text: '' });
  clearDownload();
  renderCaptions();
  ui.captions.lastElementChild?.querySelector('textarea')?.focus();
});
for (const input of [ui.hook, ui.fit, ui.position, ui.audio, ui['project-name'], ui.copy]) {
  input.addEventListener('input', () => {
    clearDownload();
    if (source && input === ui.audio) source.muted = !ui.audio.checked;
    refreshControls();
    drawPreview();
  });
}
for (const input of [ui.in, ui.out]) {
  input.addEventListener('change', () => { normalizeCut(); clearDownload(); });
}
ui.guides.addEventListener('change', () => { ui['safe-area'].hidden = !source || !ui.guides.checked; });
formatButtons.forEach(button => button.addEventListener('click', () => { selectFormat(button.dataset.format); clearDownload(); }));
ui.seek.addEventListener('input', () => {
  const next = ui.seek.valueAsNumber;
  pause();
  if (!source) return;
  source.currentTime = Math.min(Number(ui.in.value) + next, source.duration - 0.01);
  source.addEventListener('seeked', drawPreview, { once: true });
});
ui.play.addEventListener('click', async () => {
  if (!source || exportJob) return;
  if (!source.paused) { pause(); return; }
  const player = source;
  const job = ++previewVersion;
  const edit = currentEdit();
  player.muted = !edit.audio;
  previewEnd = edit.end;
  if (player.currentTime < edit.start || player.currentTime >= edit.end - 0.05) player.currentTime = edit.start;
  try {
    await player.play();
    if (job !== previewVersion) return;
    ui.play.textContent = 'Pause clip';
    previewTick();
  } catch {
    if (job === previewVersion) announce('This browser could not play the clip.', 'error');
  }
});

function validate(edit) {
  const duration = edit.end - edit.start;
  if (!Number.isFinite(duration) || duration < 0.099 || edit.end > source.duration + 0.001) {
    throw new Error('Choose a cut of at least 0.1 seconds within the video.');
  }
  if (cues.some(cue => cue.text.trim() && (!Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.start < 0 || cue.end <= cue.start))) {
    throw new Error('Each caption needs a valid start and end time.');
  }
  for (const [index, cue] of edit.cues.entries()) {
    if (cue.end > duration + 0.002) throw new Error(`Caption ${index + 1} runs past the end of the selected cut.`);
    if (index && cue.start < edit.cues[index - 1].end) throw new Error('Caption times overlap. Move the next caption to start after the earlier one ends.');
    if (cue.text.length > 220 || cue.text.split('\n').length > 3) throw new Error(`Split caption ${index + 1} into shorter captions so it fits on screen.`);
  }
}
ui.export.addEventListener('click', async () => {
  if (!source || exportJob) return;
  pause();
  const edit = currentEdit();
  try { validate(edit); }
  catch (error) { announce(error.message, 'error'); ui['export-detail'].textContent = error.message; return; }

  const job = new AbortController();
  exportJob = job;
  clearDownload();
  ui.progress.hidden = false;
  ui.progress.value = 0;
  ui['export-detail'].textContent = 'Recording the clip. Keep this tab visible.';
  announce('Exporting your launch kit…');
  refreshControls();
  try {
    const { movie, cover } = await exportVideo(sourceUrl, edit, job.signal, percent => { ui.progress.value = percent; });
    job.signal.throwIfAborted();
    ui['export-detail'].textContent = 'Building the ZIP with your video and review page…';
    const { blob, extension } = await makePackage(edit, movie, cover, job.signal);
    job.signal.throwIfAborted();
    const slug = edit.name.normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 70);
    bundleUrl = URL.createObjectURL(blob);
    ui['download-again'].href = bundleUrl;
    ui['download-again'].download = `${slug || 'aethexflow'}-launch-kit.zip`;
    ui['download-again'].hidden = false;
    ui['download-again'].click();
    ui.progress.value = 100;
    ui['export-detail'].textContent = `ZIP ready · ${extension.toUpperCase()} · ${(blob.size / 1048576).toFixed(1)} MB. Unzip it and open review.html to see the handoff.`;
    announce('Your launch kit is ready.', 'done');
  } catch (error) {
    const message = job.signal.aborted ? 'Export cancelled. Your edits are still here.' : error.message || 'Export failed.';
    ui['export-detail'].textContent = message;
    announce(message, job.signal.aborted ? 'notice' : 'error');
    ui.progress.hidden = true;
  } finally {
    exportJob = undefined;
    refreshControls();
  }
});
ui.cancel.addEventListener('click', () => exportJob?.abort(new Error('Export cancelled.')));
window.addEventListener('pagehide', event => {
  pause();
  exportJob?.abort(new Error('Export stopped when the tab was closed.'));
  if (!event.persisted) {
    loadJob?.abort();
    if (fromFile && sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (bundleUrl) URL.revokeObjectURL(bundleUrl);
  }
});
if (Object.hasOwn(formats, commandFormat)) selectFormat(commandFormat);
if (commandTitle) ui.hook.value = commandTitle;
if (commandFormat || commandTitle || commandSeconds > 0) announce('Aethi prepared this edit. Choose your footage or try the sample.');
refreshControls();
