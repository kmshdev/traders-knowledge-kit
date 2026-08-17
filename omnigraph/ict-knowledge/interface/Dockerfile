# syntax=docker/dockerfile:1.7

FROM node:22-trixie-slim AS interface-build

WORKDIR /work/interface
COPY package.json package-lock.json ./
RUN npm ci
COPY . ./
RUN npm run build \
    && npm prune --omit=dev

FROM node:22-trixie-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system interface \
    && useradd --system --gid interface --create-home \
       --home-dir /var/lib/interface --shell /bin/sh interface

WORKDIR /opt/ict-knowledge
COPY --from=interface-build --chown=interface:interface /work/interface/package.json /work/interface/package-lock.json interface/
COPY --from=interface-build --chown=interface:interface /work/interface/node_modules interface/node_modules
COPY --from=interface-build --chown=interface:interface /work/interface/dist interface/dist
COPY --from=interface-build --chown=interface:interface /work/interface/public interface/public
COPY --from=interface-build --chown=interface:interface /work/interface/fixtures interface/fixtures
COPY --from=interface-build --chown=interface:interface /work/interface/ict-knowledge.notebook.yaml interface/ict-knowledge.notebook.yaml
COPY --chmod=0755 railway-start.sh /usr/local/bin/ict-knowledge-interface-start

ENV NODE_ENV=production \
    INTERFACE_HOST=0.0.0.0 \
    OMNIGRAPH_DEFAULT_BRANCH=main \
    OMNIGRAPH_GRAPH_ID=ict-knowledge

EXPOSE 8080
USER interface:interface
WORKDIR /var/lib/interface
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-8080}/healthz" >/dev/null || exit 1
CMD ["/usr/local/bin/ict-knowledge-interface-start"]

