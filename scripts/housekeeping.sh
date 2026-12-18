#!/bin/bash
# housekeeping.sh — weekly maintenance report + light cleanup (cron: Mon 09:00).
#
# - Reports disk usage (root FS + /exp/exp1) and GPU state to
#   logs/housekeeping.log.
# - Removes mkdtemp leftovers (tmp*/ in the repo root) older than 7 days.
# (The weekly pip-outdated scan + Linear dep-bump issue was removed 2026-10-26.)

REPO="/exp/exp1/acp24csb/web_platform"
LOG_FILE="$REPO/logs/housekeeping.log"
TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

log() { echo "$1" >> "$LOG_FILE"; }

log "=== housekeeping run $TIMESTAMP ==="

# --- disk ---
DISK=$(df -h / /exp/exp1 2>/dev/null | grep -v '^Filesystem')
log "disk:"
log "$DISK"

# --- GPU ---
GPU=$(nvidia-smi --query-gpu=name,memory.used,memory.total,utilization.gpu \
      --format=csv,noheader 2>/dev/null || echo "nvidia-smi unavailable")
log "gpu: $GPU"

# --- mkdtemp leftovers in the repo root (created by the backend) ---
REMOVED=$(find "$REPO" -maxdepth 1 -type d -name 'tmp??*' -mtime +7 \
          -exec rm -rf {} + -print 2>/dev/null | wc -l)
log "cleanup: removed $REMOVED stale tmp*/ dirs (>7 days old)"

log ""
