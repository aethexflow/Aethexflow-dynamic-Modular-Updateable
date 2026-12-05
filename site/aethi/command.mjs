import { planCommand } from './tasks.mjs';
import { clearRuns, listRuns, recordRun } from './run-history.mjs';
import { getDevice } from './device.mjs';

const byId = id => document.getElementById(id);
const command = byId('command');
const input = byId('input-data');
const indicators = { plan: byId('plan'), status: byId('task-status'), mode: byId('task-mode'), output: byId('output'), next: byId('next') };
let job;
let worker;
let download;
let resultText;
const copyButton = byId('copy-result');
const copyStatus = byId('copy-status');
const reuseButton = byId('reuse-result');
reuseButton.addEventListener('click', () => {
  if (!resultText) return;
  input.value = resultText;
  clearResult();
  status('Result loaded as input. Enter the next command.');
  command.focus();
  command.select();
});
copyButton.addEventListener('click', async () => {
  const current = download;
  if (!current) return;
  try {
    await navigator.clipboard.writeText(resultText);
    if (download === current) copyStatus.textContent = 'Full result copied.';
  } catch {
    if (download === current) copyStatus.textContent = 'Copy unavailable. Download the file to use the full result.';
  }
});
let pendingFile;
let sourceStem = '';
const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function resultRow(label, status, time) {
  const row = document.createElement('li');
  const name = document.createElement('strong');
  name.textContent = label;
  const badge = document.createElement('span');
  badge.className = 'run-status';
  badge.dataset.status = status.toLowerCase();
  badge.textContent = status;
  const date = document.createElement('time');
  date.dateTime = new Date(time).toISOString();
  date.textContent = timeFormat.format(time);
  row.append(name, badge, date);
  return row;
}

function showLocalRuns() {
  const items = listRuns();
  byId('local-runs').replaceChildren(...items.map(item => resultRow(item.name, item.status, item.time)));
  byId('local-runs').hidden = !items.length;
  byId('local-empty').hidden = Boolean(items.length);
  const exportLink = byId('export-runs');
  exportLink.hidden = !items.length;
  if (items.length) {
    const report = { source: 'aethi-local-browser', runs: items };
    exportLink.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(report, null, 2));
  } else {
    exportLink.removeAttribute('href');
  }
  byId('clear-runs').hidden = !items.length;
}

window.addEventListener('aethi-runs-changed', showLocalRuns);
window.addEventListener('pageshow', event => { if (event.persisted) showLocalRuns(); });
byId('clear-runs').addEventListener('click', clearRuns);
showLocalRuns();

const device = getDevice();
byId('device-id').textContent = device.id;
if (!device.persistent) byId('device-note').textContent = 'Browser storage is unavailable. This device ID lasts for this visit.';

const examples = {
  data: { command: 'Clean contacts and sort by Name', input: 'Name,Email\r\nZara,ZARA@example.com\r\nMina,mina@example.com\r\nZara,zara@example.com\r\nUnverified,invalid\r\nAli,ali@example.com' },
  video: { command: 'Prepare a 9-second vertical video with title: "Your next launch"' },
  photo: { command: 'Remove the background from a photo' },
};

function status(text, mode = '', kind = 'notice') {
  indicators.status.textContent = text;
  indicators.status.dataset.kind = kind;
  indicators.mode.textContent = mode;
}

function clearResult() {
  if (download) URL.revokeObjectURL(download);
  download = undefined;
  resultText = undefined;
  reuseButton.hidden = true;
  copyButton.hidden = true;
  copyStatus.textContent = '';
  indicators.output.hidden = true;
  indicators.output.textContent = '';
  indicators.next.hidden = true;
  indicators.next.removeAttribute('href');
  indicators.next.removeAttribute('download');
  indicators.next.removeAttribute('target');
  indicators.next.removeAttribute('rel');
}

function describe(plan) {
  if (plan.kind === 'prepare-video') return 'Prepare video settings only. Choose footage in Clip Launch Kit to edit and export your video.';
  if (plan.kind === 'open-cutout') return 'Open Background Remover and choose a photo there to make the cutout.';
  return 'Use only this CSV or JSON. The result appears here before you download it.';
}

function showPlan() {
  let plan;
  try { plan = planCommand(command.value); }
  catch { /* The submission handler displays unsupported commands. */ }
  byId('data-fields').hidden = plan?.kind !== 'arrange-data';
  byId('run').textContent = plan?.kind === 'prepare-video' ? 'Prepare video settings' : plan?.kind === 'open-cutout' ? 'Prepare editor link' : 'Run local data task';
  indicators.plan.textContent = plan ? describe(plan) : 'Aethi uses the command and the file you choose for it.';
}

function nextStep(label, href, filename) {
  indicators.next.textContent = label;
  indicators.next.href = href;
  if (filename) indicators.next.download = filename;
  indicators.next.hidden = false;
}

function running(value) {
  if (!value) {
    worker?.terminate();
    worker = undefined;
    job = undefined;
  }
  for (const item of byId('command-form').querySelectorAll('button:not(#cancel), input, textarea')) item.disabled = value;
  byId('cancel').hidden = !value;
}

function complete(result) {
  const label = result.extension.toUpperCase();
  status(`Done. ${result.rows} rows kept · ${result.duplicates} duplicates removed · ${result.invalid} invalid contacts removed.`, 'Ran in this browser.');
  indicators.output.textContent = result.output.length > 6000 ? result.output.slice(0, 6000) + '\n… Download to see the full result.' : result.output || '(Empty result)';
  indicators.output.hidden = false;
  resultText = result.output;
  reuseButton.hidden = !resultText;
  copyButton.hidden = !navigator.clipboard?.writeText;
  download = URL.createObjectURL(new Blob([result.output], { type: result.extension === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }));
  const filename = `${sourceStem || 'aethi'}-result.${result.extension}`;
  nextStep(`Download ${label}`, download, filename);
}

for (const button of document.querySelectorAll('[data-example]')) {
  button.addEventListener('click', () => {
    const example = examples[button.dataset.example];
    pendingFile = undefined;
    command.value = example.command;
    if (example.input) {
      sourceStem = '';
      input.value = example.input;
    }
    clearResult();
    showPlan();
    status('Example loaded. You can edit the command and run it.');
    command.focus();
  });
}
command.addEventListener('input', () => { clearResult(); showPlan(); status('Ready when you are.'); });
input.addEventListener('input', () => {
  pendingFile = undefined;
  sourceStem = '';
  clearResult();
  status('Input changed. Run the command to see the new result.');
});
byId('file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  pendingFile = file;
  clearResult();
  status(`Reading ${file.name}…`);
  try {
    const contents = await file.text();
    if (pendingFile !== file) return;
    sourceStem = file.name.replace(/\.(csv|json)$/i, '').trim();
    input.value = contents;
    status(`${file.name} attached to this task.`);
  } catch {
    if (pendingFile === file) status('Could not read that file. The previous input is still in the editor.', '', 'error');
  } finally {
    if (pendingFile === file) pendingFile = undefined;
  }
});

byId('command-form').addEventListener('submit', event => {
  event.preventDefault();
  clearResult();
  try {
    const plan = planCommand(command.value);
    if (pendingFile && plan.kind === 'arrange-data') {
      status('The selected file is still loading. Run the task once it is attached.');
      return;
    }
    if (plan.kind === 'prepare-video') {
      const url = new URL('/launch-kit/', window.location.origin);
      url.searchParams.set('format', plan.format);
      if (plan.duration) url.searchParams.set('seconds', String(plan.duration));
      if (plan.title) url.searchParams.set('title', plan.title);
      status('Video settings prepared; no footage has been edited.', 'Editor handoff · choose footage in Clip Launch Kit.');
      nextStep('Open Clip Launch Kit', url);
    } else if (plan.kind === 'open-cutout') {
      status('Editor link prepared; no photo has been processed.', 'Editor handoff · choose a photo on the next screen.');
      nextStep('Open Background Remover', '/tools/?open=background-remover');
    } else {
      if (!input.value.trim()) throw new Error('Paste or choose the CSV or JSON for this command.');
      const active = new Worker(new URL('./task-worker.mjs', import.meta.url), { type: 'module' });
      worker = active;
      job = Date.now();
      running(true);
      status('Aethi is processing the input.', 'Running in this browser tab.');
      active.onmessage = ({ data }) => {
        if (worker !== active || !job) return;
        running(false);
        if (data.error) {
          recordRun('Arrange data', 'Failed');
          status(data.error, '', 'error');
        } else {
          recordRun('Arrange data', 'Completed');
          complete(data.result);
        }
      };
      active.onerror = () => {
        if (worker !== active) return;
        running(false);
        recordRun('Arrange data', 'Failed');
        status('The local task worker could not start. Reload the page and try again.', '', 'error');
      };
      active.postMessage({ command: command.value, input: input.value });
    }
  } catch (error) { status(error.message || 'Aethi could not run that command.', '', 'error'); }
});
byId('cancel').addEventListener('click', () => {
  if (!worker) return;
  running(false);
  recordRun('Arrange data', 'Cancelled');
  status('Task cancelled. Your input is still here.', 'Cancelled in this browser.');
});
window.addEventListener('pagehide', () => { pendingFile = undefined; running(false); clearResult(); });

showPlan();
