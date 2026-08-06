# syntax=docker/dockerfile:1.7

FROM node:22-alpine

RUN addgroup -S redirect && adduser -S -G redirect redirect
WORKDIR /opt/redirect
COPY --chown=redirect:redirect server.mjs ./server.mjs

ENV NODE_ENV=production \
    HOST=0.0.0.0

EXPOSE 8080
USER redirect:redirect
CMD ["node", "server.mjs"]
