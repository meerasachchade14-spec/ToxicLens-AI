"""Detection architecture integration for ToxicLens NLP preprocessing.

Bridges raw text and future OCR-extracted text into normalized inputs ready for
ML/transformer inference and MongoDB analysis storage, without generating any
synthetic or rule-based toxicity predictions.
"""

from dataclasses import dataclass
from typing import Optional

from .preprocessing import (
    SUPPORTED_LANGUAGES,
    PreprocessedText,
    preprocess_text,
)

SOURCE_TYPES = ("text", "ocr")
MAX_INPUT_TEXT_LENGTH = 10000


@dataclass(frozen=True)
class PreparedDetectionInput:
    """Normalized payload shared by text detection and OCR-to-NLP workflows."""

    source_type: str
    preprocessed: PreprocessedText
    ocr_image_name: Optional[str] = None
    ocr_confidence: Optional[float] = None

    @property
    def original_text(self) -> str:
        """Original text preserved verbatim for UI display and MongoDB storage."""
        return self.preprocessed.original_text

    @property
    def model_input_text(self) -> str:
        """Cleaned, normalized text intended for downstream NLP/ML inference."""
        return self.preprocessed.cleaned_text

    def to_api_payload(self) -> dict[str, object]:
        payload: dict[str, object] = {
            "sourceType": self.source_type,
            "originalText": self.preprocessed.original_text,
            "cleanedText": self.preprocessed.cleaned_text,
            "tokens": self.preprocessed.tokens,
            "language": self.preprocessed.language,
            "detectedLanguageHint": self.preprocessed.detected_language_hint,
            "extractedFeatures": {
                "urls": self.preprocessed.urls,
                "mentions": self.preprocessed.mentions,
                "hashtags": self.preprocessed.hashtags,
                "emojis": self.preprocessed.emojis,
            },
            "metadata": self.preprocessed.metadata,
            "pipelineStatus": {
                "preprocessingReady": True,
                "modelConfigured": False,
                "ocrEngineConfigured": False,
            },
        }
        if self.source_type == "ocr":
            payload["ocrImageName"] = self.ocr_image_name or ""
            payload["ocrConfidence"] = self.ocr_confidence
        return payload


def normalize_requested_language(language: Optional[str]) -> Optional[str]:
    """Validate and normalize an optional language selector against supported values."""
    if language is None or language == "":
        return None
    if not isinstance(language, str):
        raise ValueError("language must be a string")
    cleaned = language.strip().title()
    if cleaned not in SUPPORTED_LANGUAGES:
        raise ValueError(
            "Invalid language. Allowed values: English, Hindi, Hinglish."
        )
    return cleaned


def prepare_detection_input(
    text: str,
    *,
    language: Optional[str] = None,
    source_type: str = "text",
    ocr_image_name: Optional[str] = None,
    ocr_confidence: Optional[float] = None,
) -> PreparedDetectionInput:
    """Validate and preprocess text from direct text input or OCR output."""
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Please enter non-empty text to preprocess")

    if len(text) > MAX_INPUT_TEXT_LENGTH:
        raise ValueError(
            f"Input text cannot exceed {MAX_INPUT_TEXT_LENGTH} characters"
        )

    normalized_source = (
        source_type.strip().lower()
        if isinstance(source_type, str)
        else ""
    )
    if normalized_source not in SOURCE_TYPES:
        raise ValueError("Invalid sourceType. Allowed values: text, ocr.")

    requested_lang = normalize_requested_language(language)

    validated_ocr_conf: Optional[float] = None
    if ocr_confidence is not None:
        if isinstance(ocr_confidence, bool) or not isinstance(
            ocr_confidence, (int, float)
        ):
            raise ValueError("ocrConfidence must be a number between 0 and 100")
        if ocr_confidence < 0 or ocr_confidence > 100:
            raise ValueError("ocrConfidence must be between 0 and 100")
        validated_ocr_conf = round(float(ocr_confidence), 2)

    preprocessed = preprocess_text(text, language=requested_lang)
    return PreparedDetectionInput(
        source_type=normalized_source,
        preprocessed=preprocessed,
        ocr_image_name=(
            ocr_image_name.strip()
            if isinstance(ocr_image_name, str)
            else None
        ),
        ocr_confidence=validated_ocr_conf,
    )


def prepare_ocr_detection_input(
    extracted_text: str,
    *,
    image_name: str = "",
    ocr_confidence: Optional[float] = None,
    language: Optional[str] = None,
) -> PreparedDetectionInput:
    """Convenience integration entry point for future OCR-to-NLP pipelines."""
    return prepare_detection_input(
        extracted_text,
        language=language,
        source_type="ocr",
        ocr_image_name=image_name,
        ocr_confidence=ocr_confidence,
    )
