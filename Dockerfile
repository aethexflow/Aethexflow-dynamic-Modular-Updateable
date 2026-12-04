FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.18.3 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/kernel/package.json packages/kernel/
COPY packages/storage/package.json packages/storage/
COPY packages/providers/package.json packages/providers/
COPY packages/api/package.json packages/api/
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile=false

COPY . .
RUN pnpm build

EXPOSE 8787
CMD ["node", "packages/api/dist/server.js"]
