#!/usr/bin/env bash
# PostgreSQL for local development, in Docker (port 5440, data kept in a named volume).
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=lwm-testing-postgres
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}"

case "${1:-up}" in
  up)
    if docker ps --format '{{.Names}}' | grep -qx "$NAME"; then echo "$NAME already running"; exit 0; fi
    if docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then docker start "$NAME" >/dev/null
    else
      docker run -d --name "$NAME" \
        -e POSTGRES_USER=lwm -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" -e POSTGRES_DB=lwm_testing \
        -p 127.0.0.1:5440:5432 -v lwm-testing-pgdata:/var/lib/postgresql/data \
        postgres:16-alpine >/dev/null
    fi
    until docker exec "$NAME" pg_isready -U lwm -d lwm_testing >/dev/null 2>&1; do sleep 1; done
    echo "$NAME ready on 127.0.0.1:5440" ;;
  down) docker stop "$NAME" >/dev/null && echo "$NAME stopped" ;;
  *) echo "usage: db.sh up|down"; exit 1 ;;
esac
