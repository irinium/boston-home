#!/usr/bin/env bash
# Runs supabase/stack-tests/*.sql against the database of a local Supabase stack (`supabase db
# start` or `supabase start`, see docs/local-stack.md): real pg_cron, pg_net and Vault, which the
# plain PostgreSQL tests in scripts/test-db.sh do not have. Everything runs in one transaction that
# is rolled back, so the stack is left as it was and pg_net never sends the queued requests.
#
#   STACK_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres scripts/test-stack.sh
set -euo pipefail
cd "$(dirname "$0")/.."

DB_URL="${STACK_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

{
  echo 'begin;'
  for f in supabase/stack-tests/[0-9][0-9][0-9]_*.sql; do
    printf '\\echo %s\n\\i %s\n' "'# $f'" "$f"
  done
  echo 'rollback;'
  printf '\\echo %s\n' "'all stack tests passed'"
} | psql -q -o /dev/null -v ON_ERROR_STOP=1 "$DB_URL" -f -
