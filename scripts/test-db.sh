#!/usr/bin/env bash
# Runs the database migration and access-rule tests on a throwaway local Postgres (16+).
set -euo pipefail
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}
DIR=$(mktemp -d)
PORT=${PORT:-54329}
"$PGBIN/initdb" -D "$DIR" -U postgres -A trust >/dev/null
"$PGBIN/pg_ctl" -D "$DIR" -o "-p $PORT -k $DIR" -l "$DIR/log" start >/dev/null
trap '"$PGBIN/pg_ctl" -D "$DIR" stop >/dev/null; rm -rf "$DIR"' EXIT
PSQL=("$PGBIN/psql" -h "$DIR" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -c 'create database pos'
ROOT=$(cd "$(dirname "$0")/.." && pwd)
"${PSQL[@]}" -d pos -f "$ROOT/supabase/tests/auth_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do "${PSQL[@]}" -d pos -f "$f"; done
"${PSQL[@]}" -d pos -f "$ROOT/supabase/tests/grants.sql"
"${PSQL[@]}" -d pos -f "$ROOT/supabase/tests/rls_test.sql"
