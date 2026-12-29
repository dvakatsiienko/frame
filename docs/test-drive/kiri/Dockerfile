FROM golang:1.27.5 AS go
FROM node:26 AS node
FROM oven/bun:1.5.0 AS bun
FROM ubuntu:26.04
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends git rsync git-crypt zsh jq python3 curl xz-utils ca-certificates procps libatomic1 libstdc++6 >/dev/null
COPY --from=go /usr/local/go /usr/local/go
COPY --from=node /usr/local /usr/local/node
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
ENV PATH=/usr/local/node/bin:/usr/local/go/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx && npm install -g --silent pnpm@12
RUN useradd -m -s /bin/bash -u 1001 runner && mkdir -p /home/runner/work && chown -R runner /home/runner
USER runner
WORKDIR /home/runner/work
