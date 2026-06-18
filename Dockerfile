ARG BUILD_FROM=ghcr.io/hassio-addons/base:14.3.3
FROM ${BUILD_FROM}

RUN apk add --no-cache nodejs npm

WORKDIR /app
COPY app/package.json /app/
COPY app/package-lock.json /app/
COPY app/.npmrc /app/.npmrc
RUN npm ci || npm install

COPY app /app
COPY config.json /app/config.json
RUN npm run build && npm prune --omit=dev
RUN mkdir -p /etc/services.d/portainer-control
COPY run.sh /etc/services.d/portainer-control/run
RUN chmod +x /etc/services.d/portainer-control/run

EXPOSE 8080
