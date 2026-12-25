# Backup job image (SYS13 on Azure). Only the dump tool is taken from the official MongoDB image
# of the same version as the database; the rest is a minimal Ubuntu of the same release with
# curl, jq and OpenSSL (~100 MB instead of ~800 MB). Built from the repository's infra/ folder:
#   docker build -f infra/azure/backup/Dockerfile infra
ARG MONGO_IMAGE=mongo:7.0.50
ARG BASE_IMAGE=ubuntu:22.04
FROM ${MONGO_IMAGE} AS tools

FROM ${BASE_IMAGE}
RUN apt-get update && apt-get upgrade -y \
 && apt-get install -y --no-install-recommends curl jq openssl ca-certificates libgssapi-krb5-2 \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home-dir /nonexistent --shell /usr/sbin/nologin laprizza-backup
COPY --from=tools /usr/bin/mongodump /usr/bin/
COPY --chown=root:root --chmod=0755 azure/backup/laprizza-azure-backup.sh /usr/local/bin/laprizza-azure-backup
USER 10001
ENTRYPOINT ["/usr/local/bin/laprizza-azure-backup"]
