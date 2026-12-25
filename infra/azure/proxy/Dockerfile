# Entry proxy image for Azure Container Apps. Built from the repository's infra/ folder:
#   docker build -f infra/azure/proxy/Dockerfile infra
# Unlike the self-hosted proxy (official image + mounted configuration, INF-08), this image is
# rebuilt with every release, so its OS packages are upgraded and scanned like the others.
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.31.7-alpine
FROM ${NGINX_IMAGE}
USER root
RUN apk upgrade --no-cache && install -d -m 0755 /etc/nginx/laprizza
COPY --chown=root:root --chmod=0644 azure/proxy/proxy.conf /etc/nginx/laprizza/proxy.conf
COPY --chown=root:root --chmod=0644 proxy/nginx/spa-security-headers.conf /etc/nginx/laprizza/spa-security-headers.conf
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD ["wget", "-qO", "/dev/null", "http://127.0.0.1:8081/health"]
CMD ["nginx", "-c", "/etc/nginx/laprizza/proxy.conf", "-g", "daemon off;"]
