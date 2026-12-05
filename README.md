# AethexFlow 1.0.0
Canonical production repository. React + TypeScript workspace shell, manifest-driven independent blocks, Cloudflare Pages Functions, D1, and optional R2 independent module releases. AethexFlow is the Brain; Aethi is the authorized executor.

- apps/web: React/TypeScript production shell.
- packages/kernel, providers, api, storage: existing standalone Node runtime and contracts retained; not deployed as a Node server on Pages.
- site/modules: executable UI blocks with manifests, chat, media preview, membership, Aethi, API/MCP status and tools.
- functions: Pages API runtime, provider adapters, authorized basic MCP endpoint, device pairing, membership.
- aethi-local, aethi-cloud: existing companion and worker retained.
- site: existing tools and recovered compiled assets retained for compatibility.

## Deployment
Use the existing Pages project and production domain, not a same-name Worker. GitHub Actions installs with pnpm, builds and deploys via Wrangler Pages. No pnpm cache is enabled before a lockfile exists. Configure secrets CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID and variables CLOUDFLARE_PAGES_PROJECT, CLOUDFLARE_D1_DATABASE_ID, CLOUDFLARE_D1_DATABASE_NAME, CLOUDFLARE_PRODUCTION_URL. Use the existing resources. Configure model lists and provider keys in Pages variables and secrets. Preserve existing API routes when replacing stale frontend routing.

## Independent block updates
Initial full deployment must include R2 binding MODULE_RELEASES and D1 migration. Set CLOUDFLARE_MODULE_BUCKET to an existing R2 bucket, allow deployment token R2 and D1 edit. Commits containing only block index.mjs or manifest.json changes publish only those blocks to R2 and activate immutable releases in D1, without Pages deployment. Refresh blocks to load new revisions. Shell, backend or shared dependency changes require full deployment. Manual rollback mode uses a known revision. Only trusted operator-authored self-contained modules may be published. Existing active release overrides remain authoritative until republished or rolled back.

## Scope
The provider registry is configuration-driven. MCP supports basic authorized stateless tool listing/calls, not external MCP connector discovery or automatic model tool invocation. Existing Node kernel and Pages runtime are retained separately; no unified runtime claimed. No live deployment, provider credentials or manual test result verified.
