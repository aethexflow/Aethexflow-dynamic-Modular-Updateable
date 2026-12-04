import test from 'node:test';
import assert from 'node:assert/strict';
import { FeatureFlagRegistry, ModuleRegistry, type AethexModule } from './index.js';

function makeMod(id: string, requires?: Record<string, string>, log?: string[]): AethexModule {
  return {
    manifest: { id, version: '0.2.0', name: id, requires, provides: ['text'] },
    async enable(ctx) { log?.push(`enable:${ctx.moduleId}`); },
    async disable(ctx) { log?.push(`disable:${ctx.moduleId}`); },
  };
}

test('ModuleRegistry resolves dependency order and emits lifecycle events', async () => {
  const log: string[] = [];
  const reg = new ModuleRegistry();
  reg.register(makeMod('api', { providers: '^0.2.0' }, log));
  reg.register(makeMod('providers', { storage: '^0.2.0' }, log));
  reg.register(makeMod('storage', undefined, log));

  await reg.enableAll();
  assert.deepEqual(log, ['enable:storage', 'enable:providers', 'enable:api']);
  await reg.disableAll();
  assert.deepEqual(log.slice(3), ['disable:api', 'disable:providers', 'disable:storage']);
});

test('FeatureFlagRegistry handles rollout thresholds', () => {
  const flags = new FeatureFlagRegistry();
  flags.set({ key: 'sse-streaming', enabled: true, rollout: 25 });
  assert.equal(flags.enabled('sse-streaming', 10), true);
  assert.equal(flags.enabled('sse-streaming', 50), false);
});
