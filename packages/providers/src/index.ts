import type { Capability, Semver } from '@aethexflow/kernel';

export interface ProviderModelManifest {
  id: string;
  providerId: string;
  displayName: string;
  capabilities: Capability[];
  contextWindow?: number;
}

export interface ChatTurnInput {
  role: 'system' | 'user' | 'assistant' | 'tool';
  text: string;
}

export interface ProviderRequest {
  model: string;
  messages: ChatTurnInput[];
  parameters?: { temperature?: number; maxTokens?: number };
  apiKeyOverride?: string;
  signal?: AbortSignal;
}

export interface ProviderEvent {
  type: 'delta' | 'usage' | 'done' | 'error';
  data: unknown;
}

export type ProviderStatus = 'healthy' | 'degraded' | 'unavailable' | 'unconfigured';

export interface ProviderHealth {
  providerId: string;
  status: ProviderStatus;
  checkedAt: string;
  latencyMs?: number;
  message?: string;
}

export interface RoutingPolicy {
  requiredCapabilities?: Capability[];
  privacy?: 'cloud-ok' | 'no-training' | 'local-only';
  fallbackProviderIds?: string[];
}

export interface ProviderAdapter {
  readonly id: string;
  readonly version: Semver;
  readonly privacyTier: 'cloud-ok' | 'no-training' | 'local-only';
  discover(): Promise<ProviderModelManifest[]>;
  stream(request: ProviderRequest): AsyncIterable<ProviderEvent>;
  health(): Promise<ProviderHealth>;
}

async function* readSseLines(stream: ReadableStream<Uint8Array>): AsyncIterable<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) yield trimmed;
      }
    }
    if (buffer.trim()) yield buffer.trim();
  } finally {
    reader.releaseLock();
  }
}

export class OpenAICompatibleAdapter implements ProviderAdapter {
  readonly id: string;
  readonly version: Semver = '0.2.0';
  readonly privacyTier = 'cloud-ok' as const;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly defaultModels: ProviderModelManifest[];

  constructor(opts: {
    id?: string;
    baseUrl?: string;
    apiKey?: string;
    models?: string[];
  } = {}) {
    this.id = opts.id ?? 'openai';
    this.baseUrl = (opts.baseUrl ?? process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
    this.apiKey = opts.apiKey ?? process.env.OPENAI_API_KEY ?? '';
    const modelIds = opts.models ?? ['gpt-4o-mini', 'gpt-4o'];
    this.defaultModels = modelIds.map((id) => ({
      id,
      providerId: this.id,
      displayName: id,
      capabilities: ['text', 'streaming', 'tool-calling'],
      contextWindow: 128000,
    }));
  }

  async discover(): Promise<ProviderModelManifest[]> {
    return this.defaultModels;
  }

  async *stream(request: ProviderRequest): AsyncIterable<ProviderEvent> {
    const key = request.apiKeyOverride || this.apiKey;
    if (!key) {
      yield { type: 'error', data: `Missing API key for provider "${this.id}"` };
      return;
    }

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      signal: request.signal,
      body: JSON.stringify({
        model: request.model,
        stream: true,
        temperature: request.parameters?.temperature,
        max_tokens: request.parameters?.maxTokens,
        messages: request.messages.map((m) => ({ role: m.role, content: m.text })),
      }),
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => res.statusText);
      yield { type: 'error', data: `${this.id} HTTP ${res.status}: ${errText}` };
      return;
    }

    for await (const line of readSseLines(res.body)) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') {
        yield { type: 'done', data: { model: request.model } };
        return;
      }
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          yield { type: 'delta', data: { text: delta } };
        }
        if (parsed.usage) {
          yield {
            type: 'usage',
            data: {
              inputTokens: parsed.usage.prompt_tokens,
              outputTokens: parsed.usage.completion_tokens,
            },
          };
        }
      } catch {
        // Ignore partial non-JSON comments
      }
    }
    yield { type: 'done', data: { model: request.model } };
  }

  async health(): Promise<ProviderHealth> {
    return {
      providerId: this.id,
      status: this.apiKey ? 'healthy' : 'unconfigured',
      checkedAt: new Date().toISOString(),
      message: this.apiKey ? 'API key configured' : 'Set OPENAI_API_KEY or pass x-provider-key',
    };
  }
}

export class CloudflareWorkersAIAdapter implements ProviderAdapter {
  readonly id = 'cloudflare-workers-ai';
  readonly version: Semver = '0.2.0';
  readonly privacyTier = 'cloud-ok' as const;
  private readonly accountId: string;
  private readonly apiToken: string;
  private readonly baseUrl: string;
  private readonly modelIds: string[];

  constructor(opts: { accountId?: string; apiToken?: string; baseUrl?: string; models?: string[] } = {}) {
    this.accountId = opts.accountId ?? process.env.CLOUDFLARE_ACCOUNT_ID ?? '';
    this.apiToken = opts.apiToken ?? process.env.CLOUDFLARE_API_TOKEN ?? '';
    this.baseUrl = (opts.baseUrl ?? process.env.CLOUDFLARE_AI_BASE_URL ??
      (this.accountId
        ? `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(this.accountId)}/ai/v1`
        : '')).replace(/\/+$/, '');
    this.modelIds = (opts.models ?? process.env.CLOUDFLARE_AI_MODELS?.split(',') ?? [])
      .map((model) => model.trim()).filter(Boolean);
  }

  async discover(): Promise<ProviderModelManifest[]> {
    return this.modelIds.map((id) => ({
      id,
      providerId: this.id,
      displayName: id,
      capabilities: ['text', 'streaming'],
    }));
  }

  async *stream(request: ProviderRequest): AsyncIterable<ProviderEvent> {
    const token = request.apiKeyOverride || this.apiToken;
    if (!token || !this.baseUrl || !this.modelIds.includes(request.model)) {
      yield { type: 'error', data: 'Cloudflare Workers AI is not fully configured for the requested model' };
      return;
    }

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      signal: request.signal,
      body: JSON.stringify({
        model: request.model,
        stream: true,
        temperature: request.parameters?.temperature,
        max_tokens: request.parameters?.maxTokens,
        messages: request.messages.map((message) => ({ role: message.role, content: message.text })),
      }),
    });

    if (!res.ok || !res.body) {
      const errorText = await res.text().catch(() => res.statusText);
      yield { type: 'error', data: `Cloudflare Workers AI HTTP ${res.status}: ${errorText}` };
      return;
    }

    for await (const line of readSseLines(res.body)) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') {
        yield { type: 'done', data: { model: request.model } };
        return;
      }
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const text = parsed.choices?.[0]?.delta?.content;
        if (text) yield { type: 'delta', data: { text } };
        if (parsed.usage) {
          yield { type: 'usage', data: { inputTokens: parsed.usage.prompt_tokens, outputTokens: parsed.usage.completion_tokens } };
        }
      } catch {
        // Ignore non-JSON SSE comments.
      }
    }
    yield { type: 'done', data: { model: request.model } };
  }

  async health(): Promise<ProviderHealth> {
    const configured = Boolean(this.accountId && this.apiToken && this.baseUrl && this.modelIds.length);
    return {
      providerId: this.id,
      status: configured ? 'healthy' : 'unconfigured',
      checkedAt: new Date().toISOString(),
      message: configured ? 'Cloudflare Workers AI configured' : 'Configure Cloudflare account, token, base URL, and model list',
    };
  }
}

export class AnthropicAdapter implements ProviderAdapter {
  readonly id = 'anthropic';
  readonly version: Semver = '0.2.0';
  readonly privacyTier = 'cloud-ok' as const;
  private readonly apiKey: string;

  constructor(apiKey = process.env.ANTHROPIC_API_KEY ?? '') {
    this.apiKey = apiKey;
  }

  async discover(): Promise<ProviderModelManifest[]> {
    return [
      {
        id: 'claude-sonnet-4-20250514',
        providerId: this.id,
        displayName: 'Claude Sonnet 4',
        capabilities: ['text', 'streaming', 'reasoning'],
        contextWindow: 200000,
      },
    ];
  }

  async *stream(request: ProviderRequest): AsyncIterable<ProviderEvent> {
    const key = request.apiKeyOverride || this.apiKey;
    if (!key) {
      yield { type: 'error', data: 'Missing ANTHROPIC_API_KEY' };
      return;
    }

    const system = request.messages.filter((m) => m.role === 'system').map((m) => m.text).join('\n');
    const messages = request.messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: m.text }));

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      signal: request.signal,
      body: JSON.stringify({
        model: request.model,
        max_tokens: request.parameters?.maxTokens ?? 2048,
        system: system || undefined,
        stream: true,
        messages,
      }),
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => res.statusText);
      yield { type: 'error', data: `Anthropic HTTP ${res.status}: ${errText}` };
      return;
    }

    for await (const line of readSseLines(res.body)) {
      if (!line.startsWith('data:')) continue;
      try {
        const parsed = JSON.parse(line.slice(5).trim()) as {
          type?: string;
          delta?: { text?: string };
        };
        if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
          yield { type: 'delta', data: { text: parsed.delta.text } };
        } else if (parsed.type === 'message_stop') {
          yield { type: 'done', data: { model: request.model } };
          return;
        }
      } catch {
        // ignore
      }
    }
    yield { type: 'done', data: { model: request.model } };
  }

  async health(): Promise<ProviderHealth> {
    return {
      providerId: this.id,
      status: this.apiKey ? 'healthy' : 'unconfigured',
      checkedAt: new Date().toISOString(),
      message: this.apiKey ? 'API key configured' : 'Set ANTHROPIC_API_KEY or pass x-provider-key',
    };
  }
}

export class GeminiAdapter implements ProviderAdapter {
  readonly id = 'gemini';
  readonly version: Semver = '0.2.0';
  readonly privacyTier = 'cloud-ok' as const;
  private readonly apiKey: string;

  constructor(apiKey = process.env.GEMINI_API_KEY ?? '') {
    this.apiKey = apiKey;
  }

  async discover(): Promise<ProviderModelManifest[]> {
    return [
      {
        id: 'gemini-2.5-flash',
        providerId: this.id,
        displayName: 'Gemini 2.5 Flash',
        capabilities: ['text', 'streaming', 'reasoning'],
        contextWindow: 1000000,
      },
    ];
  }

  async *stream(request: ProviderRequest): AsyncIterable<ProviderEvent> {
    const key = request.apiKeyOverride || this.apiKey;
    if (!key) {
      yield { type: 'error', data: 'Missing GEMINI_API_KEY' };
      return;
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(request.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
    const contents = request.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }],
      }));

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: request.signal,
      body: JSON.stringify({ contents }),
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => res.statusText);
      yield { type: 'error', data: `Gemini HTTP ${res.status}: ${errText}` };
      return;
    }

    for await (const line of readSseLines(res.body)) {
      if (!line.startsWith('data:')) continue;
      try {
        const parsed = JSON.parse(line.slice(5).trim()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          yield { type: 'delta', data: { text } };
        }
      } catch {
        // ignore
      }
    }
    yield { type: 'done', data: { model: request.model } };
  }

  async health(): Promise<ProviderHealth> {
    return {
      providerId: this.id,
      status: this.apiKey ? 'healthy' : 'unconfigured',
      checkedAt: new Date().toISOString(),
      message: this.apiKey ? 'API key configured' : 'Set GEMINI_API_KEY or pass x-provider-key',
    };
  }
}

export class OllamaAdapter implements ProviderAdapter {
  readonly id = 'ollama';
  readonly version: Semver = '0.2.0';
  readonly privacyTier = 'local-only' as const;
  private readonly baseUrl: string;

  constructor(baseUrl = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async discover(): Promise<ProviderModelManifest[]> {
    return [
      {
        id: 'llama3.2',
        providerId: this.id,
        displayName: 'Ollama (llama3.2)',
        capabilities: ['text', 'streaming'],
        contextWindow: 128000,
      },
    ];
  }

  async *stream(request: ProviderRequest): AsyncIterable<ProviderEvent> {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: request.signal,
      body: JSON.stringify({
        model: request.model,
        stream: true,
        messages: request.messages.map((m) => ({ role: m.role, content: m.text })),
      }),
    });

    if (!res.ok || !res.body) {
      yield { type: 'error', data: `Ollama HTTP ${res.status}` };
      return;
    }

    for await (const line of readSseLines(res.body)) {
      try {
        const parsed = JSON.parse(line) as { message?: { content?: string }; done?: boolean };
        if (parsed.message?.content) {
          yield { type: 'delta', data: { text: parsed.message.content } };
        }
        if (parsed.done) {
          yield { type: 'done', data: { model: request.model } };
          return;
        }
      } catch {
        // ignore
      }
    }
    yield { type: 'done', data: { model: request.model } };
  }

  async health(): Promise<ProviderHealth> {
    return {
      providerId: this.id,
      status: 'degraded',
      checkedAt: new Date().toISOString(),
      message: `Local endpoint: ${this.baseUrl}`,
    };
  }
}

export class EchoLocalProvider implements ProviderAdapter {
  readonly id = 'local-demo';
  readonly version: Semver = '0.2.0';
  readonly privacyTier = 'local-only' as const;

  async discover(): Promise<ProviderModelManifest[]> {
    return [
      {
        id: 'local-demo-v1',
        providerId: this.id,
        displayName: 'Local Demo (No API Key)',
        capabilities: ['text', 'streaming'],
        contextWindow: 32768,
      },
    ];
  }

  async *stream(request: ProviderRequest): AsyncIterable<ProviderEvent> {
    const last = request.messages[request.messages.length - 1]?.text ?? '';
    const reply = `AethexFlow Local Demo received (${request.messages.length} msg): "${last}". Add OPENAI_API_KEY, ANTHROPIC_API_KEY, or GEMINI_API_KEY in Settings or .env for live AI responses.`;
    for (const word of reply.split(' ')) {
      if (request.signal?.aborted) return;
      yield { type: 'delta', data: { text: word + ' ' } };
    }
    yield {
      type: 'usage',
      data: { inputTokens: Math.max(1, last.length), outputTokens: reply.length },
    };
    yield { type: 'done', data: { model: request.model } };
  }

  async health(): Promise<ProviderHealth> {
    return {
      providerId: this.id,
      status: 'healthy',
      checkedAt: new Date().toISOString(),
      latencyMs: 1,
      message: 'Always available offline fallback',
    };
  }
}

export class ProviderRegistry {
  private readonly adapters = new Map<string, ProviderAdapter>();

  register(adapter: ProviderAdapter): void {
    if (this.adapters.has(adapter.id)) {
      throw new Error(`Provider already registered: ${adapter.id}`);
    }
    this.adapters.set(adapter.id, adapter);
  }

  get(id: string): ProviderAdapter | undefined {
    return this.adapters.get(id);
  }

  list(): ProviderAdapter[] {
    return [...this.adapters.values()];
  }

  async models(): Promise<ProviderModelManifest[]> {
    const groups = await Promise.all(this.list().map((p) => p.discover()));
    return groups.flat();
  }

  async healthAll(): Promise<ProviderHealth[]> {
    return Promise.all(this.list().map((p) => p.health()));
  }

  async select(
    policy: RoutingPolicy = {},
    preferredModel?: string,
    hasKeyOverride = false
  ): Promise<{ adapter: ProviderAdapter; model: ProviderModelManifest }> {
    const required = policy.requiredCapabilities ?? [];
    const allModels = await this.models();
    const healthList = await this.healthAll();
    const healthById = new Map(healthList.map((h) => [h.providerId, h]));

    const candidates = allModels.filter((m) => {
      if (preferredModel && m.id !== preferredModel) return false;
      if (!required.every((c) => m.capabilities.includes(c))) return false;
      const adapter = this.adapters.get(m.providerId);
      if (!adapter) return false;
      if (policy.privacy === 'local-only' && adapter.privacyTier !== 'local-only') return false;
      const h = healthById.get(m.providerId);
      if (!preferredModel && !hasKeyOverride && h?.status === 'unconfigured') return false;
      return true;
    });

    if (candidates.length === 0) {
      throw new Error(
        preferredModel
          ? `No provider matched model "${preferredModel}"`
          : 'No healthy/configured provider matched policy'
      );
    }

    const chosen = candidates[0];
    const adapter = this.adapters.get(chosen.providerId)!;
    return { adapter, model: chosen };
  }
}
