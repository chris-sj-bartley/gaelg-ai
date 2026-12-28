"""Configuration, read once from the environment (see manx-tts-user.service)."""
import os
from dataclasses import dataclass
from pathlib import Path

_MODELS = "/exp/exp1/acp24csb/model_instances"


@dataclass
class Settings:
    output_dir: str = "./outputs"
    output_ttl_hours: float = 24
    cleanup_interval_minutes: float = 60

    orry_release_dir: str = f"{_MODELS}/orry-0.4.0"
    orry_enabled: bool = True
    orry_threads: int = 1
    orry_warmup: bool = True
    orry_english_approved: str = ""  # a release version whose English is approved despite its checks

    whisper_ckpt: Path = Path(f"{_MODELS}/whisper/save/CKPT+2026-03-21+19-13-49+00")
    whisper_hub: Path = Path(f"{_MODELS}/whisper/save")
    whisper_device: str = "cuda:1"
    nllb_checkpoints: Path = Path(f"{_MODELS}/nllb")  # the previous model, kept for switching back
    nllb_package: Path = Path(f"{_MODELS}/manx_mt_r7")
    nllb_device: str = "cuda:0"
    hf_home: str = "/exp/exp1/acp24csb/hf_cache"

    synthesize_timeout: float = 30
    transcribe_timeout: float = 120
    translate_timeout: float = 30
    min_disk_free_mb: int = 100
    rate_limit_requests: int = 20
    rate_limit_window: float = 60
    gpu_warning_percent: int = 85

    @classmethod
    def from_env(cls, env=None):
        env = os.environ if env is None else env
        d = cls()

        def get(name, default, cast=str):
            return cast(env[name]) if name in env else default

        return cls(
            output_dir=get("OUTPUT_DIR", d.output_dir),
            output_ttl_hours=get("OUTPUT_CLEANUP_TTL_HOURS", d.output_ttl_hours, float),
            cleanup_interval_minutes=get("OUTPUT_CLEANUP_INTERVAL_MINUTES", d.cleanup_interval_minutes, float),
            orry_release_dir=get("ORRY_RELEASE_DIR", d.orry_release_dir),
            orry_enabled=get("ORRY_TTS_ENABLED", "true").lower() == "true",
            orry_threads=get("ORRY_ONNX_THREADS", d.orry_threads, int),
            orry_warmup=get("SKIP_ORRY_WARMUP", "false").lower() != "true",
            orry_english_approved=get("ORRY_ENGLISH_APPROVED", d.orry_english_approved).strip(),
            whisper_ckpt=get("WHISPER_CKPT", d.whisper_ckpt, Path),
            whisper_hub=get("WHISPER_HUB", d.whisper_hub, Path),
            whisper_device=get("WHISPER_DEVICE", d.whisper_device),
            nllb_checkpoints=get("NLLB_CHECKPOINTS", d.nllb_checkpoints, Path),
            nllb_package=get("NLLB_PACKAGE", d.nllb_package, Path),
            nllb_device=get("NLLB_DEVICE", d.nllb_device),
            hf_home=get("HF_HOME", d.hf_home),
            synthesize_timeout=get("SYNTHESIZE_TIMEOUT_SECONDS", d.synthesize_timeout, float),
            transcribe_timeout=get("TRANSCRIBE_TIMEOUT_SECONDS", d.transcribe_timeout, float),
            translate_timeout=get("TRANSLATE_TIMEOUT_SECONDS", d.translate_timeout, float),
            min_disk_free_mb=get("MIN_DISK_FREE_MB", d.min_disk_free_mb, int),
            rate_limit_requests=get("RATE_LIMIT_REQUESTS", d.rate_limit_requests, int),
            rate_limit_window=get("RATE_LIMIT_WINDOW_SECONDS", d.rate_limit_window, float),
            gpu_warning_percent=get("GPU_MEMORY_WARNING_PERCENT", d.gpu_warning_percent, int),
        )

    @property
    def gpu_ids(self):
        """CUDA device indices the GPU engines are configured to use."""
        devices = (self.whisper_device, self.nllb_device)
        return sorted({int(d.split(":")[1]) for d in devices if d.startswith("cuda:")})
