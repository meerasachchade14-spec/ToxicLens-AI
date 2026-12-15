"""MongoDB persistence and user-scoped history service for ToxicLens AI.

Stores real Text Detection and OCR Detection predictions in the shared
``analyses`` collection and enforces strict per-user ownership on reads
and deletions.
"""

from datetime import datetime, timezone
import math
import re
from typing import Any, Mapping, Optional

from bson import ObjectId
from bson.errors import InvalidId

from authentication.mongo import get_analyses
from authentication.validators import normalize_email

from .inference import ToxicityPrediction
from .ocr_service import OcrExtractionResult

DEFAULT_HISTORY_PAGE_SIZE = 8
MAX_HISTORY_PAGE_SIZE = 100


def _to_utc_datetime(value: Any) -> Optional[datetime]:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
    if isinstance(value, str) and value.strip():
        try:
            parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return _to_utc_datetime(parsed)
        except ValueError:
            return None
    return None


def _owner_filter(user: Mapping[str, Any]) -> dict[str, Any]:
    """Build a strict MongoDB ownership filter for the authenticated user."""
    user_id_str = str(user.get("_id", "")).strip()
    user_email = normalize_email(str(user.get("email", "")))

    if user_id_str and user_email:
        return {
            "$or": [
                {"user_id": user_id_str},
                {"user_id": {"$exists": False}, "email": user_email},
            ]
        }
    if user_id_str:
        return {"user_id": user_id_str}
    if user_email:
        return {"user_id": {"$exists": False}, "email": user_email}
    raise ValueError("Authenticated user identifier is missing")


def serialize_analysis_record(doc: Mapping[str, Any]) -> dict[str, object]:
    """Serialize a MongoDB ``analyses`` document into the frontend ScanRecord shape."""
    ts = _to_utc_datetime(doc.get("created_at") or doc.get("timestamp"))
    timestamp_str = ts.strftime("%Y-%m-%d %H:%M") if ts else ""
    created_at_iso = ts.isoformat() if ts else ""

    raw_type = str(doc.get("type", "text")).strip().lower()
    record_type = "ocr" if raw_type == "ocr" else "text"

    is_bullying = bool(
        doc.get("isBullying", doc.get("isToxic", doc.get("is_bullying", False)))
    )
    confidence = round(float(doc.get("confidence", 0.0) or 0.0), 1)
    toxicity_score = round(float(doc.get("toxicityScore", 0.0) or 0.0), 1)

    severity = str(doc.get("severity", "Low")).strip().title()
    if severity not in ("Low", "Medium", "High", "Extreme"):
        severity = "Low"

    category = str(
        doc.get("category") or ("Harassment" if is_bullying else "Non-Toxic")
    ).strip()
    raw_categories = doc.get("categories")
    categories = (
        [str(c) for c in raw_categories if str(c).strip()]
        if isinstance(raw_categories, list)
        else []
    )

    label_scores = doc.get("labelScores")
    if not isinstance(label_scores, dict):
        label_scores = None

    language = str(doc.get("language", "English")).strip().title()
    if language not in ("English", "Hindi", "Hinglish"):
        language = "English"

    saved_at_dt = _to_utc_datetime(doc.get("savedAt"))
    payload: dict[str, object] = {
        "id": str(doc.get("_id", "")),
        "timestamp": timestamp_str,
        "createdAt": created_at_iso,
        "content": str(doc.get("content", "")),
        "type": record_type,
        "isBullying": is_bullying,
        "isToxic": is_bullying,
        "isSaved": bool(doc.get("isSaved", False)),
        "savedAt": saved_at_dt.isoformat() if saved_at_dt else None,
        "confidence": confidence,
        "toxicityScore": toxicity_score,
        "severity": severity,
        "category": category,
        "categories": categories,
        "labelScores": label_scores,
        "modelName": str(doc.get("modelName", "")),
        "language": language,
        "flaggedWords": (
            list(doc.get("flaggedWords"))
            if isinstance(doc.get("flaggedWords"), list)
            else []
        ),
        "explanation": str(doc.get("explanation", "")),
        "safeRewrite": str(doc.get("safeRewrite", "")),
    }

    if record_type == "ocr":
        payload["ocrImageName"] = str(doc.get("ocrImageName", ""))
        ocr_conf = doc.get("ocrConfidence")
        if isinstance(ocr_conf, (int, float)) and not isinstance(ocr_conf, bool):
            payload["ocrConfidence"] = round(float(ocr_conf), 2)

    return payload


def save_analysis_record(
    *,
    user: Mapping[str, Any],
    prediction: ToxicityPrediction,
    extraction: Optional[OcrExtractionResult] = None,
) -> dict[str, object]:
    """Persist a verified ML toxicity analysis in MongoDB ``analyses``."""
    user_id_str = str(user.get("_id", "")).strip()
    if not user_id_str:
        raise ValueError("Authenticated user ID is required to save history")

    original_text = prediction.prepared.original_text
    if not isinstance(original_text, str) or not original_text.strip():
        raise ValueError("Cannot save empty analysis content")

    source_type = (
        "ocr" if prediction.prepared.source_type == "ocr" else "text"
    )
    now = datetime.now(timezone.utc)

    doc: dict[str, Any] = {
        "user_id": user_id_str,
        "email": normalize_email(str(user.get("email", ""))),
        "type": source_type,
        "content": original_text,
        "cleanedText": prediction.prepared.model_input_text,
        "isToxic": bool(prediction.is_toxic),
        "isBullying": bool(prediction.is_toxic),
        "toxicityScore": round(float(prediction.toxicity_score), 2),
        "confidence": round(float(prediction.confidence), 2),
        "severity": prediction.severity,
        "category": prediction.primary_category,
        "categories": list(prediction.categories),
        "labelScores": dict(prediction.label_scores),
        "language": prediction.prepared.preprocessed.language,
        "detectedLanguageHint": prediction.prepared.preprocessed.detected_language_hint,
        "explanation": prediction.explanation,
        "modelName": prediction.model_name,
        "isSaved": False,
        "savedAt": None,
        "created_at": now,
    }

    if source_type == "ocr":
        doc["ocrImageName"] = (
            extraction.image_name
            if extraction is not None
            else (prediction.prepared.ocr_image_name or "")
        )
        ocr_conf = (
            extraction.ocr_confidence
            if extraction is not None
            else prediction.prepared.ocr_confidence
        )
        doc["ocrConfidence"] = ocr_conf
        if extraction is not None:
            doc["ocrEngine"] = extraction.ocr_engine
            doc["ocrLineCount"] = extraction.line_count

    insert_res = get_analyses().insert_one(doc)
    doc["_id"] = insert_res.inserted_id
    return serialize_analysis_record(doc)


def list_user_history(
    user: Mapping[str, Any],
    *,
    page: int = 1,
    page_size: int = DEFAULT_HISTORY_PAGE_SIZE,
    search: str = "",
    severity: str = "All",
    category: str = "All",
    language: str = "All",
    source_type: str = "All",
) -> dict[str, object]:
    """Fetch paginated, filtered detection history owned by ``user``."""
    owner_query = _owner_filter(user)
    clauses: list[dict[str, Any]] = [owner_query]

    clean_severity = (severity or "All").strip()
    if clean_severity and clean_severity != "All":
        clauses.append({"severity": clean_severity.title()})

    clean_language = (language or "All").strip()
    if clean_language and clean_language != "All":
        clauses.append({"language": clean_language.title()})

    clean_type = (source_type or "All").strip().lower()
    if clean_type in ("text", "ocr"):
        clauses.append({"type": clean_type})

    clean_category = (category or "All").strip()
    if clean_category and clean_category != "All":
        if clean_category.lower() in ("safe", "non-toxic"):
            clauses.append({
                "$or": [
                    {"isBullying": False},
                    {"category": {"$in": ["Safe", "Non-Toxic"]}},
                ]
            })
        else:
            clauses.append({
                "$or": [
                    {"category": clean_category},
                    {"categories": clean_category},
                ]
            })

    clean_search = (search or "").strip()
    if clean_search:
        escaped = re.escape(clean_search)
        search_or: list[dict[str, Any]] = [
            {"content": {"$regex": escaped, "$options": "i"}},
            {"ocrImageName": {"$regex": escaped, "$options": "i"}},
        ]
        if ObjectId.is_valid(clean_search):
            search_or.append({"_id": ObjectId(clean_search)})
        clauses.append({"$or": search_or})

    final_query: dict[str, Any] = (
        clauses[0] if len(clauses) == 1 else {"$and": clauses}
    )

    col = get_analyses()

    # Compute overall summary stats for this user across all stored records.
    total_scans = col.count_documents(owner_query)
    bullying_count = col.count_documents({
        "$and": [
            owner_query,
            {"$or": [{"isBullying": True}, {"isToxic": True}]},
        ]
    })
    safe_count = max(0, total_scans - bullying_count)
    ocr_count = col.count_documents({"$and": [owner_query, {"type": "ocr"}]})
    text_count = max(0, total_scans - ocr_count)

    filtered_total = col.count_documents(final_query)
    safe_page_size = max(1, min(MAX_HISTORY_PAGE_SIZE, int(page_size)))
    total_pages = max(1, math.ceil(filtered_total / safe_page_size)) if filtered_total else 1
    safe_page = max(1, min(int(page), total_pages))
    skip = (safe_page - 1) * safe_page_size

    cursor = (
        col.find(final_query)
        .sort([("created_at", -1), ("_id", -1)])
        .skip(skip)
        .limit(safe_page_size)
    )
    records = [serialize_analysis_record(doc) for doc in cursor]

    return {
        "records": records,
        "pagination": {
            "page": safe_page,
            "pageSize": safe_page_size,
            "totalItems": filtered_total,
            "totalPages": total_pages if filtered_total else 0,
            "hasNext": filtered_total > 0 and safe_page < total_pages,
            "hasPrev": filtered_total > 0 and safe_page > 1,
        },
        "summary": {
            "totalScans": total_scans,
            "safeCount": safe_count,
            "bullyingCount": bullying_count,
            "textCount": text_count,
            "ocrCount": ocr_count,
        },
    }


def set_history_record_saved(
    user: Mapping[str, Any],
    record_id: str,
    *,
    is_saved: bool,
) -> Optional[dict[str, object]]:
    """Bookmark or unbookmark an existing detection record owned by ``user``."""
    try:
        target_oid = ObjectId(record_id)
    except InvalidId as exc:
        raise ValueError("Invalid detection record ID") from exc

    owner_query = _owner_filter(user)
    ownership_filter = {"$and": [{"_id": target_oid}, owner_query]}
    col = get_analyses()

    saved_at = datetime.now(timezone.utc) if is_saved else None
    result = col.update_one(
        ownership_filter,
        {"$set": {"isSaved": bool(is_saved), "savedAt": saved_at}},
    )
    if result.matched_count == 0:
        return None

    updated = col.find_one(ownership_filter)
    if not updated:
        return None
    return serialize_analysis_record(updated)


def delete_user_history_record(user: Mapping[str, Any], record_id: str) -> bool:
    """Delete a single history record only if owned by ``user``."""
    try:
        target_oid = ObjectId(record_id)
    except InvalidId as exc:
        raise ValueError("Invalid detection record ID") from exc

    owner_query = _owner_filter(user)
    result = get_analyses().delete_one({
        "$and": [{"_id": target_oid}, owner_query]
    })
    return result.deleted_count > 0


def clear_user_history(user: Mapping[str, Any]) -> int:
    """Delete all history records owned by ``user`` and return deleted count."""
    owner_query = _owner_filter(user)
    result = get_analyses().delete_many(owner_query)
    return int(result.deleted_count)
