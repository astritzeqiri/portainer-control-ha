FROM node:24-alpine AS build
WORKDIR /app
COPY app/package.json app/package-lock.json app/.npmrc ./
RUN npm ci
COPY app ./
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
ARG BUILD_VERSION=0.1.8
ARG BUILD_ARCH
LABEL io.hass.version="$BUILD_VERSION" io.hass.type="app" io.hass.arch="$BUILD_ARCH"
WORKDIR /app
COPY --from=build /app /app
COPY config.json /app/config.json
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "/app/server.js"]
