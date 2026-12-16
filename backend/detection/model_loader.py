"""Reusable, thread-safe pretrained model loader for ToxicLens AI.

Loads a verified HuggingFace sequence classification model (by default
``unitary/multilingual-toxic-xlm-roberta``) once and caches the tokenizer and
model weights in memory, with explicit configuration and safe error handling.
"""

from dataclasses import dataclass
import os
import threading
from typing import Any, Optional

from django.conf import settings

DEFAULT_TOXICITY_MODEL_NAME = "unitary/toxic-bert"
DEFAULT_MULTILINGUAL_TOXICITY_MODEL_NAME = "darelphilip/hinglish-toxicity-classifier"
DEFAULT_MAX_SEQUENCE_LENGTH = 256
DEFAULT_TOXICITY_THRESHOLD = 0.50
DEFAULT_CATEGORY_THRESHOLD = 0.50


class ModelLoadError(RuntimeError):
    """Raised when the pretrained toxicity model or tokenizer cannot be loaded."""


@dataclass(frozen=True)
class ModelConfig:
    """Configuration controlling pretrained toxicity model loading and thresholds."""

    model_name: str = DEFAULT_TOXICITY_MODEL_NAME
    device: Optional[str] = None
    max_length: int = DEFAULT_MAX_SEQUENCE_LENGTH
    local_files_only: bool = False
    toxicity_threshold: float = DEFAULT_TOXICITY_THRESHOLD
    category_threshold: float = DEFAULT_CATEGORY_THRESHOLD


@dataclass
class LoadedToxicityModel:
    """Container holding a loaded tokenizer, sequence classification model, and label map."""

    model_name: str
    tokenizer: Any
    model: Any
    id2label: dict[int, str]
    device: str
    max_length: int


_MODEL_LOCK = threading.Lock()
_MODEL_CACHE: dict[tuple[str, Optional[str], int, bool], LoadedToxicityModel] = {}
_LAST_LOAD_ERROR: Optional[str] = None


def _env_or_setting_str(name: str, default: str) -> str:
    val = getattr(settings, name, None)
    setting_clean = val.strip() if isinstance(val, str) else ""
    if setting_clean and setting_clean != default:
        return setting_clean
    env_val = os.getenv(name, "").strip()
    if env_val:
        return env_val
    return setting_clean or default


def _env_or_setting_int(name: str, default: int) -> int:
    raw = getattr(settings, name, None)
    try:
        setting_val = int(raw) if raw is not None else None
    except (TypeError, ValueError):
        setting_val = None
    if setting_val is not None and setting_val > 0 and setting_val != default:
        return setting_val
    env_raw = os.getenv(name, "").strip()
    if env_raw:
        try:
            env_val = int(env_raw)
            if env_val > 0:
                return env_val
        except ValueError:
            pass
    if setting_val is not None and setting_val > 0:
        return setting_val
    return default


def _env_or_setting_float(name: str, default: float) -> float:
    raw = getattr(settings, name, None)
    try:
        setting_val = float(raw) if raw is not None else None
    except (TypeError, ValueError):
        setting_val = None
    if (
        setting_val is not None
        and 0.0 < setting_val < 1.0
        and setting_val != default
    ):
        return setting_val
    env_raw = os.getenv(name, "").strip()
    if env_raw:
        try:
            env_val = float(env_raw)
            if 0.0 < env_val < 1.0:
                return env_val
        except ValueError:
            pass
    if setting_val is not None and 0.0 < setting_val < 1.0:
        return setting_val
    return default


def _env_or_setting_bool(name: str, default: bool) -> bool:
    raw = getattr(settings, name, None)
    if isinstance(raw, bool) and raw != default:
        return raw
    env_val = os.getenv(name, "").strip().lower()
    if env_val in ("1", "true", "yes", "on"):
        return True
    if env_val in ("0", "false", "no", "off"):
        return False
    if isinstance(raw, bool):
        return raw
    return default


def _config_cache_key(
    cfg: ModelConfig,
) -> tuple[str, Optional[str], int, bool]:
    return (cfg.model_name, cfg.device, cfg.max_length, cfg.local_files_only)


def _build_model_config(model_name: str) -> ModelConfig:
    """Build a ModelConfig for the specified model using shared environment settings."""
    device_raw = _env_or_setting_str("TOXICLENS_MODEL_DEVICE", "")
    max_length = _env_or_setting_int(
        "TOXICLENS_MODEL_MAX_LENGTH", DEFAULT_MAX_SEQUENCE_LENGTH
    )
    local_only = _env_or_setting_bool("TOXICLENS_LOCAL_FILES_ONLY", False)
    tox_threshold = _env_or_setting_float(
        "TOXICLENS_TOXICITY_THRESHOLD", DEFAULT_TOXICITY_THRESHOLD
    )
    cat_threshold = _env_or_setting_float(
        "TOXICLENS_CATEGORY_THRESHOLD", DEFAULT_CATEGORY_THRESHOLD
    )

    return ModelConfig(
        model_name=model_name,
        device=device_raw or None,
        max_length=max_length,
        local_files_only=local_only,
        toxicity_threshold=tox_threshold,
        category_threshold=cat_threshold,
    )


def get_default_model_config() -> ModelConfig:
    """Build primary ModelConfig from Django settings / environment variables."""
    model_name = _env_or_setting_str(
        "TOXICLENS_MODEL_NAME", DEFAULT_TOXICITY_MODEL_NAME
    )
    return _build_model_config(model_name)


def get_multilingual_model_config() -> ModelConfig:
    """Build Hindi/Hinglish ModelConfig from Django settings / environment variables."""
    model_name = _env_or_setting_str(
        "TOXICLENS_MULTILINGUAL_MODEL_NAME",
        DEFAULT_MULTILINGUAL_TOXICITY_MODEL_NAME,
    )
    return _build_model_config(model_name)


def get_multilingual_fallback_model_config() -> Optional[ModelConfig]:
    """Return an explicitly configured multilingual fallback ModelConfig, if any."""
    fallback_name = _env_or_setting_str(
        "TOXICLENS_MULTILINGUAL_FALLBACK_MODEL_NAME",
        "",
    )
    if not fallback_name:
        return None
    return _build_model_config(fallback_name)


def _normalize_id2label(raw_id2label: Any, num_labels: int) -> dict[int, str]:
    if isinstance(raw_id2label, dict) and raw_id2label:
        parsed: dict[int, str] = {}
        for idx, label in raw_id2label.items():
            try:
                parsed[int(idx)] = str(label).strip().lower()
            except (TypeError, ValueError):
                continue
        if parsed:
            return parsed
    return {i: f"label_{i}" for i in range(max(1, num_labels))}


def _resolve_device(requested_device: Optional[str], torch_mod: Any) -> str:
    if requested_device:
        cleaned = requested_device.strip().lower()
        if cleaned == "cuda" and not torch_mod.cuda.is_available():
            raise ModelLoadError("CUDA device requested but CUDA is not available.")
        return cleaned
    return "cuda" if torch_mod.cuda.is_available() else "cpu"


def load_toxicity_model(config: Optional[ModelConfig] = None) -> LoadedToxicityModel:
    """Load tokenizer and pretrained model weights from disk or HuggingFace Hub."""
    cfg = config or get_default_model_config()
    if not cfg.model_name or not cfg.model_name.strip():
        raise ModelLoadError("Model name cannot be empty.")

    try:
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
    except ImportError as exc:
        raise ModelLoadError(
            "Required ML dependencies ('torch', 'transformers') are not installed."
        ) from exc

    device = _resolve_device(cfg.device, torch)

    try:
        if cfg.local_files_only:
            tokenizer = AutoTokenizer.from_pretrained(
                cfg.model_name,
                local_files_only=True,
            )
            model = AutoModelForSequenceClassification.from_pretrained(
                cfg.model_name,
                local_files_only=True,
            )
        else:
            try:
                tokenizer = AutoTokenizer.from_pretrained(
                    cfg.model_name,
                    local_files_only=True,
                )
                model = AutoModelForSequenceClassification.from_pretrained(
                    cfg.model_name,
                    local_files_only=True,
                )
            except OSError:
                tokenizer = AutoTokenizer.from_pretrained(
                    cfg.model_name,
                    local_files_only=False,
                )
                model = AutoModelForSequenceClassification.from_pretrained(
                    cfg.model_name,
                    local_files_only=False,
                )
        model.to(device)
        model.eval()
    except Exception as exc:
        raise ModelLoadError(
            f"Unable to load pretrained toxicity model '{cfg.model_name}': {exc}"
        ) from exc

    num_labels = getattr(model.config, "num_labels", 1)
    id2label = _normalize_id2label(getattr(model.config, "id2label", None), num_labels)

    return LoadedToxicityModel(
        model_name=cfg.model_name,
        tokenizer=tokenizer,
        model=model,
        id2label=id2label,
        device=device,
        max_length=cfg.max_length,
    )


def get_toxicity_model(
    config: Optional[ModelConfig] = None,
    *,
    force_reload: bool = False,
) -> LoadedToxicityModel:
    """Return a cached thread-safe LoadedToxicityModel instance."""
    global _LAST_LOAD_ERROR

    cfg = config or get_default_model_config()
    config_key = _config_cache_key(cfg)

    with _MODEL_LOCK:
        if not force_reload and config_key in _MODEL_CACHE:
            _LAST_LOAD_ERROR = None
            return _MODEL_CACHE[config_key]

        try:
            loaded = load_toxicity_model(cfg)
        except ModelLoadError:
            _LAST_LOAD_ERROR = "Configured toxicity model failed to load."
            raise

        _MODEL_CACHE[config_key] = loaded
        _LAST_LOAD_ERROR = None
        return loaded


def clear_model_cache() -> None:
    """Clear all cached model instances (useful for tests or model reloads)."""
    global _LAST_LOAD_ERROR
    with _MODEL_LOCK:
        _MODEL_CACHE.clear()
        _LAST_LOAD_ERROR = None


def get_model_status() -> dict[str, object]:
    """Return non-sensitive metadata about the configured and cached models."""
    cfg = get_default_model_config()
    multilingual_cfg = get_multilingual_model_config()
    primary_key = _config_cache_key(cfg)

    with _MODEL_LOCK:
        primary_loaded = _MODEL_CACHE.get(primary_key)
        any_loaded = next(iter(_MODEL_CACHE.values()), None)
        active = primary_loaded or any_loaded
        loaded = active is not None
        loaded_name = active.model_name if active is not None else None
        device = active.device if active is not None else None
        labels = list(active.id2label.values()) if active is not None else []
        loaded_models = [item.model_name for item in _MODEL_CACHE.values()]
        last_error = _LAST_LOAD_ERROR

    return {
        "modelConfigured": True,
        "modelName": loaded_name or cfg.model_name,
        "multilingualModelName": multilingual_cfg.model_name,
        "modelLoaded": loaded,
        "loadedModels": loaded_models,
        "device": device,
        "labels": labels,
        "lastError": last_error,
    }
