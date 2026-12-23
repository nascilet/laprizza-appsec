FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine

# SYS12: SPA replica, static files only (the entry proxy runs from infra/proxy)
COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=build /app/dist/laprizza/browser /usr/share/nginx/html

EXPOSE 8080
