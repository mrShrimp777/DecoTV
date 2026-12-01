#!/usr/bin/env bash
set -euo pipefail

compose=${1:?Usage: rollback.sh TEST_COMPOSE TEST_ENV [PREVIOUS_TEST_IMAGE]}
env_file=${2:?}
export DECOTV_RUNTIME_ENV
DECOTV_RUNTIME_ENV=$(realpath -- "$env_file")

if [[ -n ${3:-} ]]; then
  export DECOTV_IMAGE=$3
  bash "$(dirname -- "$0")/deploy.sh" "$compose" "$env_file"
else
  : "${DECOTV_IMAGE:?Use the current test image reference to resolve Compose}"
  docker compose -p decotv-cf-test -f "$compose" stop decotv
fi