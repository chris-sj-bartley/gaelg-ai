#!/usr/bin/env bash
#
# deploy-backend.sh — pull master into the live checkout and restart the API
# (manx-tts, :8000).
#
set -euo pipefail
[ $# -eq 0 ] || [ "$*" = prod ] || { echo "usage: deploy-backend.sh" >&2; exit 2; }
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
WORKDIR="/exp/exp1/acp24csb/web_platform"
SERVICE="manx-tts"

cd "$WORKDIR"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" = master ] || { echo "live checkout is on '$BRANCH', not master — aborting" >&2; exit 1; }

echo "==> git pull --ff-only"
git pull --ff-only

# Deps are managed in the shared venv.
echo "==> installing requirements"
/exp/exp1/acp24csb/venv/bin/pip install -q -r requirements.txt

echo "==> restarting $SERVICE"
systemctl --user restart "$SERVICE"
echo "==> deployed: $SERVICE now at $(git rev-parse --short HEAD) in $WORKDIR"
