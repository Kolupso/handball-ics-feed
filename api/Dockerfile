# Two stages: the first one builds, the second one runs.
# Only what the second stage copies ends up in the final image, so the compiler,
# the test tools and the TypeScript sources stay out of it.

# ---------- Stage 1: build ----------
FROM node:24-slim AS build
WORKDIR /app

# Copy only the package files first. Docker caches every step, so as long as these
# two files do not change, the slow "npm ci" is reused on the next build.
COPY package.json package-lock.json ./
RUN npm ci

# Now the code, then compile TypeScript to JavaScript in dist/
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npx tsc -p tsconfig.build.json

# ---------- Stage 2: run ----------
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production

# Production dependencies only (hono, supabase, zod); no TypeScript, no Vitest.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# The compiled JavaScript from stage 1
COPY --from=build /app/dist ./dist

# The node image comes with a user called "node". Running as that user instead of root
# means a bug in the app cannot change anything else in the container.
USER node

# Documentation only: the app listens on 3000. compose.yaml does the real port mapping.
EXPOSE 3000

# Run node directly (not "npm start") so Docker's stop signal reaches the app.
# Settings come from environment variables that compose.yaml passes in, not from a .env file in the image.
CMD ["node", "dist/server.js"]
