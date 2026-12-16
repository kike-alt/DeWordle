#!/usr/bin/env bash
# Checks security headers and rate limiting, then runs `nginx -t` on each
# config inside the official image. Nothing is started.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
dir="$root/infra/nginx"

for needle in X-Frame-Options X-Content-Type-Options limit_req_zone; do
  grep -rq -- "$needle" "$dir" || { echo "Missing $needle in infra/nginx" >&2; exit 1; }
done

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=localhost" \
  -keyout "$work/dewordle.key" -out "$work/dewordle.crt" >/dev/null 2>&1

for conf in "$dir"/*.conf "$dir"/*.conf.template; do
  [ -e "$conf" ] || continue
  sed -e 's/{{DOMAIN}}/localhost/g' -e 's/{{API_PORT}}/3001/g' "$conf" > "$work/site.conf"
  echo "Testing $conf"
  docker run --rm \
    -v "$work/site.conf:/etc/nginx/conf.d/default.conf:ro" \
    -v "$work/dewordle.crt:/etc/ssl/certs/dewordle.crt:ro" \
    -v "$work/dewordle.key:/etc/ssl/private/dewordle.key:ro" \
    nginx:1.27-alpine nginx -t
done
