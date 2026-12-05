import { randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Capability, ModuleRegistry } from '@aethexflow/kernel';
import type { ChatTurnInput, ProviderRegistry, RoutingPolicy } from '@aethexflow/providers';
import type { StorageAdapter } from '@aethexflow/storage';
import { AuthService } from './auth.js';

export { AuthService } from './auth.js';

export interface ContentBlock {
  type: string;
  data: unknown;
}

export interface ChatMessage {
  id: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: ContentBlock[];
  model?: string;
  createdAt: string;
}

export interface ChatRequest {
  conversationId?: string;
  messages: ChatMessage[];
  model?: string;
  policy?: RoutingPolicy;
  capabilities?: Capability[];
}

export interface ChatResponse {
  requestId: string;
  conversationId: string;
  message: ChatMessage;
  usage?: { inputTokens?: number; outputTokens?: number; cost?: number };
  providerId?: string;
}

export interface ApiError {
  code: string;
  message: string;
  requestId: string;
  retryable: boolean;
}

export const apiVersion = 'v1';

export function healthPayload(version: string) {
  return {
    status: 'ok' as const,
    version,
    apiVersion,
    timestamp: new Date().toISOString(),
  };
}

export interface ApiRuntimeDeps {
  version?: string;
  kernel: ModuleRegistry;
  providers: ProviderRegistry;
  storage: StorageAdapter;
  auth?: AuthService;
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    ...CORS_HEADERS,
  });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function getUserId(req: IncomingMessage, auth: AuthService): string {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const payload = auth.verifyToken(header.slice(7).trim());
    if (payload) return payload.sub;
  }
  return 'guest';
}

function extractText(msg: ChatMessage): string {
  return msg.content
    .map((b) => {
      if (typeof b.data === 'string') return b.data;
      if (b.data && typeof b.data === 'object' && 'text' in b.data) {
        return String((b.data as { text: unknown }).text);
      }
      return '';
    })
    .join('');
}

function decodeConversationCursor(value: string | null): number {
  if (!value) return 0;
  try {
    const offset = Number.parseInt(Buffer.from(value, 'base64url').toString('utf8'), 10);
    return Number.isSafeInteger(offset) && offset >= 0 ? offset : 0;
  } catch {
    return 0;
  }
}

function encodeConversationCursor(offset: number): string {
  return Buffer.from(String(offset), 'utf8').toString('base64url');
}

export function createApiHandler(deps: ApiRuntimeDeps) {
  const version = deps.version ?? '0.2.0';
  const auth = deps.auth ?? new AuthService(process.env.AUTH_SECRET ?? randomBytes(32).toString('hex'));

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const requestId = randomUUID();
    const url = new URL(req.url ?? '/', 'http://localhost');
    const method = (req.method ?? 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    try {
      // Health & Discovery
      if (method === 'GET' && url.pathname === '/v1/health') {
        sendJson(res, 200, {
          ...healthPayload(version),
          modules: deps.kernel.list(),
          providers: await deps.providers.healthAll(),
        });
        return;
      }

      if (method === 'GET' && url.pathname === '/v1/models') {
        sendJson(res, 200, { apiVersion, models: await deps.providers.models() });
        return;
      }

      // Auth
      if (method === 'POST' && url.pathname === '/v1/auth/register') {
        const body = await readJson(req);
        const email = String(body.email ?? '').trim();
        const password = String(body.password ?? '');
        const name = String(body.name ?? '');
        if (!email.includes('@') || password.length < 6) {
          sendJson(res, 400, { code: 'INVALID_INPUT', message: 'Valid email and password (>=6 chars) required', requestId, retryable: false });
          return;
        }
        const user = await deps.storage.createUser({
          email,
          name,
          passwordHash: auth.hashPassword(password),
          role: 'user',
        });
        const token = auth.signToken({ sub: user.id, email: user.email, role: user.role });
        sendJson(res, 201, { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
        return;
      }

      if (method === 'POST' && url.pathname === '/v1/auth/login') {
        const body = await readJson(req);
        const email = String(body.email ?? '').trim();
        const password = String(body.password ?? '');
        const user = await deps.storage.findUserByEmail(email);
        if (!user || !auth.verifyPassword(password, user.passwordHash)) {
          sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Invalid credentials', requestId, retryable: false });
          return;
        }
        const token = auth.signToken({ sub: user.id, email: user.email, role: user.role });
        sendJson(res, 200, { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
        return;
      }

      if (method === 'GET' && url.pathname === '/v1/auth/me') {
        const userId = getUserId(req, auth);
        if (userId === 'guest') {
          sendJson(res, 200, { authenticated: false, user: { id: 'guest', name: 'Guest', role: 'user' } });
          return;
        }
        const user = await deps.storage.findUserById(userId);
        if (!user) {
          sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'User not found', requestId, retryable: false });
          return;
        }
        sendJson(res, 200, { authenticated: true, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
        return;
      }

      // Conversations
      const userId = getUserId(req, auth);

      if (method === 'GET' && url.pathname === '/v1/conversations') {
        const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
        const requestedLimit = Number.parseInt(url.searchParams.get('limit') ?? '20', 10);
        const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 20;
        const all = await deps.storage.listConversations(userId);
        const filtered = search
          ? all.filter((conversation) => conversation.title.toLowerCase().includes(search))
          : all;
        const offset = Math.min(decodeConversationCursor(url.searchParams.get('cursor')), filtered.length);
        const conversations = filtered.slice(offset, offset + limit);
        const nextOffset = offset + conversations.length;
        sendJson(res, 200, {
          conversations,
          nextCursor: nextOffset < filtered.length ? encodeConversationCursor(nextOffset) : null,
          total: filtered.length,
        });
        return;
      }

      if (method === 'POST' && url.pathname === '/v1/conversations') {
        const body = await readJson(req);
        const conv = await deps.storage.createConversation({
          userId,
          title: String(body.title ?? 'New Chat'),
          model: typeof body.model === 'string' ? body.model : undefined,
        });
        sendJson(res, 201, { conversation: conv });
        return;
      }

      const convMatch = url.pathname.match(/^\/v1\/conversations\/([^/]+)$/);
      if (convMatch) {
        const convId = decodeURIComponent(convMatch[1]);
        if (method === 'GET') {
          const found = await deps.storage.getConversation(convId, userId);
          if (!found) {
            sendJson(res, 404, { code: 'NOT_FOUND', message: 'Conversation not found', requestId, retryable: false });
            return;
          }
          sendJson(res, 200, found);
          return;
        }
        if (method === 'DELETE') {
          const deleted = await deps.storage.deleteConversation(convId, userId);
          sendJson(res, deleted ? 200 : 404, { deleted });
          return;
        }
      }

      // Chat & Streaming Chat
      if (method === 'POST' && (url.pathname === '/v1/chat' || url.pathname === '/v1/chat/stream')) {
        const isStream = url.pathname === '/v1/chat/stream';
        const body = (await readJson(req)) as unknown as Partial<ChatRequest>;
        if (!Array.isArray(body.messages) || body.messages.length === 0) {
          sendJson(res, 400, { code: 'INVALID_REQUEST', message: 'messages must be a non-empty array', requestId, retryable: false });
          return;
        }

        // Provider credentials remain server-side. The browser cannot override them.
        const keyOverride = undefined;
        const policy: RoutingPolicy = {
          ...body.policy,
          requiredCapabilities: body.capabilities ?? body.policy?.requiredCapabilities,
        };
        const { adapter, model } = await deps.providers.select(policy, body.model, Boolean(keyOverride));

        let conversationId = body.conversationId;
        if (!conversationId) {
          const created = await deps.storage.createConversation({
            userId,
            title: 'New Chat',
            model: model.id,
            providerId: adapter.id,
          });
          conversationId = created.id;
        } else {
          const existing = await deps.storage.getConversation(conversationId, userId);
          if (!existing) {
            const created = await deps.storage.createConversation({
              userId,
              title: 'New Chat',
              model: model.id,
              providerId: adapter.id,
            });
            conversationId = created.id;
          }
        }

        const lastUserMsg = body.messages[body.messages.length - 1];
        const userText = extractText(lastUserMsg);
        await deps.storage.appendMessage({
          conversationId,
          role: lastUserMsg.role,
          text: userText,
        });

        const turns: ChatTurnInput[] = body.messages.map((m) => ({
          role: m.role,
          text: extractText(m),
        }));

        const controller = new AbortController();
        req.on('close', () => controller.abort());

        if (isStream) {
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
            ...CORS_HEADERS,
          });
          res.write(`event: meta\ndata: ${JSON.stringify({ requestId, conversationId, model: model.id, providerId: adapter.id })}\n\n`);

          let fullText = '';
          let usage: ChatResponse['usage'];

          for await (const event of adapter.stream({
            model: model.id,
            messages: turns,
            apiKeyOverride: keyOverride,
            signal: controller.signal,
          })) {
            if (event.type === 'delta') {
              const txt = (event.data as { text?: string }).text ?? '';
              fullText += txt;
              res.write(`event: delta\ndata: ${JSON.stringify({ text: txt })}\n\n`);
            } else if (event.type === 'usage') {
              usage = event.data as ChatResponse['usage'];
              res.write(`event: usage\ndata: ${JSON.stringify(usage)}\n\n`);
            } else if (event.type === 'error') {
              res.write(`event: error\ndata: ${JSON.stringify({ message: String(event.data) })}\n\n`);
              res.end();
              return;
            }
          }

          if (fullText) {
            await deps.storage.appendMessage({
              conversationId,
              role: 'assistant',
              text: fullText,
              model: model.id,
              providerId: adapter.id,
              usage,
            });
          }
          res.write(`event: done\ndata: ${JSON.stringify({ conversationId, model: model.id })}\n\n`);
          res.end();
          return;
        }

        // Non-streaming JSON response
        let text = '';
        let usage: ChatResponse['usage'];
        for await (const event of adapter.stream({
          model: model.id,
          messages: turns,
          apiKeyOverride: keyOverride,
          signal: controller.signal,
        })) {
          if (event.type === 'delta') text += (event.data as { text?: string }).text ?? '';
          else if (event.type === 'usage') usage = event.data as ChatResponse['usage'];
          else if (event.type === 'error') {
            sendJson(res, 502, { code: 'PROVIDER_ERROR', message: String(event.data), requestId, retryable: true });
            return;
          }
        }

        const saved = await deps.storage.appendMessage({
          conversationId,
          role: 'assistant',
          text,
          model: model.id,
          providerId: adapter.id,
          usage,
        });

        const response: ChatResponse = {
          requestId,
          conversationId,
          providerId: adapter.id,
          usage,
          message: {
            id: saved.id,
            role: 'assistant',
            model: model.id,
            createdAt: saved.createdAt,
            content: [{ type: 'text', data: { text } }],
          },
        };
        sendJson(res, 200, response);
        return;
      }

      sendJson(res, 404, { code: 'NOT_FOUND', message: `Route not found: ${method} ${url.pathname}`, requestId, retryable: false });
    } catch (error) {
      sendJson(res, 500, {
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : String(error),
        requestId,
        retryable: false,
      });
    }
  };
}
