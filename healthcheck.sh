#!/bin/bash
# Health check for Manx TTS platform.
# Polls /health every minute (via cron). Restarts the service if unhealthy.

HEALTH_URL="http://143.167.8.81:8000/health"
LOG_FILE="/exp/exp1/acp24csb/web_platform/logs/healthcheck.log"
MAX_LOG_LINES=10000
TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

# cron runs without a user session, so `systemctl --user` can't find the bus
# unless XDG_RUNTIME_DIR is set. Without this every restart below silently failed.
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

# Never restart more than this often: a model that can't load would otherwise
# take every other tool down with it every couple of minutes.
RESTART_LOG="/exp/exp1/acp24csb/web_platform/logs/healthcheck.restarts"
CAP_NOTICE="/exp/exp1/acp24csb/web_platform/logs/healthcheck.capped"
MAX_RESTARTS_PER_HOUR=3

# Load credentials from .env
ENV_FILE="/exp/exp1/acp24csb/web_platform/.env"
if [ -f "$ENV_FILE" ]; then
    # shellcheck disable=SC1090
    source "$ENV_FILE"
fi

if [ -z "$TELEGRAM_TOKEN" ] || [ -z "$TELEGRAM_CHAT_ID" ]; then
    echo "WARNING: TELEGRAM_TOKEN or TELEGRAM_CHAT_ID not set — notifications disabled" >&2
fi

notify() {
    [ -z "$TELEGRAM_TOKEN" ] && return 0
    curl -s -X POST "https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage" \
        -d chat_id="${TELEGRAM_CHAT_ID}" \
        -d text="$1" \
        -d parse_mode="Markdown" > /dev/null 2>&1
}

log() {
    echo "$TIMESTAMP $1" >> "$LOG_FILE"
}

# restart_service <reason>: restart unless the hourly cap is reached; once capped,
# alert at most once an hour and leave the service for a human.
restart_service() {
    local now recent
    now=$(date +%s)
    recent=$(awk -v t=$((now - 3600)) '$1 > t' "$RESTART_LOG" 2>/dev/null | wc -l)
    if [ "$recent" -ge "$MAX_RESTARTS_PER_HOUR" ]; then
        log "ERROR: $1 — $recent restarts in the last hour, not restarting again"
        if [ -z "$(find "$CAP_NOTICE" -mmin -60 2>/dev/null)" ]; then
            notify "🛑 *Gaelg AI* — $1. Already restarted $recent times this hour; auto-restart paused, needs a look. ($TIMESTAMP)"
            touch "$CAP_NOTICE"
        fi
        return
    fi
    echo "$now" >> "$RESTART_LOG"
    tail -n 50 "$RESTART_LOG" > "${RESTART_LOG}.tmp" && mv "${RESTART_LOG}.tmp" "$RESTART_LOG"
    if systemctl --user restart manx-tts; then
        log "WARNING: $1 — restart triggered"
        notify "⚠️ *Gaelg AI* — $1. Restarting service. ($TIMESTAMP)"
    else
        log "ERROR: $1 — restart FAILED (systemctl exit $?)"
        notify "🛑 *Gaelg AI* — $1. Restart failed; needs a look. ($TIMESTAMP)"
    fi
}

# Trim log if it gets too large
if [ -f "$LOG_FILE" ] && [ "$(wc -l < "$LOG_FILE")" -gt "$MAX_LOG_LINES" ]; then
    tail -n $((MAX_LOG_LINES / 2)) "$LOG_FILE" > "${LOG_FILE}.tmp" && mv "${LOG_FILE}.tmp" "$LOG_FILE"
fi

# A just-(re)started service is still loading its models (~40s) and won't answer
# /health yet. Leave it alone for STARTUP_GRACE seconds rather than restarting it
# mid-load — that turned every deploy into a double restart.
STARTUP_GRACE=120
STARTED=$(systemctl --user show manx-tts -p ActiveEnterTimestamp --value 2>/dev/null)
if [ -n "$STARTED" ] && STARTED_S=$(date -d "$STARTED" +%s 2>/dev/null) \
   && [ $(( $(date +%s) - STARTED_S )) -lt "$STARTUP_GRACE" ]; then
    exit 0
fi

# Query the health endpoint (5 second timeout)
RESPONSE=$(curl -s --max-time 5 "$HEALTH_URL" 2>/dev/null)
EXIT_CODE=$?

# No response — service is down
if [ $EXIT_CODE -ne 0 ] || [ -z "$RESPONSE" ]; then
    restart_service "no response from $HEALTH_URL (curl exit $EXIT_CODE)"
    exit 1
fi

# Parse status field from JSON response
STATUS=$(echo "$RESPONSE" | grep -o '"status":"[^"]*"' | cut -d'"' -f4)

if [ "$STATUS" = "healthy" ]; then
    # All good — only log occasionally (every ~30 minutes) to avoid noise
    MINUTE=$(date '+%M')
    if [ "$MINUTE" = "00" ] || [ "$MINUTE" = "30" ]; then
        log "OK: Service healthy"
    fi
    exit 0
fi

# Service responded but reports unhealthy (at least one model unavailable)
ERRORS=$(echo "$RESPONSE" | grep -o '"errors":{[^}]*}' || echo "unknown")
restart_service "service unhealthy: \`$ERRORS\`"
exit 1
