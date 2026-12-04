import { createServer } from 'node:http';
import { ModuleRegistry } from '@aethexflow/kernel';
import {
  CloudflareWorkersAIAdapter,
  ProviderRegistry,
} from '@aethexflow/providers';
import { JsonFileStore } from '@aethexflow/storage';
import { AuthService, createApiHandler } from './index.js';

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '0.0.0.0';

const kernel = new ModuleRegistry();
const storage = new JsonFileStore(process.env.DATA_DIR ?? './data');
const auth = new AuthService();
const providers = new ProviderRegistry();

providers.register(new CloudflareWorkersAIAdapter());

kernel.register({
  manifest: { id: 'core.storage', version: '0.2.0', name: 'Persistent Storage', provides: ['files'] },
  async enable(ctx) { ctx.log('ready'); },
  async disable(ctx) { ctx.log('stopped'); },
});

kernel.register({
  manifest: { id: 'core.providers', version: '0.2.0', name: 'Provider Runtime', requires: { 'core.storage': '^0.2.0' }, provides: ['text', 'streaming'] },
  async enable(ctx) { ctx.log('ready', { count: providers.list().length }); },
  async disable(ctx) { ctx.log('stopped'); },
});

kernel.register({
  manifest: { id: 'core.api', version: '0.2.0', name: 'HTTP & SSE API', requires: { 'core.providers': '^0.2.0' }, provides: ['realtime'] },
  async enable(ctx) { ctx.log('ready', { port }); },
  async disable(ctx) { ctx.log('stopped'); },
});

await kernel.enableAll();

const server = createServer(createApiHandler({ kernel, providers, storage, auth }));
server.listen(port, host, () => {
  console.info(`AethexFlow v0.2 API listening on http://${host}:${port}`);
});
