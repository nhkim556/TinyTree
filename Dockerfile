# Build stage: compile TypeScript Post Office server
FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@12.21.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.server.json ./
COPY server ./server
COPY src/shared ./src/shared

RUN pnpm install --frozen-lockfile --ignore-scripts
RUN pnpm exec tsc -p tsconfig.server.json

# Runtime stage: minimal production image with only ws + compiled server
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4310
ENV TINYXMAS_POST_DATA=/app/data/post-data.json

RUN npm install --no-save ws@^8.23.1
COPY --from=builder /app/out/server ./out/server
RUN mkdir -p /app/data

EXPOSE 4310

CMD ["node", "out/server/server/index.js"]
