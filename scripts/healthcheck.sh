#!/usr/bin/env bash
set -euo pipefail

url=${1:?Usage: healthcheck.sh URL}
for ((attempt = 1; attempt <= 30; attempt++)); do
  if curl --fail --silent --max-time 3 --output /dev/null "$url"; then
    exit 0
  fi
  sleep 2
done
echo "DecoTV HTTP health check failed" >&2
exit 1