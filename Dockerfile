# Pulse: rustig overzicht van de server en de containers. Node zonder extra pakketten.
FROM node:22-alpine
ARG BOUWDATUM=onbekend
RUN echo "bouw $BOUWDATUM" && apk upgrade --no-cache && apk add --no-cache tini tzdata
WORKDIR /app
COPY app/ /app/
RUN mkdir -p /data
ENV PULSE_PORT=5650 PULSE_DATA=/data PULSE_HOST=/host TZ=Europe/Amsterdam
EXPOSE 5650
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD wget -q -O /dev/null http://127.0.0.1:5650/logo.svg || exit 1
LABEL org.opencontainers.image.title="Pulse" org.opencontainers.image.source="https://github.com/jobberns82/pulse"
ENTRYPOINT ["/sbin/tini", "--", "node", "/app/server.js"]
