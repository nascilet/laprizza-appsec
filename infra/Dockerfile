# Deployment bundle (SYS01): carries the Compose file and the entry proxy configuration
# (SYS12) of each version, so that the server deploys and rolls back the exact
# configuration that was validated. It is never run; deploy.sh only extracts the files.
FROM scratch
COPY docker-compose.yml /bundle/docker-compose.yml
COPY proxy/nginx/ /bundle/proxy/nginx/
