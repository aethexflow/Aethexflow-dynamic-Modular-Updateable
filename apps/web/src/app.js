const state = {
  apiUrl: localStorage.getItem('aethex_api_url') || document.body.dataset.apiUrl || '',
  token: localStorage.getItem('aethex_token') || '',
  conversationId: null,
  history: [],
  conversationSearch: '',
  conversationCursor: null,
  conversationsHasMore: false,
};

const el = {
  dot: document.getElementById('health-dot'),
  pill: document.getElementById('status-pill'),
  modelSelect: document.getElementById('model-select'),
  convList: document.getElementById('conv-list'),
  messages: document.getElementById('messages'),
  form: document.getElementById('chat-form'),
  prompt: document.getElementById('prompt-input'),
  sendBtn: document.getElementById('send-btn'),
  newChatBtn: document.getElementById('new-chat-btn'),
  userBadge: document.getElementById('user-badge'),
  settingsDialog: document.getElementById('settings-dialog'),
  authDialog: document.getElementById('auth-dialog'),
  cfgApiUrl: document.getElementById('cfg-api-url'),
};

function headers(extra = {}) {
  const h = { 'content-type': 'application/json', ...extra };
  if (state.token) h.authorization = `Bearer ${state.token}`;
  return h;
}

function base() {
  return state.apiUrl.replace(/\/+$/, '');
}

function renderMessages() {
  el.messages.innerHTML = '';
  if (state.history.length === 0) {
    el.messages.innerHTML = '<div class="empty-state"><h1>AethexFlow Runtime</h1><p>Select a model and send a message.</p></div>';
    return;
  }
  for (const m of state.history) {
    const div = document.createElement('div');
    div.className = `msg ${m.role}`;
    div.textContent = m.text;
    el.messages.appendChild(div);
  }
  el.messages.scrollTop = el.messages.scrollHeight;
}

async function loadConversations({ append = false } = {}) {
  try {
    const params = new URLSearchParams({ limit: '20' });
    if (state.conversationSearch) params.set('search', state.conversationSearch);
    if (append && state.conversationCursor) params.set('cursor', state.conversationCursor);
    const res = await fetch(`${base()}/v1/conversations?${params}`, { headers: headers() });
    if (!res.ok) return;
    const data = await res.json();
    if (!append) el.convList.innerHTML = '';
    for (const c of data.conversations ?? []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `conv-item ${c.id === state.conversationId ? 'active' : ''}`;
      btn.textContent = c.title || 'New Chat';
      btn.onclick = () => openConversation(c.id);
      el.convList.appendChild(btn);
    }
    state.conversationCursor = data.nextCursor || null;
    state.conversationsHasMore = Boolean(state.conversationCursor);
    el.convList.querySelector('.load-more')?.remove();
    if (state.conversationsHasMore) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'load-more';
      more.textContent = 'Load more';
      more.onclick = () => loadConversations({ append: true });
      el.convList.appendChild(more);
    }
  } catch { /* offline */ }
}

async function openConversation(id) {
  const res = await fetch(`${base()}/v1/conversations/${encodeURIComponent(id)}`, { headers: headers() });
  if (!res.ok) return;
  const data = await res.json();
  state.conversationId = id;
  state.history = (data.messages ?? []).map((m) => ({ role: m.role, text: m.text }));
  renderMessages();
  loadConversations();
}

async function init() {
  try {
    const [hRes, mRes, meRes] = await Promise.all([
      fetch(`${base()}/v1/health`),
      fetch(`${base()}/v1/models`),
      fetch(`${base()}/v1/auth/me`, { headers: headers() }),
    ]);
    if (!hRes.ok) throw new Error('offline');
    const health = await hRes.json();
    const modelsData = mRes.ok ? await mRes.json() : { models: [] };
    const me = meRes.ok ? await meRes.json() : { authenticated: false };

    el.dot.classList.add('ok');
    el.pill.textContent = `${health.providers?.length ?? 0} providers · online`;
    el.userBadge.textContent = me.authenticated ? me.user.email : 'Guest Mode';

    el.modelSelect.innerHTML = '';
    for (const m of modelsData.models ?? []) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = `${m.displayName} [${m.providerId}]`;
      el.modelSelect.appendChild(opt);
    }
    await loadConversations();
  } catch {
    el.dot.classList.remove('ok');
    el.pill.textContent = 'API offline';
  }
}

el.newChatBtn.onclick = () => {
  state.conversationId = null;
  state.history = [];
  renderMessages();
  loadConversations();
};

document.getElementById('conversation-search').addEventListener('input', (event) => {
  state.conversationSearch = event.target.value.trim();
  state.conversationCursor = null;
  loadConversations();
});

el.form.onsubmit = async (e) => {
  e.preventDefault();
  const text = el.prompt.value.trim();
  if (!text) return;
  el.prompt.value = '';
  state.history.push({ role: 'user', text });
  const assistantMsg = { role: 'assistant', text: '...' };
  state.history.push(assistantMsg);
  renderMessages();

  try {
    const res = await fetch(`${base()}/v1/chat/stream`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        conversationId: state.conversationId || undefined,
        model: el.modelSelect.value || undefined,
        messages: state.history.slice(0, -1).map((m, i) => ({
          id: String(i),
          role: m.role,
          createdAt: new Date().toISOString(),
          content: [{ type: 'text', data: { text: m.text } }],
        })),
      }),
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

    assistantMsg.text = '';
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const blocks = buf.split('\n\n');
      buf = blocks.pop() ?? '';
      for (const block of blocks) {
        const lines = block.split('\n');
        const evt = lines.find((l) => l.startsWith('event:'))?.slice(6).trim();
        const dataLine = lines.find((l) => l.startsWith('data:'))?.slice(5).trim();
        if (!dataLine) continue;
        const data = JSON.parse(dataLine);
        if (evt === 'meta' && data.conversationId) state.conversationId = data.conversationId;
        if (evt === 'delta' && data.text) {
          assistantMsg.text += data.text;
          renderMessages();
        }
        if (evt === 'error') {
          assistantMsg.text = `Error: ${data.message}`;
          renderMessages();
        }
      }
    }
    loadConversations();
  } catch (err) {
    assistantMsg.text = `Request failed: ${err instanceof Error ? err.message : String(err)}`;
    renderMessages();
  }
};

el.prompt.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    el.form.requestSubmit();
  }
});

document.getElementById('settings-open-btn').onclick = () => {
  el.cfgApiUrl.value = state.apiUrl;
  el.settingsDialog.showModal();
};

document.getElementById('cfg-save-btn').onclick = () => {
  state.apiUrl = el.cfgApiUrl.value.trim();
  localStorage.setItem('aethex_api_url', state.apiUrl);
  el.settingsDialog.close();
  init();
};

document.getElementById('auth-open-btn').onclick = () => el.authDialog.showModal();

async function doAuth(path) {
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const res = await fetch(`${base()}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (res.ok && data.token) {
    state.token = data.token;
    localStorage.setItem('aethex_token', data.token);
    el.authDialog.close();
    init();
  } else {
    alert(data.message || 'Authentication failed');
  }
}

document.getElementById('login-btn').onclick = () => doAuth('/v1/auth/login');
document.getElementById('register-btn').onclick = () => doAuth('/v1/auth/register');

init();
