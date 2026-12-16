"""Real OCR text extraction service for ToxicLens AI.

Validates uploaded PNG/JPG/JPEG screenshot images and extracts readable text
using RapidOCR (ONNX Runtime) without generating synthetic text or running
toxicity classification.
"""

from dataclasses import asdict, dataclass
import io
import os
from pathlib import Path
import threading
from typing import Any, Optional

from django.conf import settings
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

OCR_ENGINE_NAME = "rapidocr-onnxruntime"
MAX_OCR_IMAGE_BYTES = getattr(settings, "OCR_MAX_IMAGE_SIZE_BYTES", 5 * 1024 * 1024)
MAX_OCR_IMAGE_PIXELS = 25_000_000

ALLOWED_EXTENSIONS = frozenset({".png", ".jpg", ".jpeg"})
ALLOWED_MIME_TYPES = frozenset({"image/png", "image/jpeg", "image/jpg"})
ALLOWED_PILLOW_FORMATS = frozenset({"PNG", "JPEG"})


class OcrValidationError(ValueError):
    """Raised when the uploaded OCR image fails format, integrity, or content checks."""


class OcrFileTooLargeError(OcrValidationError):
    """Raised when the uploaded OCR image exceeds the maximum allowed size."""


class OcrEngineError(RuntimeError):
    """Raised when the OCR engine fails to initialize or process an image."""


@dataclass(frozen=True)
class OcrLine:
    """Single text line detected by the OCR engine."""

    text: str
    confidence: float


@dataclass(frozen=True)
class OcrExtractionResult:
    """Structured OCR extraction output returned to callers and API views."""

    image_name: str
    image_format: str
    width: int
    height: int
    file_size_bytes: int
    has_text: bool
    extracted_text: str
    lines: list[OcrLine]
    line_count: int
    ocr_confidence: Optional[float]
    ocr_engine: str

    def to_api_payload(self) -> dict[str, object]:
        return {
            "imageName": self.image_name,
            "imageFormat": self.image_format,
            "width": self.width,
            "height": self.height,
            "fileSizeBytes": self.file_size_bytes,
            "hasText": self.has_text,
            "extractedText": self.extracted_text,
            "lines": [asdict(line) for line in self.lines],
            "lineCount": self.line_count,
            "ocrConfidence": self.ocr_confidence,
            "ocrEngine": self.ocr_engine,
        }


_OCR_LOCK = threading.Lock()
_OCR_ENGINE: Optional[Any] = None
_LAST_OCR_ERROR: Optional[str] = None


def get_ocr_engine(*, force_reload: bool = False) -> Any:
    """Return a cached thread-safe RapidOCR engine instance."""
    global _OCR_ENGINE, _LAST_OCR_ERROR

    with _OCR_LOCK:
        if not force_reload and _OCR_ENGINE is not None:
            return _OCR_ENGINE

        try:
            from rapidocr_onnxruntime import RapidOCR

            _OCR_ENGINE = RapidOCR()
            _LAST_OCR_ERROR = None
            return _OCR_ENGINE
        except Exception as exc:
            _LAST_OCR_ERROR = "OCR engine failed to initialize."
            raise OcrEngineError(
                f"Unable to initialize OCR engine: {exc}"
            ) from exc


def clear_ocr_engine_cache() -> None:
    """Clear cached OCR engine instance (used in unit tests)."""
    global _OCR_ENGINE, _LAST_OCR_ERROR
    with _OCR_LOCK:
        _OCR_ENGINE = None
        _LAST_OCR_ERROR = None


def get_ocr_status() -> dict[str, object]:
    """Report OCR engine configuration and readiness."""
    with _OCR_LOCK:
        loaded = _OCR_ENGINE is not None
        last_error = _LAST_OCR_ERROR

    return {
        "ocrEngineConfigured": True,
        "ocrEngine": OCR_ENGINE_NAME,
        "ocrEngineLoaded": loaded,
        "ocrMaxFileSizeBytes": MAX_OCR_IMAGE_BYTES,
        "ocrAllowedFormats": ["PNG", "JPG", "JPEG"],
        "ocrLastError": last_error,
    }


def _has_valid_magic_bytes(image_bytes: bytes) -> bool:
    is_png = image_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpeg = image_bytes.startswith(b"\xff\xd8\xff")
    return is_png or is_jpeg


def validate_and_load_image(
    image_bytes: bytes,
    *,
    filename: str = "",
    content_type: str = "",
) -> tuple[Image.Image, str, str]:
    """Validate uploaded image bytes, extension, MIME type, size, and integrity."""
    if not isinstance(image_bytes, (bytes, bytearray)) or len(image_bytes) == 0:
        raise OcrValidationError("Uploaded image file is empty.")

    raw_bytes = bytes(image_bytes)
    if len(raw_bytes) > MAX_OCR_IMAGE_BYTES:
        max_mb = MAX_OCR_IMAGE_BYTES // (1024 * 1024)
        raise OcrFileTooLargeError(
            f"Image size must be less than {max_mb}MB."
        )

    safe_name = os.path.basename((filename or "").strip()) or "screenshot"
    ext = Path(safe_name).suffix.lower()
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise OcrValidationError(
            "Unsupported file type. Please upload a PNG, JPG, or JPEG image."
        )

    cleaned_mime = (content_type or "").split(";", 1)[0].strip().lower()
    if cleaned_mime and cleaned_mime not in ALLOWED_MIME_TYPES:
        raise OcrValidationError(
            "Unsupported content type. Please upload a PNG, JPG, or JPEG image."
        )

    if not _has_valid_magic_bytes(raw_bytes):
        raise OcrValidationError(
            "Invalid image file. Only genuine PNG, JPG, or JPEG images are supported."
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            img_format = (probe.format or "").upper()
            if img_format not in ALLOWED_PILLOW_FORMATS:
                raise OcrValidationError(
                    "Unsupported image format. Please upload a PNG, JPG, or JPEG image."
                )
            width, height = probe.size
            if width <= 0 or height <= 0 or (width * height) > MAX_OCR_IMAGE_PIXELS:
                raise OcrValidationError(
                    "Image dimensions are invalid or exceed the supported limit."
                )
            probe.verify()

        with Image.open(io.BytesIO(raw_bytes)) as loaded:
            transposed = ImageOps.exif_transpose(loaded)
            rgb_image = transposed.convert("RGB")
            rgb_image.load()
            return rgb_image, safe_name, img_format
    except OcrValidationError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        raise OcrValidationError(
            "Unable to decode uploaded image. Please upload a valid PNG, JPG, or JPEG file."
        ) from exc


def _extract_box_bounds(raw_box: Any) -> Optional[tuple[float, float, float, float]]:
    if not isinstance(raw_box, (list, tuple)) or len(raw_box) < 4:
        return None
    xs: list[float] = []
    ys: list[float] = []
    for point in raw_box:
        if not isinstance(point, (list, tuple)) or len(point) < 2:
            return None
        try:
            xs.append(float(point[0]))
            ys.append(float(point[1]))
        except (TypeError, ValueError):
            return None
    return min(xs), min(ys), max(xs), max(ys)


def _boxes_share_visual_line(
    line_y_min: float,
    line_y_max: float,
    box_y_min: float,
    box_y_max: float,
) -> bool:
    line_height = max(1.0, line_y_max - line_y_min)
    box_height = max(1.0, box_y_max - box_y_min)
    overlap = min(line_y_max, box_y_max) - max(line_y_min, box_y_min)
    if overlap >= 0.45 * min(line_height, box_height):
        return True
    line_center = (line_y_min + line_y_max) / 2.0
    box_center = (box_y_min + box_y_max) / 2.0
    return abs(line_center - box_center) <= 0.45 * min(line_height, box_height)


def _parse_ocr_results(raw_results: Any) -> list[OcrLine]:
    if not raw_results:
        return []

    boxed_segments: list[tuple[tuple[float, float, float, float], str, float]] = []
    unboxed_lines: list[OcrLine] = []

    for item in raw_results:
        if not isinstance(item, (list, tuple)) or len(item) < 3:
            continue
        raw_text = str(item[1] or "").strip()
        if not raw_text:
            continue
        try:
            conf_float = float(item[2])
        except (TypeError, ValueError):
            conf_float = 0.0
        clamped_pct = round(max(0.0, min(1.0, conf_float)) * 100.0, 2)

        bounds = _extract_box_bounds(item[0])
        if bounds is None:
            unboxed_lines.append(OcrLine(text=raw_text, confidence=clamped_pct))
        else:
            boxed_segments.append((bounds, raw_text, clamped_pct))

    if not boxed_segments:
        return unboxed_lines

    # Sort top-to-bottom then left-to-right before grouping boxes on the same line.
    boxed_segments.sort(key=lambda seg: ((seg[0][1] + seg[0][3]) / 2.0, seg[0][0]))

    grouped_lines: list[list[tuple[tuple[float, float, float, float], str, float]]] = []
    line_y_ranges: list[tuple[float, float]] = []

    for seg in boxed_segments:
        (_, y_min, _, y_max), _, _ = seg
        placed = False
        for idx, (cur_y_min, cur_y_max) in enumerate(line_y_ranges):
            if _boxes_share_visual_line(cur_y_min, cur_y_max, y_min, y_max):
                grouped_lines[idx].append(seg)
                line_y_ranges[idx] = (min(cur_y_min, y_min), max(cur_y_max, y_max))
                placed = True
                break
        if not placed:
            grouped_lines.append([seg])
            line_y_ranges.append((y_min, y_max))

    parsed: list[OcrLine] = []
    for group in grouped_lines:
        group.sort(key=lambda seg: seg[0][0])
        line_text = " ".join(seg[1] for seg in group).strip()
        avg_conf = round(sum(seg[2] for seg in group) / len(group), 2)
        if line_text:
            parsed.append(OcrLine(text=line_text, confidence=avg_conf))

    parsed.extend(unboxed_lines)
    return parsed


def extract_text_from_image_bytes(
    image_bytes: bytes,
    *,
    filename: str = "",
    content_type: str = "",
) -> OcrExtractionResult:
    """Validate an uploaded image and extract readable text using RapidOCR."""
    rgb_image, safe_name, img_format = validate_and_load_image(
        image_bytes,
        filename=filename,
        content_type=content_type,
    )
    width, height = rgb_image.size
    file_size = len(image_bytes)

    engine = get_ocr_engine()
    try:
        image_array = np.asarray(rgb_image)
        raw_results, _ = engine(image_array)
    except OcrEngineError:
        raise
    except Exception as exc:
        raise OcrEngineError(f"OCR extraction failed: {exc}") from exc

    lines = _parse_ocr_results(raw_results)
    has_text = len(lines) > 0
    extracted_text = "\n".join(line.text for line in lines)
    avg_confidence = (
        round(sum(line.confidence for line in lines) / len(lines), 2)
        if lines
        else None
    )

    return OcrExtractionResult(
        image_name=safe_name,
        image_format=img_format,
        width=width,
        height=height,
        file_size_bytes=file_size,
        has_text=has_text,
        extracted_text=extracted_text,
        lines=lines,
        line_count=len(lines),
        ocr_confidence=avg_confidence,
        ocr_engine=OCR_ENGINE_NAME,
    )
