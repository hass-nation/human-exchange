#!/usr/bin/env bash
# Reproducible privacy check for Human Exchange (contract v2).
#
# Checks that RLS hides exchanges, their four listings and messages from
# accounts that are not participants, that invalid exchanges and completion are
# rejected, and that anon reads nothing. Needs the demo accounts, so pass --seed.
#
# Runs tests/rls_check.sql against a Postgres connection string. The SQL file
# switches identity itself (authenticated + anon via request.jwt.claims), so the
# connection must be able to SET ROLE — use the project's postgres user.
#
# Usage:
#   DATABASE_URL=postgresql://postgres:PASSWORD@HOST:5432/postgres ./scripts/verify-rls.sh
#   DATABASE_URL=... ./scripts/verify-rls.sh --seed    # load supabase/seed.sql first
#
# Exit status: 0 all checks passed, 1 a check failed or setup is wrong.

set -euo pipefail

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
readonly SQL_FILE="${ROOT_DIR}/tests/rls_check.sql"
readonly SEED_FILE="${ROOT_DIR}/supabase/seed.sql"

load_seed=false

usage() {
  cat <<'EOF'
Usage: verify-rls.sh [--seed] [--help]

Checks that Row Level Security hides exchanges and messages from accounts that
are not participants, and that anon reads nothing.

Environment:
  DATABASE_URL   Postgres connection string with permission to SET ROLE,
                 e.g. the "Connection string" of the Supabase project
                 (postgresql://postgres:...@...:5432/postgres).
                 Do not use a service_role key connection: it bypasses RLS.

Options:
  --seed   Load supabase/seed.sql first (demo accounts Aisha, Maya, Sam).
  --help   Show this message.

The test runs in one transaction that is always rolled back.
EOF
}

for arg in "$@"; do
  case "$arg" in
    --seed) load_seed=true ;;
    --help|-h) usage; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; usage >&2; exit 1 ;;
  esac
done

if ! command -v psql >/dev/null 2>&1; then
  echo "FAIL: psql is not installed. Install the PostgreSQL client and retry." >&2
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "FAIL: DATABASE_URL is not set." >&2
  echo "Example: DATABASE_URL='postgresql://postgres:PASSWORD@db.example.supabase.co:5432/postgres' $0" >&2
  exit 1
fi

if [[ ! -f "${SQL_FILE}" ]]; then
  echo "FAIL: missing ${SQL_FILE}" >&2
  exit 1
fi

if [[ "${load_seed}" == true ]]; then
  if [[ ! -f "${SEED_FILE}" ]]; then
    echo "FAIL: --seed given but ${SEED_FILE} does not exist." >&2
    exit 1
  fi
  echo "==> Loading demo data from supabase/seed.sql"
  if ! psql "${DATABASE_URL}" -X -q -v ON_ERROR_STOP=1 -f "${SEED_FILE}"; then
    echo "FAIL: could not load the demo data. Nothing was checked." >&2
    exit 1
  fi
fi

echo "==> Running RLS privacy checks"
if psql "${DATABASE_URL}" -X -v ON_ERROR_STOP=1 -f "${SQL_FILE}"; then
  echo
  echo "PASS: all RLS checks held. A third account cannot read another pair's exchange, listings or messages."
  exit 0
else
  status=$?
  echo
  echo "FAIL: at least one RLS check failed (psql exit ${status}). Read the FAIL [n] line above."
  echo "      Do not merge or deploy until it passes."
  exit 1
fi
