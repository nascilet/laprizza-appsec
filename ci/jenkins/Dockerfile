# Local Jenkins that runs the repository's Jenkinsfile: controller and "docker" agent in one,
# configured as code (casc.yaml), so the pipeline can be checked without a Jenkins server.
# Start it with ci/jenkins/run.sh.
FROM docker:28.5-cli AS docker
FROM node:24.19-trixie-slim AS node

FROM jenkins/jenkins:2.580.3-lts-jdk21@sha256:161ec15b027ea80911256552191034bf2aaede1aa39dd06ca1fef60d9b585be5
USER root
# Tools the Jenkinsfile expects on its agent: Docker CLI with BuildKit and Compose, Node.js 24, Python 3 and the
# system libraries of Playwright's Chromium (CSP smoke test)
COPY --from=docker /usr/local/bin/docker /usr/local/bin/docker
# Plugins: buildx (the images use COPY --chmod, which the legacy builder refuses) and
# compose (security/dast/stack.sh starts the application for DAST)
COPY --from=docker /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && apt-get update \
    && apt-get install -y --no-install-recommends python3 openssl \
    && npx -y playwright@1.65.1 install-deps chromium \
    && rm -rf /var/lib/apt/lists/* /root/.npm
USER jenkins
COPY plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt
COPY casc.yaml /usr/share/jenkins/ref/casc.yaml
ENV CASC_JENKINS_CONFIG=/usr/share/jenkins/ref/casc.yaml \
    JAVA_OPTS="-Djenkins.install.runSetupWizard=false -Dhudson.plugins.git.GitSCM.ALLOW_LOCAL_CHECKOUT=true"
