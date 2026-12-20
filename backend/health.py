"""Which engines must be up for the service to call itself healthy.

/health feeds healthcheck.sh, which restarts the service whenever it reports
"unhealthy". So an engine may count only if it is switched on: a disabled
engine that can never load would otherwise cause a restart every minute.
Orry ("tts") is the only switchable engine (ORRY_TTS_ENABLED).
"""

ALWAYS_REQUIRED = ("asr", "asr_en", "mt")


def required_engines(orry_enabled):
    """Engines the service needs, given whether Orry is switched on."""
    return (("tts",) if orry_enabled else ()) + ALWAYS_REQUIRED


def health_report(model_status, orry_enabled):
    """Overall status plus which required engines are down."""
    required = required_engines(orry_enabled)
    down = [name for name in required if not model_status.get(name)]
    return {
        "status": "unhealthy" if down else "healthy",
        "required": list(required),
        "down": down,
    }
