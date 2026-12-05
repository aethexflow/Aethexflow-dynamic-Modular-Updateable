import { planCommand, runDataTask } from '../site/aethi/tasks.mjs';

const RESULT_RETENTION = 24 * 60 * 60 * 1000;
const TASK_BYTES = 1_000_000;
const LEASE_TIME = 90_000;
const taskPath = '/api/aethi/tasks';
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// Log only fixed diagnostic fields; never log cookies, account IDs, commands or input.
function diagnostic(event, error, fields = {}) {
  console.error(JSON.stringify({ service: 'aethi-cloud', event,
    errorType: error instanceof Error ? error.name : 'UnknownError', ...fields }));
}

function allowedOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  // Keep exact same-origin enforcement; deployments may explicitly allow public origins.
  const allowed = new Set([new URL(request.url).origin]);
  for (const configured of String(env.AETHI_ALLOWED_ORIGINS ?? '').split(',')) {
    try {
      const url = new URL(configured.trim());
      if (url.protocol === 'https:' && !url.username && !url.password &&
          url.pathname === '/' && !url.search && !url.hash) allowed.add(url.origin);
    } catch { /* Ignore invalid configuration entries. */ }
  }
  return allowed.has(origin);
}

async function accountId(request, env) {
  if (!env.AETHI_AUTH) return null;
  const session = await env.AETHI_AUTH.fetch(new URL('/api/account/session', request.url), {
    headers: { Cookie: request.headers.get('Cookie') ?? '', Accept: 'application/json' },
  });
  if (!session.ok) return null;
  const account = (await session.json()).user;
  return typeof account?.uid === 'string' && account.uid ? account.uid : null;
}

async function acceptData(request) {
  if (!request.body) throw new Error('Send a JSON command and a dataset.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > TASK_BYTES) {
        await reader.cancel();
        throw new RangeError('This queue accepts up to 1 MB of CSV or JSON per task.');
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } finally { reader.releaseLock(); }
}

async function submit(request, env, account) {
  if (!allowedOrigin(request, env)) return json({ error: 'Request origin rejected.' }, 403);
  let payload;
  try {
    payload = await acceptData(request);
    if (typeof payload?.command !== 'string' || payload.command.length > 500 ||
        typeof payload.input !== 'string' || !payload.input.trim()) throw new Error('Send one command and its CSV or JSON input.');
    const plan = planCommand(payload.command);
    if (plan.kind !== 'arrange-data') throw new Error('Video and photo commands open their editor. The background runner accepts data commands.');
  } catch (error) {
    return json({ error: error instanceof SyntaxError ? 'Invalid JSON request.' : error.message }, error instanceof RangeError ? 413 : 400);
  }
  const id = crypto.randomUUID();
  const time = Date.now();
  await env.AETHI_DB.prepare(
    "INSERT INTO aethi_tasks (id, account_id, command, input, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'queued', ?, ?)"
  ).bind(id, account, payload.command, payload.input, time, time).run();
  try {
    await env.AETHI_QUEUE.send({ id });
  } catch (error) {
    diagnostic('queue_send_failed', error);
    await env.AETHI_DB.prepare(
      "UPDATE aethi_tasks SET status = 'failed', error = ?, input = NULL, updated_at = ? WHERE id = ? AND status = 'queued'"
    ).bind('The task could not be queued.', Date.now(), id).run();
    return json({ error: 'The task queue is unavailable. Try again.' }, 503);
  }
  return json({ id, status: 'queued' }, 202);
}

async function handleRequest(request, env) {
  const { pathname } = new URL(request.url);
  if (pathname !== taskPath && !pathname.startsWith(taskPath + '/')) return json({ error: 'Not found.' }, 404);
  const missing = ['AETHI_DB', 'AETHI_QUEUE', 'AETHI_AUTH'].filter(key => !env[key]);
  if (missing.length) {
    diagnostic('missing_bindings', null, { missing });
    return json({ error: 'Cloud tasks are not configured. Local Aethi tasks remain available.' }, 503);
  }
  const account = await accountId(request, env);
  if (pathname === taskPath && request.method === 'GET') {
    const signInPath = typeof env.AETHI_CONNECTED_SIGN_IN_PATH === 'string' &&
      /^\/(?!\/)[a-z0-9/_?=&%.-]+$/i.test(env.AETHI_CONNECTED_SIGN_IN_PATH)
      ? env.AETHI_CONNECTED_SIGN_IN_PATH
      : undefined;
    if (!account) return json({ cloud: false, signInPath });
    const { results = [] } = await env.AETHI_DB.prepare(
      'SELECT id, status, updated_at FROM aethi_tasks WHERE account_id = ? AND updated_at >= ? ORDER BY updated_at DESC LIMIT 30'
    ).bind(account, Date.now() - RESULT_RETENTION).all();
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(account)));
    const scope = [...bytes.slice(0, 16)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return json({ cloud: true, scope, runs: results });
  }
  if (!account) return json({ error: 'Connect your own account to use Aethi cloud tasks.' }, 401);
  if (pathname === taskPath && request.method === 'POST') return submit(request, env, account);
  const id = pathname.slice(taskPath.length + 1);
  if (request.method !== 'GET' || !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Task unavailable.' }, 404);
  const task = await env.AETHI_DB.prepare(
    'SELECT id, status, result, error FROM aethi_tasks WHERE id = ? AND account_id = ? AND updated_at >= ?'
  ).bind(id, account, Date.now() - RESULT_RETENTION).first();
  if (!task) return json({ error: 'Task unavailable.' }, 404);
  return json({ ...task, result: task.result ? JSON.parse(task.result) : undefined });
}

async function processTask(message, env) {
  const id = message.body?.id;
  if (typeof id !== 'string') { message.ack(); return; }
  const time = Date.now();
  const lease = crypto.randomUUID();
  const task = await env.AETHI_DB.prepare(
    "UPDATE aethi_tasks SET status = 'running', lease_id = ?, lease_until = ?, updated_at = ? WHERE id = ? AND (status = 'queued' OR (status = 'running' AND lease_until <= ?)) RETURNING input, command"
  ).bind(lease, time + LEASE_TIME, time, id, time).first();
  if (!task) {
    const row = await env.AETHI_DB.prepare('SELECT status FROM aethi_tasks WHERE id = ?').bind(id).first();
    if (row?.status === 'running') message.retry({ delaySeconds: 95 });
    else message.ack();
    return;
  }

  let result;
  let error;
  try { result = JSON.stringify(runDataTask(planCommand(task.command), task.input)); }
  catch (reason) { error = reason instanceof Error ? reason.message : 'Aethi could not process this input.'; }
  if (result && new TextEncoder().encode(result).byteLength > 1_400_000) {
    result = undefined;
    error = 'The generated file is too large for the cloud runner. Run the command in the browser for this file.';
  }
  await env.AETHI_DB.prepare(
    'UPDATE aethi_tasks SET status = ?, result = ?, error = ?, input = NULL, lease_id = NULL, lease_until = NULL, updated_at = ? WHERE id = ? AND lease_id = ?'
  ).bind(error ? 'failed' : 'completed', result ?? null, error ?? null, Date.now(), id, lease).run();
  message.ack();
}

export default {
  async fetch(request, env) {
    try { return await handleRequest(request, env); }
    catch (error) {
      const reference = crypto.randomUUID();
      diagnostic('request_failed', error, { reference });
      return json({ error: 'The Aethi cloud runner could not complete the request.', reference }, 503);
    }
  },
  async queue(batch, env) {
    for (const message of batch.messages) {
      try { await processTask(message, env); }
      catch (error) { diagnostic('queue_processing_failed', error); message.retry({ delaySeconds: 100 }); }
    }
  },
  async scheduled(_event, env) {
    const cutoff = Date.now() - RESULT_RETENTION;
    const abandoned = Date.now() - 23 * 60 * 60 * 1000;
    await env.AETHI_DB.batch([
      env.AETHI_DB.prepare("UPDATE aethi_tasks SET status = 'failed', error = 'The background task expired. Submit it again.', input = NULL, lease_id = NULL, lease_until = NULL, updated_at = ? WHERE status IN ('queued', 'running') AND updated_at < ?").bind(Date.now(), abandoned),
      env.AETHI_DB.prepare("DELETE FROM aethi_tasks WHERE updated_at < ? AND status IN ('completed', 'failed')").bind(cutoff),
    ]);
  },
};
