#!/usr/bin/env bash
set -euo pipefail
umask 077

destination=${1:?Usage: backup.sh DEST COMPOSE ENV CONTAINER DATA_SNAPSHOT}
compose=${2:?}
runtime_env=${3:?}
container=${4:?}
snapshot=${5:?Provide a consistent storage export or snapshot file}
test -s "$snapshot"
test -f "$compose"
test -f "$runtime_env"

mkdir -m 700 -- "$destination"
install -m 600 -- "$compose" "$destination/compose.yml"
install -m 600 -- "$runtime_env" "$destination/runtime.env"
install -m 600 -- "$snapshot" "$destination/storage.snapshot"
docker inspect "$container" > "$destination/container.json"
image_id=$(docker inspect --format '{{.Image}}' "$container")
docker image inspect "$image_id" > "$destination/image.json"
docker image save "$image_id" -o "$destination/image.tar"
(
  cd -- "$destination"
  sha256sum compose.yml runtime.env storage.snapshot container.json image.json image.tar > SHA256SUMS
)