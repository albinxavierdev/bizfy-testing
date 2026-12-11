FROM mcr.microsoft.com/playwright:v1.65.0-noble
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm web:build
ENV NODE_ENV=production HOST=0.0.0.0 PORT=7400
EXPOSE 7400
CMD ["pnpm", "server:start"]
