#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export EP_APP_DIR="${EP_APP_DIR:-$(cd ../everythingpath && pwd)}"
test -f "$EP_APP_DIR/vitest.config.ts" || { echo "Set EP_APP_DIR to the application checkout" >&2; exit 1; }
cd scripts/orchestration
python3 -B disk-guard.test.py
bash bounded-outcome.test.sh
bash admission.test.sh
