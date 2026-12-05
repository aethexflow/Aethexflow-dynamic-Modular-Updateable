# Aethi first: free AI workspace

The existing /aethi/ page keeps its original local commands, history, styling and editor handoffs. It adds optional hosted AI conversation, original 302 recipes + 240 playbooks loaded from the existing catalogs, search/category filters, prompt handoff and explicit tool links. Local text file attachments are sent only when the user submits a hosted message. Conversation is in tab memory (export optional), not persisted server-side by this application. Provider retention policies may apply. Aethi Local's existing Ollama companion now offers general text responses and the original launch-draft JSON mode. The production build packages the updated companion.

## Activation (Cloudflare Pages)
Existing public site remains free and accountless. Bind the same D1 database as AUDIT_DB and apply d1/free-audit.sql if not already applied. Set AUDIT_RATE_SECRET to a random secret of at least 32 characters. Use either/both:
- Workers AI binding AI, plus AETHI_WORKERS_AI_MODEL set to an available chat/text generation model (choose in Cloudflare).
- AETHI_OPENROUTER_KEY as encrypted secret and AETHI_OPENROUTER_MODEL set to an available text chat model; choose a free model if desired. No client-provided model or endpoint and no automatic provider fallback.
- Optional AETHI_AI_DAILY_VISITOR_LIMIT (default 5), AETHI_AI_DAILY_GLOBAL_LIMIT (default 100). Daily UTC, IP-derived HMAC shared by visitors behind one IP; provider errors count. Run the same seven-day quota retention cleanup documented in RECOVERY-UPDATE.md. Provider limits/charges are separate; free to user does not guarantee free provider usage. Maximum 1000 generated tokens/request, 24,000 characters total context.
- Pages Function /api/aethi-assistant; existing audit API route retained. If external Worker intercepts /api/*, ensure both routes reach Pages. The GET endpoint lists only configured providers and public model identifiers.
- No keys in browser code; no accounts or subscriptions. Hosted provider disabled if D1 or secret missing. Do not enable without provider spend controls.

## Scope
Adapted intent hints and honesty/privacy instructions from R8.6 orchestrator and provider sources. The recovered classifier, full multi-provider legacy engine, arbitrary tool execution, browser control, external connectors, remote automation, APK builds, and GGUF model weights are not integrated here. Templates do not confer capabilities. General local Ollama requests are single-turn; hosted chat includes bounded recent messages. No build, test or live deployment performed. This update is for current GitHub main; live subdomain source/theme and deployment remain unconfirmed.
