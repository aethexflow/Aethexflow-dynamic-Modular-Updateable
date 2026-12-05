# Cloudflare setup for the main AethexFlow Pages deployment

Use the existing Pages project serving aethexflow.online, Git production branch main, root repository, Node 22+, build command npm run build, output dist. Do not replace working DNS/custom domains or deploy a second Worker over all routes. Root functions/ is Pages Functions, and site/_routes.json is copied to dist/_routes.json by the existing build.

## Dashboard runtime configuration (production)
1. Bind the existing D1 database as AUDIT_DB. Apply d1/free-audit.sql and d1/device-gateway.sql in that D1 database. Both create tables if absent; do not drop data.
2. Set plain variable AETHI_DEVICE_GATEWAY_ENABLED=true.
3. Set AETHI_AI_DAILY_VISITOR_LIMIT=5 and AETHI_AI_DAILY_GLOBAL_LIMIT=100 (adjust within supported bounds after checking provider quota).
4. Generate a random secret of at least 32 characters as AUDIT_RATE_SECRET. Preserve the existing value if already configured. Never publish it.
5. To activate Aethi chat: bind Workers AI as AI and set AETHI_WORKERS_AI_MODEL to a currently available compatible text generation model OR set AETHI_OPENROUTER_KEY (encrypted secret) and AETHI_OPENROUTER_MODEL. Provider keys, billing and availability are external. Free user access is not a guarantee of zero hosting costs.
6. To activate audits, set YOUTUBE_API_KEY and PAGESPEED_API_KEY as encrypted API-restricted secrets. They are not needed for device enrollment.
7. Redeploy production after bindings/variables. Confirm Pages Functions routes /api/aethi-assistant, /api/recovery-audit, /api/aethi-device reach this project; check any existing Worker route conflicts without replacing unrelated routes. Keep preview bindings isolated if used.
8. Read AETHI-DEVICE-GATEWAY.md. Run desktop/provision_device.py from the separately supplied desktop package; apply its generated one-use INSERT in D1, privately enter the enrollment code in the desktop app and then the controller code at /aethi/#desktop. Never commit generated codes.

## Verification by Cloudflare owner
Check Pages build logs and deployed commit, /aethi/ page rendering, GET /api/aethi-assistant returning JSON provider list, GET /api/recovery-audit returning JSON capability flags, and POST /api/aethi-device with JSON {"op":"poll"} and no Authorization returning 401 once enabled. A GET on device endpoint returns 405. 503 indicates missing binding/configuration. Do not expose any credentials in logs or screenshots. Then verify desktop pairing, revocation, task revision/stop and a harmless text-file task on a non-admin Windows session with an installed local model.

The .env.example file documents names only; Cloudflare does not import it automatically. No real account-specific IDs or secrets were available. A root Wrangler config with invented IDs could override working dashboard settings, so no such config is introduced. No new billing, dependency version, compiled theme, or existing build changes.

## Wrangler for the existing project
See [WRANGLER-SETUP.md](WRANGLER-SETUP.md). Import actual account configuration before using Wrangler as the source of truth. No invented project name or database ID is committed.
