# Aethi cloud runner (inactive in this release)

The account-free frontend does not call or deploy this Worker.

A user submits one supported command and only its input. In the static preview, CSV and JSON jobs run in a Web Worker on the user's tab. A video command opens Clip Launch Kit with format, length, and title prefilled. A photo command opens the existing Background Remover. These last two actions hand off work for review and use browser-local files.

## Shared backend on Cloudflare

One same-origin AethexFlow Worker routes /api/aethi/tasks and its subpaths to this Worker through an AETHI_TASKS service binding. Keep its existing authentication and route ownership. Do not place this Worker directly on the custom domain. The task Worker checks the forwarded session cookie through its AETHI_AUTH service binding at /api/account/session and reads the verified account ID from the response.

POST /api/aethi/tasks accepts { command, input }. This stores the row in a separate D1 database and queues only its random task ID. The shared Queue consumer claims rows atomically, runs the operation, and stores its result or error. GET /api/aethi/tasks/{id} always checks the caller's account in D1. The same worker pool can process jobs from many accounts. No per-account server is created. There is no remote desktop, arbitrary shell, or general local-file access.

The service requires a configured Workers deployment, D1 migration, and a queue named in wrangler.example.toml. Add the AETHI_TASKS binding to the existing edge Worker and forward the original request unchanged for these paths. Configure the account-session binding to a trusted identity backend that verifies a user's existing provider identity. The backend returns { user: { uid } } using a stable ID derived from the verified issuer and subject. Set AETHI_CONNECTED_SIGN_IN_PATH to the same-origin route that starts the existing provider flow and returns to /aethi/. Leave it unset when the connection is unavailable. A GET of /api/aethi/tasks exposes the account's own cloud task status list after authentication and enables the browser's explicit cloud option. No account is needed for local features. The preview does not provision these bindings. Cloud input is cleared when the job completes, fails, or expires. Results are readable for 24 hours. This implementation accepts up to 1 MB per cloud task, sized for D1 rows. Larger inputs can use browser processing. Actual throughput depends on Workers and Queue plan quotas and per-task work, so validate with a load test before promising concurrency.

## Diagnostics and public origins

The Worker logs structured failure categories and missing binding names, without logging user commands, input, account IDs or cookies. Unexpected request failures return a reference ID that matches the log. Enable Workers observability in the deployment configuration. Forward the original request unchanged whenever possible. If a trusted proxy changes the request URL origin, configure `AETHI_ALLOWED_ORIGINS` as a comma-separated list of exact HTTPS public origins. Do not use wildcard origins or trust arbitrary forwarded host headers. Authentication, D1 and queue bindings remain required for cloud tasks; none are required for the static frontend.
