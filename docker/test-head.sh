#!/bin/sh
# Smoke test of the head tags and statuses of the document pages (docker/lua/c2c_head.lua) in the image, against a fake
# API (a route, a deleted document, 404 otherwise) reached through C2C_HEAD_API_URL (the public API URL doesn't exist).
# Then a container with an invalid C2C_HEAD_API_URL must start without it.
# Needs Docker, python3 and curl; run from the repository root:
#
#   docker build -t c2c_ui:test . && docker/test-head.sh c2c_ui:test
set -eu

image="$1"
api_port=8081
ui_port=8090
api_dir=$(mktemp -d)
container=""

cleanup() {
  [ -n "$container" ] && docker rm -f "$container" > /dev/null
  [ -n "${api_pid:-}" ] && kill "$api_pid"
  rm -rf "$api_dir"
}
trap cleanup EXIT

fail() {
  echo "test-head.sh: $*" >&2
  [ -n "$container" ] && docker logs "$container" >&2
  exit 1
}

# the fake API: /routes/57?cook=fr is the cooked route fixture, /routes/59 a deleted document (410), any other document
# is a 404
cp src/js/apis/c2c/fixtures/route-cooked.json "$api_dir/route-57.json"
cat > "$api_dir/api.py" << 'EOF'
import http.server, sys

ROUTE = open(sys.argv[2], 'rb').read()


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split('?')[0]
        status, body = (200, ROUTE) if path == '/routes/57' else (410, b'{}') if path == '/routes/59' else (404, b'{}')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


http.server.HTTPServer(('127.0.0.1', int(sys.argv[1])), Handler).serve_forever()
EOF
python3 "$api_dir/api.py" "$api_port" "$api_dir/route-57.json" > /dev/null 2>&1 &
api_pid=$!

container=$(docker run -d --network host -e PORT="$ui_port" -e HEALTH_HTTP_PORT=8091 -e LISTEN_FLAGS= \
  -e C2C_API_URL=https://api.invalid -e C2C_HEAD_API_URL="http://127.0.0.1:$api_port" \
  -e C2C_MEDIA_URL=https://media.example.org "$image")

for _ in $(seq 30); do
  curl -sf "http://127.0.0.1:$ui_port/health" > /dev/null && break
  sleep 1
done

page() {
  curl -sf "http://127.0.0.1:$ui_port$1" || fail "GET $1 failed"
}

# the status of a page (index.html whatever the status: no -f)
status() {
  curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$ui_port$1"
}

html=$(page /routes/57/fr/e2e-voie)
echo "$html" | grep -q '<title>E2E sommet : E2E voie - Camptocamp.org</title>' || fail "no document title: $html"
echo "$html" | grep -q '<meta property="og:title" content="E2E sommet : E2E voie" id="meta-og-title" />' ||
  fail "no og:title: $html"
echo "$html" | grep -q '__CSP_NONCE__' && fail "CSP nonce placeholder left: $html"
# the runtime configuration inline, with the nonce of the request, instead of a request to /config.js (#4881)
echo "$html" | grep -Eq '<script nonce="[^"_]+" data-c2c-config>window\.CAMPTOCAMP_RUNTIME_CONFIG = \{.*api: "https://api\.invalid"' ||
  fail "runtime configuration not inline: $html"
echo "$html" | grep -q 'src="/config.js"' && fail "index.html still loads /config.js: $html"

# the module worker of the 3D view (MapLibre) is served as JavaScript, the other assets keep their types
content_type() {
  curl -sf -o /dev/null -w '%{content_type}' "http://127.0.0.1:$ui_port$1" || fail "GET $1 failed"
}
for asset in $(docker exec "$container" ls /usr/share/nginx/html/assets); do
  case "$asset" in
    *.mjs) expected=text/javascript ;;
    *.js) expected=application/javascript ;;
    *.css) expected=text/css ;;
    *) continue ;;
  esac
  type=$(content_type "/assets/$asset")
  [ "${type%%;*}" = "$expected" ] || fail "/assets/$asset served as $type, not $expected"
done
docker exec "$container" ls /usr/share/nginx/html/assets | grep -q '\.mjs$' || fail "no .mjs asset to check"

# the Brotli copies of the build (tools/vite-plugin-precompress.ts, brotli_static) to the browsers accepting Brotli,
# with the type of the file; gzip (compressed by nginx) to the others, nothing to the ones accepting neither
# (curl apart from the pipe: sh has no pipefail, a failed request would give no headers, so no Content-Encoding)
headers() {
  response=$(curl -sf -o /dev/null -D - -H "Accept-Encoding: $2" "http://127.0.0.1:$ui_port$1") || fail "GET $1 failed"
  printf '%s\n' "$response" | tr -d '\r' | tr '[:upper:]' '[:lower:]'
}
assets=$(docker exec "$container" ls /usr/share/nginx/html/assets)
for pattern in '^index-.*\.js$' '\.mjs$' '^translations-fr-.*\.json$' '\.css$'; do
  asset=$(echo "$assets" | grep -E "$pattern" | while read -r file; do
    echo "$assets" | grep -qxF "$file.br" && echo "$file" && break
  done)
  [ -n "$asset" ] || fail "no Brotli copy of an asset matching $pattern"
  br_size=$(docker exec "$container" stat -c %s "/usr/share/nginx/html/assets/$asset.br")
  type=$(content_type "/assets/$asset")
  br=$(headers "/assets/$asset" 'gzip, deflate, br')
  echo "$br" | grep -q '^content-encoding: br$' || fail "/assets/$asset not sent with Brotli: $br"
  echo "$br" | grep -q "^content-length: $br_size$" || fail "/assets/$asset: not its Brotli copy ($br_size B): $br"
  echo "$br" | grep -qF "content-type: $type" || fail "/assets/$asset: Brotli copy not served as $type: $br"
  echo "$br" | grep -q '^vary: accept-encoding$' || fail "/assets/$asset: no Vary: Accept-Encoding: $br"
  gz=$(headers "/assets/$asset" 'gzip')
  echo "$gz" | grep -q '^content-encoding: gzip$' || fail "/assets/$asset not sent with gzip: $gz"
  identity=$(headers "/assets/$asset" 'identity')
  echo "$identity" | grep -q '^content-encoding' &&
    fail "/assets/$asset compressed for a client accepting none: $identity"
done

# security headers (docker/nginx.conf) on a page and on an asset: a location with its own add_header would drop them
for path in /routes/57/fr "/assets/$(echo "$assets" | grep -m1 '\.css$')"; do
  response=$(headers "$path" 'identity')
  for header in 'x-content-type-options: nosniff' 'x-frame-options: deny' 'content-security-policy: ' \
    'permissions-policy: camera=(self), geolocation=(self), microphone=()'; do
    echo "$response" | grep -qF "$header" || fail "$path: no $header: $response"
  done
done

# a document the API doesn't have: its status, with index.html (the app shows its not-found or deleted message)
[ "$(status /routes/58/fr)" = 404 ] || fail "/routes/58/fr: not a 404"
[ "$(status /routes/59/fr/deleted)" = 410 ] || fail "/routes/59/fr/deleted: not a 410"
curl -s "http://127.0.0.1:$ui_port/routes/59/fr" | grep -q '<title>Camptocamp.org</title>' ||
  fail "/routes/59/fr: no index.html with the 410"

# from the cache this time: the fake API is gone
kill "$api_pid"
api_pid=""
page /routes/57/fr | grep -q 'id="meta-og-title"' || fail "document tags not cached"
[ "$(status /routes/59/fr)" = 410 ] || fail "/routes/59/fr: 410 not cached"
# no API: not known as missing, a 200
[ "$(status /routes/60/fr)" = 200 ] || fail "/routes/60/fr without the API: not a 200"

# no API, no document, or not a document page: index.html as it is
for path in /routes/60/fr /routes /routes/edit/57/fr /; do
  html=$(page "$path")
  echo "$html" | grep -q 'id="meta-og-title"' && fail "document tags on $path: $html"
  echo "$html" | grep -q '<title>Camptocamp.org</title>' || fail "no index.html on $path: $html"
done

# invalid values: an empty address (as left by a composition variable not set), and one that would break out of the
# nginx string. The container starts anyway, warns, and serves index.html as it is (the public API URL doesn't exist).
docker rm -f "$container" > /dev/null
for bad in 'http://:8080' 'http://x"; return 200 "'; do
  container=$(docker run -d --network host -e PORT="$ui_port" -e HEALTH_HTTP_PORT=8091 -e LISTEN_FLAGS= \
    -e C2C_API_URL=https://api.invalid -e C2C_HEAD_API_URL="$bad" -e C2C_MEDIA_URL=https://media.example.org "$image")
  for _ in $(seq 30); do
    curl -sf "http://127.0.0.1:$ui_port/health" > /dev/null && break
    sleep 1
  done
  html=$(page /routes/57/fr)
  echo "$html" | grep -q '<title>Camptocamp.org</title>' || fail "C2C_HEAD_API_URL=$bad: no index.html: $html"
  echo "$html" | grep -q 'id="meta-og-title"' && fail "C2C_HEAD_API_URL=$bad: document tags: $html"
  docker logs "$container" 2>&1 | grep -q 'C2C_HEAD_API_URL ignored' || fail "C2C_HEAD_API_URL=$bad: no warning"
  docker rm -f "$container" > /dev/null
  container=""
done

echo "test-head.sh: ok"
