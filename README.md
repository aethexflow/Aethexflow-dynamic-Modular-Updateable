# AethexFlow

Modular, provider-neutral AI runtime & chat platform for AethexFlow.online.

## Included in v0.2 Base

- `packages/kernel`: `ModuleRegistry` (dependency graph + lifecycle), `FeatureFlagRegistry`, `EventBus`.
- `packages/storage`: Persistent `JsonFileStore` for users, conversations, and messages.
- `packages/providers`: Cloudflare Workers AI adapter using the configurable OpenAI-compatible API, plus optional provider adapter contracts.
- `packages/api`: Runnable HTTP + SSE server (`/v1/auth/*`, `/v1/conversations/*`, `/v1/chat`, `/v1/chat/stream`, `/v1/models`, `/v1/health`) with `scrypt` password hashing and HMAC-SHA256 bearer tokens.
- Conversation history supports server-side title search, bounded pagination (`limit` up to 100), and opaque cursors through `GET /v1/conversations?search=...&limit=20&cursor=...`.
- `apps/web`: Full streaming Chat UI with conversation sidebar, model selector, login/register, and runtime settings.

## Quick Start

```bash
cp .env.example .env
pnpm install
pnpm build
pnpm test
pnpm dev:api
```

Configure `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and one or more comma-separated `CLOUDFLARE_AI_MODELS` values in `.env`. The API token remains server-side; it is never sent to the web client.
