"""Which engines must be up for the service to call itself healthy.

/health feeds healthcheck.sh, which restarts the service whenever it reports
"unhealthy". So an engine may count only if it is switched on: a disabled
engine that can never load would otherwise cause a restart every minute.

v1 TTS and voice conversion are always required. They serve the explicit v1
fallback, and Orry routes every English span through them (ADR 0001), so
Orry requests containing English fail without them.
"""

ALWAYS_REQUIRED = ("tts", "vc", "asr", "asr_en", "mt")


def required_engines(orry_enabled):
    """Engines the service needs, given whether Orry is switched on."""
    return ALWAYS_REQUIRED + (("tts_orry",) if orry_enabled else ())


def health_report(model_status, orry_enabled):
    """Overall status plus which required engines are down."""
    required = required_engines(orry_enabled)
    down = [name for name in required if not model_status.get(name)]
    return {
        "status": "unhealthy" if down else "healthy",
        "required": list(required),
        "down": down,
    }
