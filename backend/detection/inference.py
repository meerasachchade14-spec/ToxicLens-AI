"""Real AI/ML inference module for ToxicLens toxicity and cyberbullying detection.

Combines the reusable NLP preprocessing pipeline with the pretrained multi-label
toxicity transformer loaded via ``model_loader.py`` to produce probabilities,
categories, severity ratings, and calibrated confidence scores.
"""

from dataclasses import asdict, dataclass
from typing import Optional

from .model_loader import (
    LoadedToxicityModel,
    ModelConfig,
    ModelLoadError,
    get_default_model_config,
    get_multilingual_fallback_model_config,
    get_multilingual_model_config,
    get_toxicity_model,
)
from .ocr_service import OcrExtractionResult, extract_text_from_image_bytes
from .pipeline import (
    PreparedDetectionInput,
    normalize_requested_language,
    prepare_detection_input,
    prepare_ocr_detection_input,
)

SEVERITY_LEVELS = ("Low", "Medium", "High", "Extreme")

# Canonicalize label names across Jigsaw/Unitary toxicity checkpoints
# (e.g., toxic-bert, multilingual-toxic-xlm-roberta) and Hinglish multi-head checkpoints.
_LABEL_ALIAS_MAP: dict[str, str] = {
    "toxicity": "toxic",
    "toxic": "toxic",
    "severe_toxicity": "severe_toxic",
    "severe_toxic": "severe_toxic",
    "obscene": "obscene",
    "profanity_vulgarity": "obscene",
    "threat": "threat",
    "insult": "insult",
    "targeted_abuse_harassment": "insult",
    "identity_attack": "identity_hate",
    "identity_hate": "identity_hate",
    "discriminatory_hate_speech": "identity_hate",
    "caste": "identity_hate",
    "communal_religious": "identity_hate",
    "regional_xenophobic": "identity_hate",
    "misogyny_gender": "identity_hate",
}

_HEAD_TO_CATEGORY: dict[str, str] = {
    "threat": "Threat",
    "identity_hate": "Identity-Based Hate",
    "insult": "Insult",
    "obscene": "Profanity",
}

_CATEGORY_TIE_PRIORITY: tuple[str, ...] = (
    "Threat",
    "Identity-Based Hate",
    "Harassment",
    "Insult",
    "Profanity",
)


class InferenceError(RuntimeError):
    """Raised when model inference fails unexpectedly."""


_HEAD_DISPLAY_NAMES: dict[str, str] = {
    "toxic": "toxicity",
    "severe_toxic": "severe toxicity",
    "obscene": "profanity/obscene",
    "threat": "threat",
    "insult": "insult",
    "identity_hate": "identity hate",
}


@dataclass(frozen=True)
class ToxicityPrediction:
    """Structured ML classification result returned by the inference engine."""

    is_toxic: bool
    toxicity_score: float
    confidence: float
    severity: str
    primary_category: str
    categories: list[str]
    label_scores: dict[str, float]
    explanation: str
    model_name: str
    prepared: PreparedDetectionInput

    def to_api_payload(self) -> dict[str, object]:
        base = self.prepared.to_api_payload()
        base["pipelineStatus"] = {
            "preprocessingReady": True,
            "modelConfigured": True,
            "ocrEngineConfigured": True,
        }
        base["prediction"] = {
            "isToxic": self.is_toxic,
            "isBullying": self.is_toxic,
            "toxicityScore": self.toxicity_score,
            "confidence": self.confidence,
            "severity": self.severity,
            "category": self.primary_category,
            "categories": self.categories,
            "labelScores": self.label_scores,
            "explanation": self.explanation,
            "modelName": self.model_name,
        }
        return base

    def to_dict(self) -> dict[str, object]:
        return asdict(self)


def _canonicalize_label_scores(
    raw_probs: list[float],
    id2label: dict[int, str],
) -> dict[str, float]:
    scores: dict[str, float] = {
        "toxic": 0.0,
        "severe_toxic": 0.0,
        "obscene": 0.0,
        "threat": 0.0,
        "insult": 0.0,
        "identity_hate": 0.0,
    }
    has_explicit_toxic = False
    for idx, prob in enumerate(raw_probs):
        raw_name = id2label.get(idx, f"label_{idx}").strip().lower()
        canonical = _LABEL_ALIAS_MAP.get(raw_name, raw_name)
        if canonical == "toxic":
            has_explicit_toxic = True
        clamped = round(max(0.0, min(1.0, float(prob))), 4)
        if canonical in scores:
            scores[canonical] = max(scores[canonical], clamped)
        else:
            scores[canonical] = clamped

    if not has_explicit_toxic and raw_probs:
        scores["toxic"] = round(max(scores.values(), default=0.0), 4)
    return scores


def _derive_categories(
    scores: dict[str, float],
    *,
    is_toxic: bool,
    category_threshold: float,
) -> tuple[str, list[str]]:
    if not is_toxic:
        return "Non-Toxic", []

    specific_hits: list[tuple[str, float]] = []
    for head, cat_name in _HEAD_TO_CATEGORY.items():
        score = scores.get(head, 0.0)
        if score >= category_threshold:
            specific_hits.append((cat_name, score))

    # General harassment is signaled when overall toxicity / severe toxicity
    # is elevated (either without a specific sub-label or alongside personal attacks).
    toxic_prob = scores.get("toxic", 0.0)
    severe_prob = scores.get("severe_toxic", 0.0)
    harassment_prob = max(toxic_prob, severe_prob)

    active_scores: dict[str, float] = {cat: sc for cat, sc in specific_hits}
    if (
        not specific_hits
        or toxic_prob >= max(category_threshold, 0.60)
        or severe_prob >= category_threshold
    ):
        active_scores["Harassment"] = harassment_prob

    ordered_categories = sorted(
        active_scores.keys(),
        key=lambda cat: (
            -active_scores[cat],
            _CATEGORY_TIE_PRIORITY.index(cat)
            if cat in _CATEGORY_TIE_PRIORITY
            else 99,
        ),
    )

    if specific_hits:
        specific_hits.sort(
            key=lambda item: (
                -item[1],
                _CATEGORY_TIE_PRIORITY.index(item[0]),
            )
        )
        primary = specific_hits[0][0]
    else:
        primary = ordered_categories[0] if ordered_categories else "Harassment"

    return primary, ordered_categories


def _derive_severity(
    scores: dict[str, float],
    *,
    is_toxic: bool,
) -> str:
    if not is_toxic:
        return "Low"

    toxic = scores.get("toxic", 0.0)
    severe_toxic = scores.get("severe_toxic", 0.0)
    threat = scores.get("threat", 0.0)
    identity_hate = scores.get("identity_hate", 0.0)
    insult = scores.get("insult", 0.0)
    obscene = scores.get("obscene", 0.0)
    max_sublabel = max(severe_toxic, threat, identity_hate, insult, obscene)

    if (
        severe_toxic >= 0.50
        or (threat >= 0.75 and toxic >= 0.80)
        or (toxic >= 0.95 and max(threat, identity_hate, severe_toxic) >= 0.50)
    ):
        return "Extreme"

    if (
        toxic >= 0.80
        or threat >= 0.55
        or identity_hate >= 0.60
        or severe_toxic >= 0.25
    ):
        return "High"

    if toxic >= 0.60 or max_sublabel >= 0.55:
        return "Medium"

    return "Low"


def _compute_confidence_and_score(
    scores: dict[str, float],
    *,
    is_toxic: bool,
) -> tuple[float, float]:
    max_any = max(scores.values()) if scores else 0.0
    toxicity_score = round(max_any * 100.0, 2)
    decision_prob = max_any if is_toxic else (1.0 - max_any)
    confidence = round(max(0.0, min(1.0, decision_prob)) * 100.0, 2)
    return toxicity_score, confidence


def _format_head_scores(items: list[tuple[str, float]], limit: int = 3) -> str:
    formatted = [
        f"{_HEAD_DISPLAY_NAMES.get(label, label)} ({score * 100:.1f}%)"
        for label, score in items[:limit]
    ]
    return ", ".join(formatted)


def _build_explanation(
    scores: dict[str, float],
    *,
    is_toxic: bool,
    toxicity_score: float,
    confidence: float,
    severity: str,
    primary_category: str,
    categories: list[str],
    language: str,
    model_name: str,
    category_threshold: float,
) -> str:
    ranked = sorted(scores.items(), key=lambda item: -item[1])
    active_heads = [(k, v) for k, v in ranked if v >= category_threshold]
    borderline_heads = [
        (k, v) for k, v in ranked if 0.25 <= v < category_threshold
    ]

    if is_toxic:
        cat_summary = (
            f"Primary category: {primary_category} "
            f"(detected: {', '.join(categories)})."
            if categories
            else f"Primary category: {primary_category}."
        )
        head_source = active_heads or ranked[:2]
        head_summary = (
            f" Highest model probabilities: {_format_head_scores(head_source, limit=4)}."
        )
        caution = (
            " Confidence is moderate near the decision threshold; human review is recommended."
            if confidence < 65.0
            else ""
        )
        return (
            f"The {model_name} classifier flagged this {language} input as toxic "
            f"({toxicity_score:.1f}% toxicity score, {confidence:.1f}% confidence, "
            f"{severity} severity). {cat_summary}{head_summary}{caution}"
        )

    if borderline_heads:
        return (
            f"The {model_name} classifier evaluated this {language} input as non-toxic "
            f"({toxicity_score:.1f}% toxicity score, {confidence:.1f}% confidence), "
            f"with mild borderline signals in {_format_head_scores(borderline_heads, limit=3)} "
            f"below the classification threshold; review nuanced context if needed."
        )

    return (
        f"The {model_name} classifier evaluated this {language} input as non-toxic "
        f"({toxicity_score:.1f}% toxicity score, {confidence:.1f}% confidence); "
        f"all toxicity heads scored below threshold ({_format_head_scores(ranked, limit=3)})."
    )


def _resolve_model_config(
    prepared: PreparedDetectionInput,
    config: Optional[ModelConfig],
) -> tuple[ModelConfig, bool]:
    """Select primary vs multilingual ModelConfig based on detected language."""
    if config is not None:
        return config, False

    language = prepared.preprocessed.language
    if language in ("Hindi", "Hinglish"):
        return get_multilingual_model_config(), False
    return get_default_model_config(), True


def _predict_raw_probabilities(
    loaded: LoadedToxicityModel,
    model_text: str,
) -> list[float]:
    """Run forward pass on a loaded transformer classifier and return sigmoid probabilities."""
    try:
        import torch
    except ImportError as exc:
        raise ModelLoadError("PyTorch is required for model inference.") from exc

    try:
        encoded = loaded.tokenizer(
            model_text,
            return_tensors="pt",
            truncation=True,
            max_length=loaded.max_length,
            padding=False,
        )
        encoded = {k: v.to(loaded.device) for k, v in encoded.items()}

        with torch.no_grad():
            outputs = loaded.model(**encoded)
            logits = outputs.logits
            if logits.ndim == 2 and logits.shape[1] >= 1:
                return torch.sigmoid(logits[0]).tolist()
            raise InferenceError("Unexpected model output tensor shape.")
    except ModelLoadError:
        raise
    except InferenceError:
        raise
    except Exception as exc:
        raise InferenceError(f"Model inference failed: {exc}") from exc


def _calibrate_ambiguous_english_scores(
    scores: dict[str, float],
    *,
    loaded: LoadedToxicityModel,
    cfg: ModelConfig,
    model_text: str,
) -> dict[str, float]:
    """Cross-check English profanity/toxic flags lacking targeted attack sub-labels."""
    toxic_prob = scores.get("toxic", 0.0)
    targeted_sublabel = max(
        scores.get("severe_toxic", 0.0),
        scores.get("threat", 0.0),
        scores.get("insult", 0.0),
        scores.get("identity_hate", 0.0),
    )
    if toxic_prob < cfg.toxicity_threshold or targeted_sublabel >= 0.50:
        return scores

    secondary_cfg = get_multilingual_model_config()
    if secondary_cfg.model_name == loaded.model_name:
        return scores

    try:
        secondary_loaded = get_toxicity_model(secondary_cfg)
        if secondary_loaded.model_name == loaded.model_name:
            return scores
        secondary_probs = _predict_raw_probabilities(secondary_loaded, model_text)
    except (ModelLoadError, InferenceError):
        return scores

    secondary_max = max((float(p) for p in secondary_probs), default=0.0)
    if secondary_max >= 0.20:
        return scores

    calibrated = dict(scores)
    calibrated["toxic"] = round((toxic_prob * 0.25) + (secondary_max * 0.75), 4)
    calibrated["obscene"] = round(
        min(calibrated.get("obscene", 0.0), calibrated["toxic"]), 4
    )
    return calibrated


def _load_routed_model(
    prepared: PreparedDetectionInput,
    cfg: ModelConfig,
    *,
    is_explicit_override: bool,
) -> tuple[LoadedToxicityModel, ModelConfig]:
    """Load the routed model, returning a clear error (or explicit fallback) if multilingual fails."""
    try:
        return get_toxicity_model(cfg), cfg
    except ModelLoadError as primary_err:
        language = prepared.preprocessed.language
        if not is_explicit_override and language in ("Hindi", "Hinglish"):
            fallback_cfg = get_multilingual_fallback_model_config()
            if fallback_cfg is not None and fallback_cfg.model_name != cfg.model_name:
                try:
                    return get_toxicity_model(fallback_cfg), fallback_cfg
                except ModelLoadError as fallback_err:
                    raise ModelLoadError(
                        f"Multilingual toxicity model '{cfg.model_name}' failed to load "
                        f"({primary_err}) and explicit fallback '{fallback_cfg.model_name}' "
                        f"also failed ({fallback_err})."
                    ) from fallback_err
            raise ModelLoadError(
                f"Multilingual toxicity model '{cfg.model_name}' is unavailable for "
                f"{language} input: {primary_err}"
            ) from primary_err
        raise


def classify_prepared_input(
    prepared: PreparedDetectionInput,
    *,
    config: Optional[ModelConfig] = None,
) -> ToxicityPrediction:
    """Run the loaded ML toxicity classifier on a PreparedDetectionInput."""
    cfg, allow_english_calibration = _resolve_model_config(prepared, config)
    loaded, cfg = _load_routed_model(
        prepared,
        cfg,
        is_explicit_override=config is not None,
    )

    model_text = prepared.model_input_text or prepared.original_text.strip()
    if not model_text:
        raise ValueError("Input text cannot be empty")

    probs = _predict_raw_probabilities(loaded, model_text)
    scores = _canonicalize_label_scores(probs, loaded.id2label)
    if allow_english_calibration and prepared.preprocessed.language == "English":
        scores = _calibrate_ambiguous_english_scores(
            scores,
            loaded=loaded,
            cfg=cfg,
            model_text=model_text,
        )

    toxic_prob = scores.get("toxic", 0.0)
    max_sublabel = max(
        scores.get("severe_toxic", 0.0),
        scores.get("obscene", 0.0),
        scores.get("threat", 0.0),
        scores.get("insult", 0.0),
        scores.get("identity_hate", 0.0),
    )

    is_toxic = bool(
        toxic_prob >= cfg.toxicity_threshold or max_sublabel >= 0.65
    )
    primary_category, categories = _derive_categories(
        scores,
        is_toxic=is_toxic,
        category_threshold=cfg.category_threshold,
    )
    severity = _derive_severity(scores, is_toxic=is_toxic)
    toxicity_score, confidence = _compute_confidence_and_score(
        scores, is_toxic=is_toxic
    )
    explanation = _build_explanation(
        scores,
        is_toxic=is_toxic,
        toxicity_score=toxicity_score,
        confidence=confidence,
        severity=severity,
        primary_category=primary_category,
        categories=categories,
        language=prepared.preprocessed.language,
        model_name=loaded.model_name,
        category_threshold=cfg.category_threshold,
    )

    return ToxicityPrediction(
        is_toxic=is_toxic,
        toxicity_score=toxicity_score,
        confidence=confidence,
        severity=severity,
        primary_category=primary_category,
        categories=categories,
        label_scores=scores,
        explanation=explanation,
        model_name=loaded.model_name,
        prepared=prepared,
    )


def classify_text(
    text: str,
    *,
    language: Optional[str] = None,
    source_type: str = "text",
    ocr_image_name: Optional[str] = None,
    ocr_confidence: Optional[float] = None,
    config: Optional[ModelConfig] = None,
) -> ToxicityPrediction:
    """Validate, preprocess, and classify raw or OCR-extracted text."""
    prepared = prepare_detection_input(
        text,
        language=language,
        source_type=source_type,
        ocr_image_name=ocr_image_name,
        ocr_confidence=ocr_confidence,
    )
    return classify_prepared_input(prepared, config=config)


@dataclass(frozen=True)
class OcrToxicityResult:
    """Combined OCR text extraction and ML toxicity classification output."""

    extraction: OcrExtractionResult
    prediction: Optional[ToxicityPrediction]

    def to_api_payload(self) -> dict[str, object]:
        payload = self.extraction.to_api_payload()
        if self.prediction is not None:
            pred_payload = self.prediction.to_api_payload()
            payload.update(pred_payload)
        else:
            payload.update({
                "sourceType": "ocr",
                "originalText": "",
                "cleanedText": "",
                "tokens": [],
                "language": None,
                "detectedLanguageHint": None,
                "extractedFeatures": {
                    "urls": [],
                    "mentions": [],
                    "hashtags": [],
                    "emojis": [],
                },
                "metadata": {},
                "ocrImageName": self.extraction.image_name,
                "ocrConfidence": self.extraction.ocr_confidence,
                "pipelineStatus": {
                    "preprocessingReady": True,
                    "modelConfigured": True,
                    "ocrEngineConfigured": True,
                },
                "prediction": None,
            })
        return payload


def classify_ocr_image_bytes(
    image_bytes: bytes,
    *,
    filename: str = "",
    content_type: str = "",
    language: Optional[str] = None,
    config: Optional[ModelConfig] = None,
) -> OcrToxicityResult:
    """Validate an uploaded image, extract OCR text, and classify toxicity."""
    raw_lang = (
        None
        if isinstance(language, str) and language.strip().lower() == "auto"
        else language
    )
    requested_lang = normalize_requested_language(raw_lang)

    extraction = extract_text_from_image_bytes(
        image_bytes,
        filename=filename,
        content_type=content_type,
    )

    if not extraction.has_text or not extraction.extracted_text.strip():
        return OcrToxicityResult(extraction=extraction, prediction=None)

    prepared = prepare_ocr_detection_input(
        extraction.extracted_text,
        image_name=extraction.image_name,
        ocr_confidence=extraction.ocr_confidence,
        language=requested_lang,
    )
    prediction = classify_prepared_input(prepared, config=config)
    return OcrToxicityResult(extraction=extraction, prediction=prediction)
