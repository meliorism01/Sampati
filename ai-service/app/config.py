import os
from dataclasses import dataclass


@dataclass(frozen=True)
class SobreAiSettings:
    model_id: str
    model_dir: str
    local_files_only: bool
    device_preference: str
    quantization_mode: str
    max_concurrency: int
    max_new_tokens: int
    host: str
    port: int


def load_settings() -> SobreAiSettings:
    return SobreAiSettings(
        model_id=os.getenv("SOBRE_AI_MODEL_ID", "Qwen/Qwen3-VL-2B-Instruct"),
        model_dir=os.getenv(
            "SOBRE_AI_MODEL_DIR",
            r"C:\Users\MANIK MEHRA\ordexa\ai-service\models",
        ),
        local_files_only=os.getenv("SOBRE_AI_LOCAL_FILES_ONLY", "true").lower()
        in ("1", "true", "yes"),
        device_preference=os.getenv("SOBRE_AI_DEVICE", "auto"),
        quantization_mode=os.getenv("SOBRE_AI_QUANTIZATION", "auto"),
        max_concurrency=int(os.getenv("SOBRE_AI_MAX_CONCURRENCY", "1")),
        max_new_tokens=int(os.getenv("SOBRE_AI_MAX_NEW_TOKENS", "768")),
        host=os.getenv("SOBRE_AI_HOST", "127.0.0.1"),
        port=int(os.getenv("SOBRE_AI_PORT", "8090")),
    )
