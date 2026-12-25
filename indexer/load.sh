#!/usr/bin/env bash
# usage: DATABASE_URL=... ./load.sh <output dir of build_index.py>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; dir="$1"
run() { psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 "$@"; }
run -f "$here/schema.sql"
for t in verses occurrences texts; do run -c "\copy $t FROM '$dir/$t.tsv'"; done
run -f "$here/indexes.sql"
run -c "SELECT (SELECT count(*) FROM verses) verses, (SELECT count(*) FROM occurrences) rows, (SELECT count(*) FROM texts) distinct_texts, pg_size_pretty(pg_database_size(current_database())) size"
