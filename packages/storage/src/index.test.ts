import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonFileStore } from './index.js';

test('JsonFileStore persists users, conversations, and messages', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aethex-store-'));
  try {
    const store = new JsonFileStore(dir);
    const user = await store.createUser({
      email: 'dev@aethexflow.online',
      name: 'Dev',
      passwordHash: 'hash',
      role: 'admin',
    });
    const conv = await store.createConversation({ userId: user.id, title: 'New Chat' });
    await store.appendMessage({
      conversationId: conv.id,
      role: 'user',
      text: 'Build AethexFlow runtime',
    });

    const reloaded = new JsonFileStore(dir);
    const loaded = await reloaded.getConversation(conv.id, user.id);
    assert.ok(loaded);
    assert.equal(loaded.conversation.title, 'Build AethexFlow runtime');
    assert.equal(loaded.messages.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
