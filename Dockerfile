FROM node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS node-base

FROM ghcr.io/voidzero-dev/vite-plus:1.9.0@sha256:31298f327abbf5956873e1be92ae9f3d94847c1f1c8d9232b5cee713f91fd519 AS vite-plus

FROM mwader/static-ffmpeg:9.1@sha256:dd09509d8c2152bfa601c8c20e3dd166bde906d37951b9f7e8bbd922267f5ac9 AS ffmpeg

FROM cloudflare/cloudflared:2026.12.0@sha256:cfe98613e211b393c5dd7dfd7adc4d302a16d87d7601b5f193edf343cc1e0254 AS cloudflared

FROM vite-plus AS builder

WORKDIR /app

COPY --chown=vp:vp package.json pnpm-lock.yaml pnpm-workspace.yaml .nvmrc ./
COPY --chown=vp:vp backend/package.json ./backend/
COPY --chown=vp:vp frontend/package.json ./frontend/
COPY --chown=vp:vp docs/package.json ./docs/
RUN --mount=type=cache,target=/home/vp/.local/share/pnpm/store,uid=1000,gid=1000 \
    vp install --frozen-lockfile --filter aurral --filter aurral-frontend

COPY --chown=vp:vp frontend/ ./frontend/
COPY --chown=vp:vp backend/ ./backend/
COPY --chown=vp:vp lib/ ./lib/
COPY --chown=vp:vp scripts/build-backend.mts ./scripts/
ARG APP_VERSION=unknown
ARG GITHUB_REPO=lklynet/aurral
ARG RELEASE_CHANNEL=stable
ENV VITE_APP_VERSION=$APP_VERSION
ENV VITE_GITHUB_REPO=$GITHUB_REPO
ENV VITE_RELEASE_CHANNEL=$RELEASE_CHANNEL
RUN pnpm --filter aurral-frontend run build && pnpm run build:backend

FROM vite-plus AS backend-deps

WORKDIR /app

COPY --chown=vp:vp package.json pnpm-lock.yaml pnpm-workspace.yaml .nvmrc ./
COPY --chown=vp:vp backend/package.json ./backend/
COPY --chown=vp:vp frontend/package.json ./frontend/
COPY --chown=vp:vp docs/package.json ./docs/
RUN --mount=type=cache,target=/home/vp/.local/share/pnpm/store,uid=1000,gid=1000 \
    vp install --frozen-lockfile --prod --filter aurral --filter aurral-backend && \
    rm node_modules/.modules.yaml node_modules/.pnpm-workspace-state-v1.json node_modules/.pnpm/lock.yaml && \
    mkdir -p out/app/backend && \
    mv node_modules out/app/ && \
    mv backend/node_modules out/app/backend/ && \
    find out -exec touch -hd @0 {} + && \
    cd out/app/backend && \
    node -e "require('sharp')"

# Fixed timestamps, here and in backend-deps, keep these layers byte-identical
# when a release rebuilds them, so users do not download them again. Copy them
# onto / with their parent directories: copying into /usr/local/bin or /app would
# stamp new parent directories with the build time and change every layer.
FROM node-base AS tools

RUN --mount=from=ffmpeg,target=/src \
    mkdir -p /ffmpeg/usr/local/bin && \
    cp /src/ffmpeg /ffmpeg/usr/local/bin/ && \
    find /ffmpeg -exec touch -d @0 {} +

RUN --mount=from=cloudflared,target=/src \
    mkdir -p /cloudflared/usr/local/bin && \
    cp /src/usr/local/bin/cloudflared /cloudflared/usr/local/bin/ && \
    find /cloudflared -exec touch -d @0 {} +

# Standalone Linux build. The plain "yt-dlp" asset is a zipapp that needs Python at runtime.
ADD --chmod=755 --checksum=sha256:babeaad74de6d6457ea026b3934fff8de57e0d65a353d93895957af07c427046 \
    https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.06/yt-dlp_linux \
    /yt-dlp/usr/local/bin/yt-dlp
RUN /yt-dlp/usr/local/bin/yt-dlp --version && \
    /ffmpeg/usr/local/bin/ffmpeg -version > /dev/null && \
    /cloudflared/usr/local/bin/cloudflared --version && \
    find /yt-dlp -exec touch -d @0 {} +

# Shared libraries, fonts and fontconfig for a shell-less runtime image.
# Each library is resolved with ldd, so nothing is listed by hand. The glibc and
# libstdc++ core come from the distroless base and are skipped here.
FROM node-base AS runtime-libs

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    fontconfig \
    fonts-dejavu-core \
    fonts-noto-color-emoji \
    libjemalloc2 \
    tini \
    && rm -rf /var/lib/apt/lists/* \
    && fc-cache -f

RUN set -eu; \
    root=/rootfs; \
    mkdir -p "$root"; \
    libs="$(for f in /usr/bin/tini /usr/lib/x86_64-linux-gnu/libjemalloc.so.2 /usr/lib/x86_64-linux-gnu/libfontconfig.so.1; do echo "$f"; ldd "$f" | awk '/=>/ {print $3}'; done | grep '^/' | sort -u)"; \
    for lib in $libs; do \
      case "$(basename "$lib")" in \
        libc.so.*|libm.so.*|libdl.so.*|libpthread.so.*|librt.so.*|libgcc_s.so.*|libstdc++.so.*|ld-linux*) continue ;; \
      esac; \
      cp -L --parents "$lib" "$root/"; \
    done; \
    cp -a --parents /etc/fonts /usr/share/fonts /usr/share/fontconfig /var/cache/fontconfig /etc/ssl/certs /usr/share/ca-certificates "$root/"; \
    mkdir -p "$root/config"; \
    chown 65532:65532 "$root/config"; \
    test -x "$root/usr/bin/tini"; \
    test -f "$root/usr/lib/x86_64-linux-gnu/libjemalloc.so.2"

# Shell-less runtime. The image only receives files: no RUN, no entrypoint script,
# and no package manager. The container runs node directly, with tini as init.
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:98f3e55809fbef854a14bbcfc7a83e70906ff818643b60ff1c997a1c9ff49ac9 AS runtime

WORKDIR /app

# The distroless base PATH has no /nodejs/bin, so `node` (used by the compose healthcheck) would not resolve.
ENV PATH=/nodejs/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    LD_PRELOAD=libjemalloc.so.2 \
    MALLOC_CONF=narenas:2,background_thread:true,dirty_decay_ms:1000,muzzy_decay_ms:0

COPY --link --from=runtime-libs /rootfs/ /
COPY --link --from=tools /ffmpeg/ /
COPY --link --from=tools /cloudflared/ /
COPY --link --from=tools /yt-dlp/ /
ENV AURRAL_YTDLP_ASSET=yt-dlp

COPY --link --chown=0:0 --from=backend-deps /app/out/ /

COPY --link package.json ./
COPY --link backend/ ./backend/
COPY --link lib/ ./lib/
COPY --link --from=builder /app/backend/dist ./backend/dist
COPY --link --from=builder /app/frontend/dist ./frontend/dist

ARG APP_VERSION=unknown
ENV APP_VERSION=$APP_VERSION
ARG GITHUB_REPO=lklynet/aurral
ENV GITHUB_REPO=$GITHUB_REPO

EXPOSE 3001

ENTRYPOINT ["/usr/bin/tini", "-s", "--"]
CMD ["/nodejs/bin/node", "--max-semi-space-size=4", "--optimize-for-size", "backend/dist/server.mjs"]
