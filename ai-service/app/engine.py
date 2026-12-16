import base64
import io
import os
import threading
import time
from typing import Any, Dict, Tuple

import torch
from PIL import Image
from transformers import AutoModelForImageTextToText, AutoProcessor, BitsAndBytesConfig

from app.config import SobreAiSettings
from app.prompts import (
    INTENT_SYSTEM_PROMPT,
    RECEIPT_SYSTEM_PROMPT,
    build_intent_user_prompt,
    build_receipt_user_prompt,
    extract_and_repair_json,
)

try:
    from transformers import Qwen3VLForConditionalGeneration
except ImportError:
    Qwen3VLForConditionalGeneration = AutoModelForImageTextToText


class SobreQwenEngine:
    """
    Persistent Qwen3-VL-2B-Instruct inference engine for Sobre.
    Loads local weights once from SOBRE_AI_MODEL_DIR with zero external downloads
    when local_files_only=True.
    """

    def __init__(self, settings: SobreAiSettings):
        self.settings = settings
        self._semaphore = threading.Semaphore(max(1, settings.max_concurrency))
        self._ready = False
        self._model = None
        self._processor = None
        self._device_used = "cpu"
        self._quantization_used = "cpu_fp32"
        self._startup_ms = 0

    @property
    def is_ready(self) -> bool:
        return self._ready

    @property
    def device_used(self) -> str:
        return self._device_used

    @property
    def quantization_used(self) -> str:
        return self._quantization_used

    @property
    def startup_ms(self) -> int:
        return self._startup_ms

    def initialize(self) -> None:
        t0 = time.perf_counter()
        cache_dir = os.path.abspath(self.settings.model_dir)
        os.environ["HF_HOME"] = cache_dir

        cuda_ok = torch.cuda.is_available() and self.settings.device_preference != "cpu"
        qmode = self.settings.quantization_mode.strip().lower()

        if cuda_ok:
            if qmode in ("auto", "nf4_4bit", "4bit"):
                try:
                    bnb_cfg = BitsAndBytesConfig(
                        load_in_4bit=True,
                        bnb_4bit_quant_type="nf4",
                        bnb_4bit_compute_dtype=torch.float16,
                        bnb_4bit_use_double_quant=True,
                    )
                    self._model = Qwen3VLForConditionalGeneration.from_pretrained(
                        self.settings.model_id,
                        quantization_config=bnb_cfg,
                        device_map={"": 0},
                        cache_dir=cache_dir,
                        local_files_only=self.settings.local_files_only,
                        use_kernels=False,
                    )
                    self._quantization_used = "nf4_4bit"
                    self._device_used = f"cuda:0 ({torch.cuda.get_device_name(0)})"
                except Exception:
                    self._model = Qwen3VLForConditionalGeneration.from_pretrained(
                        self.settings.model_id,
                        torch_dtype=torch.float16,
                        device_map="auto",
                        cache_dir=cache_dir,
                        local_files_only=self.settings.local_files_only,
                        use_kernels=False,
                    )
                    self._quantization_used = "fp16"
                    self._device_used = f"cuda:0 ({torch.cuda.get_device_name(0)})"
            else:
                self._model = Qwen3VLForConditionalGeneration.from_pretrained(
                    self.settings.model_id,
                    torch_dtype=torch.float16,
                    device_map="auto",
                    cache_dir=cache_dir,
                    local_files_only=self.settings.local_files_only,
                    use_kernels=False,
                )
                self._quantization_used = "fp16"
                self._device_used = f"cuda:0 ({torch.cuda.get_device_name(0)})"
        else:
            self._model = Qwen3VLForConditionalGeneration.from_pretrained(
                self.settings.model_id,
                torch_dtype=torch.float32,
                device_map="cpu",
                cache_dir=cache_dir,
                local_files_only=self.settings.local_files_only,
                use_kernels=False,
            )
            self._quantization_used = "cpu_fp32"
            self._device_used = "cpu"

        self._processor = AutoProcessor.from_pretrained(
            self.settings.model_id,
            cache_dir=cache_dir,
            local_files_only=self.settings.local_files_only,
        )
        self._model.eval()
        self._ready = True
        self._startup_ms = int((time.perf_counter() - t0) * 1000)

    def _run_generation(self, messages: list[dict[str, Any]], image: Image.Image | None) -> str:
        text = self._processor.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True,
        )
        if image is not None:
            inputs = self._processor(
                text=[text],
                images=[image],
                padding=True,
                return_tensors="pt",
            )
        else:
            inputs = self._processor(
                text=[text],
                padding=True,
                return_tensors="pt",
            )

        target_device = next(self._model.parameters()).device
        inputs = {k: v.to(target_device) if hasattr(v, "to") else v for k, v in inputs.items()}

        with torch.inference_mode():
            generated_ids = self._model.generate(
                **inputs,
                max_new_tokens=self.settings.max_new_tokens,
                do_sample=False,
            )

        in_len = inputs["input_ids"].shape[1]
        trimmed = generated_ids[:, in_len:]
        output_texts = self._processor.batch_decode(
            trimmed,
            skip_special_tokens=True,
            clean_up_tokenization_spaces=False,
        )
        return output_texts[0] if output_texts else "{}"

    def extract_receipt(
        self, image_base64: str, envelope_names: list[str]
    ) -> Tuple[Dict[str, Any], int, bool]:
        t0 = time.perf_counter()
        raw_bytes = base64.b64decode(image_base64)
        image = Image.open(io.BytesIO(raw_bytes)).convert("RGB")

        messages = [
            {"role": "system", "content": [{"type": "text", "text": RECEIPT_SYSTEM_PROMPT}]},
            {
                "role": "user",
                "content": [
                    {"type": "image", "image": image},
                    {"type": "text", "text": build_receipt_user_prompt(envelope_names)},
                ],
            },
        ]

        with self._semaphore:
            raw_out = self._run_generation(messages, image)

        latency_ms = int((time.perf_counter() - t0) * 1000)
        parsed, repaired = extract_and_repair_json(raw_out)
        return parsed, latency_ms, repaired

    def parse_intent(
        self, instruction: str, available_envelopes: list[str]
    ) -> Tuple[Dict[str, Any], int]:
        t0 = time.perf_counter()
        messages = [
            {"role": "system", "content": [{"type": "text", "text": INTENT_SYSTEM_PROMPT}]},
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": build_intent_user_prompt(instruction, available_envelopes),
                    }
                ],
            },
        ]
        with self._semaphore:
            raw_out = self._run_generation(messages, None)

        latency_ms = int((time.perf_counter() - t0) * 1000)
        parsed, _ = extract_and_repair_json(raw_out)
        return parsed, latency_ms
