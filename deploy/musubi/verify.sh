#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${MUSUBI_BASE_URL:-https://musubi.futago.dev}"
TOKEN="${MUSUBI_API_TOKEN:?set MUSUBI_API_TOKEN}"

code="$(curl -fsS -o /dev/null -w '%{http_code}' --max-time 15 "${BASE_URL}/")"
[ "$code" = "200" ] || { echo "FAIL dashboard=$code"; exit 1; }
echo "PASS dashboard=200"

peers_body="$(mktemp)"
trap 'rm -f "$peers_body"' EXIT
code="$(curl -sS -o "$peers_body" -w '%{http_code}' --max-time 15 \
  -H "Authorization: Token ${TOKEN}" \
  -H "Accept: application/json" \
  "${BASE_URL}/api/peers")"
[ "$code" = "200" ] || { echo "FAIL api/peers=$code"; exit 1; }
echo "PASS api/peers=200"

if [ -n "${MUSUBI_EXPECT_PEERS:-}" ]; then
  for peer in $MUSUBI_EXPECT_PEERS; do
    if ! grep -q "\"name\":\"${peer}\"" "$peers_body"; then
      echo "FAIL peer missing: ${peer}"
      exit 1
    fi
  done
  echo "PASS expected peers present"
fi
