# Stage 1: Build NestJS application
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig*.json nest-cli.json ./
COPY src ./src

RUN npm run build && npm prune --omit=dev

# Stage 2: Production runtime (OpenShift arbitrary UID compatible)
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

# Support OpenShift arbitrary non-root user IDs in root group (GID 0)
RUN chgrp -R 0 /app && chmod -R g=u /app

EXPOSE 4000

USER 1001

CMD ["node", "dist/main.js"]
