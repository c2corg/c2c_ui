# build stage
FROM node:lts-alpine AS build-stage
WORKDIR /
COPY package*.json ./
RUN mkdir -p public
RUN npm install
COPY . .
RUN npm run build
RUN node tools/generate-health.ts

# Brotli: the static module of ngx_brotli, which serves the .br copies of the build (tools/vite-plugin-precompress.ts,
# brotli_static in docker/nginx.conf). It needs no Brotli library. A dynamic module must be built from the nginx
# sources of the OpenResty that loads it, with --with-compat as OpenResty is: the sources of the version of this image
# (the same tag as the production stage), signed by the OpenResty release key (docker/openresty-release-key.asc,
# fingerprint 25451EB088460026195BD62CB550E09EA0E98066). ngx_brotli: master, which builds with nginx >= 1.23 (its
# v1.0.0rc tag doesn't)
FROM openresty/openresty:1.31.9.1-1-bookworm AS brotli-module
ARG NGX_BROTLI_COMMIT=a71f9312c2deb28875acc7bacfdd5695a111aa53
# a failed download of ngx_brotli fails its pipe into tar
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
# a stage to build the module, thrown away: the versions of Debian's packages, which leave its mirrors at each point
# release, are not pinned
# hadolint ignore=DL3008
RUN apt-get update && apt-get install -y --no-install-recommends build-essential curl ca-certificates gpg gpgv \
  libpcre2-dev zlib1g-dev
WORKDIR /build
COPY docker/openresty-release-key.asc ./
RUN version=$(openresty -v 2>&1 | sed -n 's|.*openresty/||p') \
  && curl -fsSL -o openresty.tar.gz "https://openresty.org/download/openresty-$version.tar.gz" \
  && curl -fsSL -o openresty.tar.gz.asc "https://openresty.org/download/openresty-$version.tar.gz.asc" \
  && gpg --dearmor < openresty-release-key.asc > openresty-release-key.gpg \
  && gpgv --keyring ./openresty-release-key.gpg openresty.tar.gz.asc openresty.tar.gz \
  && mkdir openresty ngx_brotli \
  && tar xzf openresty.tar.gz --strip-components=1 -C openresty \
  && mv openresty/bundle/nginx-[0-9]*/ nginx \
  && curl -fsSL "https://github.com/google/ngx_brotli/archive/${NGX_BROTLI_COMMIT}.tar.gz" \
    | tar xz --strip-components=1 -C ngx_brotli
WORKDIR /build/nginx
RUN ./configure --with-compat --add-dynamic-module=/build/ngx_brotli/static \
  && make modules \
  && cp objs/ngx_http_brotli_static_module.so /build/

# production stage
FROM openresty/openresty:1.31.9.1-1-bookworm AS production-stage
RUN apt-get update && apt-get install -y gettext-base ca-certificates # envsubst; certificates of the API (docker/lua/c2c_head.lua)
COPY --from=build-stage /dist /usr/share/nginx/html
# loaded by docker/start.sh
COPY --from=brotli-module /build/ngx_http_brotli_static_module.so /usr/local/openresty/nginx/modules/
COPY ./docker/nginx.conf /etc/nginx/conf.d/default.conf.template
COPY ./docker/lua/c2c_head.lua /etc/nginx/lua/
COPY --chmod=755 ./docker/start.sh ./docker/runtime-config.sh /usr/local/bin/

# Default configuration
ENV PORT=80
ENV HEALTH_HTTP_PORT=8080
ENV SERVER_NAME=_
# the production load balancer speaks the PROXY protocol; set LISTEN_FLAGS to an empty value to reach the container
# directly (development)
ENV LISTEN_FLAGS=proxy_protocol

CMD ["/usr/local/bin/start.sh"]
