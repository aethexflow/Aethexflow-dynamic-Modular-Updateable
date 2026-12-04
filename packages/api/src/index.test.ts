import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModuleRegistry } from '@aethexflow/kernel';
import { EchoLocalProvider, ProviderRegistry } from '@aethexflow/providers';
import { JsonFileStore } from '@aethexflow/storage';
import { createApiHandler } from './index.js';

test('Full API flow: auth, chat, and persistent conversation history', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aethex-api-'));
  const kernel = new ModuleRegistry();
  const storage = new JsonFileStore(dir);
  const providers = new ProviderRegistry();
  providers.register(new EchoLocalProvider());

  const server = createServer(createApiHandler({ kernel, providers, storage }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const base = `http://127.0.0.1:${addr.port}`;

    const regRes = await fetch(`${base}/v1/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'founder@aethexflow.online', password: 'password123', name: 'Founder' }),
    });
    assert.equal(regRes.status, 201);
    const { token } = (await regRes.json()) as { token: string };

    const chatRes = await fetch(`${base}/v1/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        messages: [{ id: '1', role: 'user', createdAt: new Date().toISOString(), content: [{ type: 'text', data: { text: 'Hello AethexFlow' } }] }],
      }),
    });
    assert.equal(chatRes.status, 200);
    const chat = (await chatRes.json()) as { conversationId: string; message: { content: Array<{ data: { text: string } }> } };
    assert.match(chat.message.content[0].data.text, /Hello AethexFlow/);

    const listRes = await fetch(`${base}/v1/conversations`, { headers: { authorization: `Bearer ${token}` } });
    const list = (await listRes.json()) as { conversations: Array<{ id: string }> };
    assert.equal(list.conversations.length, 1);
    assert.equal(list.conversations[0].id, chat.conversationId);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    rmSync(dir, { recursive: true, force: true });
  }
});
