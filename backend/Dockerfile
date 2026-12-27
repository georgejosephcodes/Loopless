# docker-compose.yml uses the "dev" stage. A plain `docker build .` makes the production image.

FROM node:24-bookworm AS dev
WORKDIR /app
COPY package*.json ./
# The only install scripts here fetch MongoDB and Redis for the tests, which takes minutes.
RUN npm ci --ignore-scripts
COPY . .
EXPOSE 5000
# The ./backend/src bind mount (docker-compose.yml, for live reload) can bring in a solver
# built on the host, which fails here when the glibc versions differ. Compile it again on
# every start, so the binary always matches this container.
CMD ["sh", "-c", "rm -f src/solver/tsp && npm run dev"]

FROM node:24-bookworm AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
RUN g++ -O3 -o src/solver/tsp src/solver/tsp.cpp

FROM node:24-bookworm-slim AS production
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app ./
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 5000}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/server.js"]
