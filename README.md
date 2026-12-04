# AethexFlow

A modular, provider-neutral AI runtime for AethexFlow.online.

## v0.2 foundation

This repository contains the initial release architecture:

- `packages/kernel`: module, capability, feature-flag, dependency, and lifecycle contracts.
- `packages/providers`: provider adapter contracts, model manifests, health state, and routing policy types.
- `packages/api`: framework-neutral chat and health API contracts.
- `apps/web`: reserved web application workspace.

The design keeps provider secrets, persistence, HTTP transport, and UI concerns outside the kernel so modules can be upgraded independently. Unknown capabilities and content blocks are preserved for forward compatibility.

## Development

```bash
pnpm install
pnpm typecheck
pnpm build
```
