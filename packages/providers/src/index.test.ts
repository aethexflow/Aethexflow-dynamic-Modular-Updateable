import test from 'node:test';
import assert from 'node:assert/strict';
import { EchoLocalProvider, OpenAICompatibleAdapter, ProviderRegistry } from './index.js';

test('ProviderRegistry skips unconfigured cloud providers unless explicitly requested', async () => {
  const reg = new ProviderRegistry();
  reg.register(new OpenAICompatibleAdapter({ apiKey: '' }));
  reg.register(new EchoLocalProvider());

  const selected = await reg.select();
  assert.equal(selected.adapter.id, 'local-demo');
});
