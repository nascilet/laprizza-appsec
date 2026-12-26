# AI Planning Service (AI05/AI06) - SWI-Prolog HTTP server.
# Same SWI-Prolog version as the CI tests.
FROM swipl:11.1.1

# SEC-09: OS packages at their latest Debian security fixes.
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY src ./src

# Configuration comes from the environment (docker-compose / infra/.env);
# no .env file is copied into the image.
ENV PLANNING_PORT=8000

# Unprivileged user
RUN useradd --system --no-create-home --uid 10001 planning
USER planning

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 \
    CMD ["swipl", "-q", "-g", "use_module(library(http/http_open)),http_open('http://127.0.0.1:8000/health',S,[timeout(4)]),close(S)", "-t", "halt"]

CMD ["swipl", "src/main.pl"]
