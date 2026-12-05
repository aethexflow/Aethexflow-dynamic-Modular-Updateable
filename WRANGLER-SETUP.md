# AethexFlow 1.0.0 — automatic Cloudflare Pages deployment

Production deployment runs on GitHub Actions after each push to main or a manual Run workflow from the main branch. No customer or owner Windows CMD is required.

## One-time GitHub repository configuration

Under Settings > Secrets and variables > Actions add:

Secrets:
- CLOUDFLARE_API_TOKEN — scoped to the existing account, Cloudflare Pages Edit and D1 Edit (including access necessary to read existing project configuration).
- CLOUDFLARE_ACCOUNT_ID — alternatively set it as a repository variable.

Variables:
- CLOUDFLARE_PAGES_PROJECT — exact existing Pages project name, not a new project.
- CLOUDFLARE_PRODUCTION_URL — actual HTTPS custom domain; if absent verify the project's pages.dev URL.
- CLOUDFLARE_D1_DATABASE_ID / CLOUDFLARE_D1_DATABASE_NAME — optional, only if the existing project lacks AUDIT_DB. Do not select a different database.
- AETHI_WORKERS_AI_MODEL — optional available model to bind AI, otherwise preserve existing configuration.
- AETHI_OPENROUTER_MODEL, AETHI_AI_DAILY_VISITOR_LIMIT, AETHI_AI_DAILY_GLOBAL_LIMIT — optional overrides.
- AF_MONTHLY_PRICE_USD_CENTS, AF_MONTHLY_CHECKOUT_URL, AF_MONTHLY_CHECKOUT_ENABLED — optional existing confirmed Lemon offer. Keep checkout disabled until fulfillment is ready.

Preserve existing encrypted Cloudflare secrets including AUDIT_RATE_SECRET and provider keys. If absent, create them in Cloudflare's Variables and Secrets UI before using hosted AI; never commit them. The CI workflow does not fabricate or overwrite encrypted runtime secrets.

The workflow builds without the deployment token, downloads the existing Pages configuration during the authenticated step, retains existing bindings and unset options, enables membership and the device gateway, applies additive SQL to AUDIT_DB, and uploads dist via Wrangler. Generated account configuration is gitignored and deleted at the end. Wrangler-managed settings become the source of truth when deployed. Review the existing project settings before first activation.

For an existing Git-integrated Pages project, disable its native automatic production builds if using GitHub Actions as the sole deployment owner, to avoid duplicate competing deployments. Keep the production branch main. Do not change DNS or create a new project. A direct upload can target an existing Git-integrated Pages project.

The last step checks the actual commit in version.json; HTTP 200 alone is not success. A failed step reports failure rather than claiming deployment. No payment webhook, secret provisioning, or live Aethi execution is implied by a successful upload.

Manual recovery: scripts/configure-cloudflare.py remains available to the operator, but is not required for normal deployments. This configuration is for Pages, not a standalone Worker.
