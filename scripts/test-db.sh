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
# On Supabase the pos section comes from the Lezeki platform setup (reward-wallet repo). Use it when that repo
# sits next to this one, so the test matches lezeki-pilot; otherwise the migration creates the section itself.
PLATFORM=${PLATFORM:-$ROOT/../reward-wallet/database/platform/001_sections.sql}
[ -f "$PLATFORM" ] && "${PSQL[@]}" -d pos -f "$PLATFORM"
for f in "$ROOT"/supabase/migrations/*.sql; do "${PSQL[@]}" -d pos -f "$f"; done
"${PSQL[@]}" -d pos -f "$ROOT/supabase/tests/grants.sql"
"${PSQL[@]}" -d pos -f "$ROOT/supabase/tests/rls_test.sql"
