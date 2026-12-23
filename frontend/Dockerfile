# syntax=docker/dockerfile:1
# SEC-09: exact base images on supported releases (nginx 1.31 is the mainline branch, which nginx recommends;
# 1.27 ran on Alpine 3.21, past its end of support). Dependabot proposes the updates.
FROM node:24.24.0-alpine3.25 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31.7-alpine

# SEC-09: OS packages at their latest fixes.
USER root
RUN apk upgrade --no-cache

# SYS12: SPA replica, static files only (the entry proxy runs from infra/proxy)
COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=build /app/dist/laprizza/browser /usr/share/nginx/html

# SEC-08: the unprivileged nginx user (uid 101) of the base image, stated
# explicitly so a change of base image cannot silently run as root.
USER 101

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=5s --retries=3 \
    CMD ["wget", "-qO", "/dev/null", "-T", "5", "http://127.0.0.1:8080/"]
