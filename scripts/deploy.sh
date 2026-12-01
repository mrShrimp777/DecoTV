#!/usr/bin/env bash
set -euo pipefail

compose=${1:?Usage: deploy.sh TEST_COMPOSE TEST_ENV}
env_file=${2:?}
port=${DECOTV_PORT:-3300}
[[ "$port" =~ ^[0-9]{4,5}$ ]] && [[ "$port" != 3000 ]]
export DECOTV_PORT=$port
export DECOTV_RUNTIME_ENV
DECOTV_RUNTIME_ENV=$(realpath -- "$env_file")

docker compose -p decotv-cf-test -f "$compose" pull
docker compose -p decotv-cf-test -f "$compose" up -d
bash "$(dirname -- "$0")/healthcheck.sh" "http://127.0.0.1:$port/"