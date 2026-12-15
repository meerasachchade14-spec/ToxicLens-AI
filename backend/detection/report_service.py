"""User-scoped analytics reports, PDF export, and schedule persistence.

Reuses the shared MongoDB ``analyses`` and ``users`` collections to compute
real per-user toxicity and language metrics, generate downloadable PDF briefs,
and persist automated dispatch preferences without duplicate collections.
"""

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Mapping, Optional

from bson import ObjectId
from bson.errors import InvalidId

from authentication.mongo import get_analyses, get_users
from authentication.validators import is_valid_email, normalize_email

from .history_service import _owner_filter, _to_utc_datetime, serialize_analysis_record

ALLOWED_REPORT_TYPES = ("weekly", "monthly")
ALLOWED_FREQUENCIES = ("Daily", "Weekly", "Monthly")

_REPORT_WINDOW_DAYS = {
    "weekly": 7,
    "monthly": 30,
}

_SNAPSHOT_CATEGORIES: list[tuple[str, str, str]] = [
    ("Harassment", "Harassment", "bg-primary"),
    ("Identity-Based Hate", "Hate Speech", "bg-secondary"),
    ("Threat", "Threat Vectors", "bg-danger"),
    ("Insult", "Insults", "bg-accent"),
    ("Profanity", "Profanity", "bg-warning"),
]

_LANGUAGE_ROWS: list[tuple[str, str]] = [
    ("English", "1. English"),
    ("Hinglish", "2. Hinglish (Code-Mixed)"),
    ("Hindi", "3. Hindi (Devanagari)"),
]


def _format_size(num_bytes: int) -> str:
    if num_bytes < 1024:
        return f"{num_bytes} B"
    if num_bytes < 1024 * 1024:
        return f"{num_bytes / 1024:.1f} KB"
    return f"{num_bytes / (1024 * 1024):.2f} MB"


def _sanitize_pdf_text(text: str) -> str:
    latin = text.encode("latin-1", errors="replace").decode("latin-1")
    return (
        latin.replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
    )


def _wrap_text(text: str, max_chars: int = 88) -> list[str]:
    cleaned = " ".join((text or "").split())
    if not cleaned:
        return [""]
    words = cleaned.split(" ")
    lines: list[str] = []
    current = ""
    for word in words:
        while len(word) > max_chars:
            if current:
                lines.append(current)
                current = ""
            lines.append(word[:max_chars])
            word = word[max_chars:]
        candidate = f"{current} {word}".strip() if current else word
        if len(candidate) <= max_chars:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def _render_pdf_document(lines: list[tuple[str, bool, int]]) -> bytes:
    """Build a valid multi-page PDF 1.4 document using Helvetica Type1 fonts.

    Each item in ``lines`` is ``(text, is_bold, font_size)``.
    """
    page_width = 595
    page_height = 842
    margin_x = 48
    start_y = 790
    min_y = 54

    pages: list[list[tuple[str, bool, int, int]]] = [[]]
    y = start_y
    for text, is_bold, size in lines:
        step = size + 6
        if y - step < min_y and pages[-1]:
            pages.append([])
            y = start_y
        pages[-1].append((text, is_bold, size, y))
        y -= step

    # Object numbering:
    # 1: Catalog, 2: Pages, 3: F1 (Helvetica), 4: F2 (Helvetica-Bold),
    # then for each page i: (5 + 2*i) = Page, (6 + 2*i) = Contents stream
    objects: list[bytes] = []
    page_obj_ids = [5 + 2 * i for i in range(len(pages))]
    kids_ref = " ".join(f"{pid} 0 R" for pid in page_obj_ids)

    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objects.append(
        f"<< /Type /Pages /Kids [{kids_ref}] /Count {len(pages)} >>".encode("ascii")
    )
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")

    for idx, page_lines in enumerate(pages):
        content_id = 6 + 2 * idx
        stream_cmds: list[str] = ["BT"]
        for text, is_bold, size, pos_y in page_lines:
            font_ref = "/F2" if is_bold else "/F1"
            safe = _sanitize_pdf_text(text)
            stream_cmds.append(f"{font_ref} {size} Tf")
            stream_cmds.append(f"1 0 0 1 {margin_x} {pos_y} Tm")
            stream_cmds.append(f"({safe}) Tj")
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1")

        page_dict = (
            f"<< /Type /Page /Parent 2 0 R "
            f"/MediaBox [0 0 {page_width} {page_height}] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> "
            f"/Contents {content_id} 0 R >>"
        ).encode("ascii")
        content_obj = (
            f"<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
            + stream_bytes
            + b"\nendstream"
        )
        objects.append(page_dict)
        objects.append(content_obj)

    chunks: list[bytes] = [b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"]
    offsets: list[int] = [0]
    current_offset = len(chunks[0])

    for obj_num, body in enumerate(objects, start=1):
        entry = f"{obj_num} 0 obj\n".encode("ascii") + body + b"\nendobj\n"
        offsets.append(current_offset)
        chunks.append(entry)
        current_offset += len(entry)

    xref_offset = current_offset
    xref_lines = [f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"]
    for off in offsets[1:]:
        xref_lines.append(f"{off:010d} 00000 n \n")
    xref_bytes = "".join(xref_lines).encode("ascii")
    trailer = (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n"
    ).encode("ascii")

    return b"".join(chunks) + xref_bytes + trailer


def _get_user_analyses(user: Mapping[str, Any]) -> list[dict[str, Any]]:
    owner_query = _owner_filter(user)
    return list(
        get_analyses()
        .find(owner_query)
        .sort([("created_at", -1), ("_id", -1)])
    )


def _compute_metrics_for_docs(docs: list[dict[str, Any]]) -> dict[str, Any]:
    total = len(docs)
    bullying = 0
    text_count = 0
    ocr_count = 0
    category_counts: dict[str, int] = defaultdict(int)
    severity_counts: dict[str, int] = {
        "Low": 0,
        "Medium": 0,
        "High": 0,
        "Extreme": 0,
    }
    language_counts: dict[str, int] = {
        "English": 0,
        "Hinglish": 0,
        "Hindi": 0,
    }

    for doc in docs:
        is_toxic = bool(
            doc.get("isBullying", doc.get("isToxic", doc.get("is_bullying", False)))
        )
        if is_toxic:
            bullying += 1

        if str(doc.get("type", "text")).strip().lower() == "ocr":
            ocr_count += 1
        else:
            text_count += 1

        sev = str(doc.get("severity", "Low")).strip().title()
        if sev in severity_counts:
            severity_counts[sev] += 1

        lang = str(doc.get("language", "English")).strip().title()
        if lang in language_counts:
            language_counts[lang] += 1

        if is_toxic:
            raw_cats = doc.get("categories")
            matched_cats: set[str] = set()
            if isinstance(raw_cats, list):
                for c in raw_cats:
                    cleaned = str(c).strip()
                    if cleaned:
                        matched_cats.add(cleaned)
            primary = str(doc.get("category", "")).strip()
            if primary and primary not in ("Safe", "Non-Toxic"):
                matched_cats.add(primary)
            for cat in matched_cats:
                category_counts[cat] += 1

    safe = max(0, total - bullying)

    # Category snapshot percentages are share of total user scans (0% when empty).
    snapshot = []
    for key, label, color_class in _SNAPSHOT_CATEGORIES:
        count = category_counts.get(key, 0)
        pct = round((count / total) * 100, 1) if total > 0 else 0.0
        snapshot.append({
            "key": key,
            "label": label,
            "count": count,
            "percentage": pct,
            "colorClass": color_class,
        })

    language_scans = []
    for lang_key, label in _LANGUAGE_ROWS:
        count = language_counts.get(lang_key, 0)
        pct = round((count / total) * 100, 1) if total > 0 else 0.0
        language_scans.append({
            "language": lang_key,
            "label": label,
            "count": count,
            "percentage": pct,
        })

    return {
        "totalScans": total,
        "bullyingCount": bullying,
        "safeCount": safe,
        "textCount": text_count,
        "ocrCount": ocr_count,
        "bySeverity": severity_counts,
        "toxicitySnapshot": snapshot,
        "languageScans": language_scans,
    }


def _filter_docs_by_window(
    docs: list[dict[str, Any]],
    report_type: str,
    now: datetime,
) -> tuple[list[dict[str, Any]], datetime, datetime]:
    days = _REPORT_WINDOW_DAYS[report_type]
    start_dt = now - timedelta(days=days)
    filtered: list[dict[str, Any]] = []
    for doc in docs:
        ts = _to_utc_datetime(doc.get("created_at") or doc.get("timestamp"))
        if ts is not None and start_dt <= ts <= now:
            filtered.append(doc)
    return filtered, start_dt, now


def _build_pdf_for_window(
    *,
    user: Mapping[str, Any],
    report_type: str,
    docs: list[dict[str, Any]],
    start_dt: datetime,
    end_dt: datetime,
) -> tuple[bytes, str]:
    metrics = _compute_metrics_for_docs(docs)
    title = (
        "ToxicLens AI - Weekly Compliance Summary"
        if report_type == "weekly"
        else "ToxicLens AI - Monthly Security Executive Brief"
    )
    user_name = str(user.get("name") or "User").strip()
    user_email = normalize_email(str(user.get("email", "")))
    date_range = f"{start_dt.strftime('%Y-%m-%d')} to {end_dt.strftime('%Y-%m-%d')} UTC"

    lines: list[tuple[str, bool, int]] = [
        (title, True, 16),
        (f"Account: {user_name} ({user_email})", False, 10),
        (f"Report Period: {date_range}", False, 10),
        (f"Generated At: {end_dt.strftime('%Y-%m-%d %H:%M:%S')} UTC", False, 10),
        ("", False, 8),
        ("Summary Metrics", True, 12),
        (
            f"Total Scans: {metrics['totalScans']}  |  Flagged: {metrics['bullyingCount']}  |  "
            f"Safe: {metrics['safeCount']}  |  Text: {metrics['textCount']}  |  OCR: {metrics['ocrCount']}",
            False,
            10,
        ),
        (
            f"Severity Breakdown - Low: {metrics['bySeverity']['Low']}, "
            f"Medium: {metrics['bySeverity']['Medium']}, "
            f"High: {metrics['bySeverity']['High']}, "
            f"Extreme: {metrics['bySeverity']['Extreme']}",
            False,
            10,
        ),
        ("", False, 8),
        ("Category Snapshot", True, 12),
    ]

    for item in metrics["toxicitySnapshot"]:
        lines.append((
            f"- {item['label']}: {item['count']} scans ({item['percentage']}%)",
            False,
            10,
        ))

    lines.append(("", False, 8))
    lines.append(("Language Distribution", True, 12))
    for item in metrics["languageScans"]:
        lines.append((
            f"- {item['language']}: {item['count']} scans ({item['percentage']}%)",
            False,
            10,
        ))

    lines.append(("", False, 8))
    lines.append(("Recent Detections in Period", True, 12))
    if not docs:
        lines.append(("No detection records were recorded in this period.", False, 10))
    else:
        for idx, doc in enumerate(docs[:25], start=1):
            rec = serialize_analysis_record(doc)
            status_label = "TOXIC" if rec["isBullying"] else "SAFE"
            header = (
                f"{idx}. [{rec['timestamp']}] {str(rec['type']).upper()} | "
                f"{status_label} | {rec['category']} | {rec['severity']} | "
                f"{rec['confidence']}% conf | {rec['language']}"
            )
            lines.append((header, True, 9))
            for wrapped in _wrap_text(str(rec["content"]), max_chars=86)[:3]:
                lines.append((f"   {wrapped}", False, 9))

    pdf_bytes = _render_pdf_document(lines)
    filename = f"toxiclens_{report_type}_report_{end_dt.strftime('%Y-%m-%d')}.pdf"
    return pdf_bytes, filename


def _serialize_schedule(user: Mapping[str, Any]) -> dict[str, object]:
    raw = user.get("reportSchedule")
    default_email = normalize_email(str(user.get("email", "")))
    if not isinstance(raw, dict):
        return {
            "enabled": False,
            "email": default_email,
            "frequency": "Weekly",
            "updatedAt": None,
            "deliveryMode": "preference_saved",
        }
    freq = str(raw.get("frequency", "Weekly")).strip().title()
    if freq not in ALLOWED_FREQUENCIES:
        freq = "Weekly"
    return {
        "enabled": bool(raw.get("enabled", False)),
        "email": normalize_email(str(raw.get("email", ""))) or default_email,
        "frequency": freq,
        "updatedAt": raw.get("updatedAt"),
        "deliveryMode": "preference_saved",
    }


def build_user_reports_data(user: Mapping[str, Any]) -> dict[str, object]:
    """Build real user-scoped analytics and PDF brief metadata for ReportsPage."""
    now = datetime.now(timezone.utc)
    all_docs = _get_user_analyses(user)
    overall_metrics = _compute_metrics_for_docs(all_docs)

    summaries = []
    for report_type, title, desc in (
        (
            "weekly",
            "Weekly Compliance Summary",
            "Last 7 days overview of your scanned contents, threat logs, and category flags.",
        ),
        (
            "monthly",
            "Monthly Security Executive Brief",
            "Last 30 days analytics of your detections, severity ratings, and language distribution.",
        ),
    ):
        window_docs, start_dt, end_dt = _filter_docs_by_window(
            all_docs, report_type, now
        )
        pdf_bytes, filename = _build_pdf_for_window(
            user=user,
            report_type=report_type,
            docs=window_docs,
            start_dt=start_dt,
            end_dt=end_dt,
        )
        summaries.append({
            "type": report_type,
            "title": title,
            "date": f"{start_dt.strftime('%b %d')} - {end_dt.strftime('%b %d, %Y')}",
            "size": _format_size(len(pdf_bytes)),
            "sizeBytes": len(pdf_bytes),
            "recordCount": len(window_docs),
            "filename": filename,
            "desc": desc,
        })

    return {
        "generatedAt": now.isoformat(),
        "summaries": summaries,
        "totalScans": overall_metrics["totalScans"],
        "bullyingCount": overall_metrics["bullyingCount"],
        "safeCount": overall_metrics["safeCount"],
        "textCount": overall_metrics["textCount"],
        "ocrCount": overall_metrics["ocrCount"],
        "bySeverity": overall_metrics["bySeverity"],
        "toxicitySnapshot": overall_metrics["toxicitySnapshot"],
        "languageScans": overall_metrics["languageScans"],
        "schedule": _serialize_schedule(user),
    }


def generate_user_report_pdf(
    user: Mapping[str, Any],
    report_type: str,
) -> tuple[bytes, str]:
    """Generate a real PDF brief for ``weekly`` or ``monthly`` user-scoped detections."""
    cleaned_type = (report_type or "").strip().lower()
    if cleaned_type not in ALLOWED_REPORT_TYPES:
        raise ValueError("Invalid report type. Allowed values: weekly, monthly.")

    now = datetime.now(timezone.utc)
    all_docs = _get_user_analyses(user)
    window_docs, start_dt, end_dt = _filter_docs_by_window(
        all_docs, cleaned_type, now
    )
    return _build_pdf_for_window(
        user=user,
        report_type=cleaned_type,
        docs=window_docs,
        start_dt=start_dt,
        end_dt=end_dt,
    )


def generate_single_detection_pdf(
    user: Mapping[str, Any],
    record_id: str,
) -> Optional[tuple[bytes, str]]:
    """Generate a real PDF report for one detection record owned by ``user``."""
    try:
        target_oid = ObjectId(record_id)
    except InvalidId as exc:
        raise ValueError("Invalid detection record ID") from exc

    owner_query = _owner_filter(user)
    doc = get_analyses().find_one({"$and": [{"_id": target_oid}, owner_query]})
    if not doc:
        return None

    rec = serialize_analysis_record(doc)
    now = datetime.now(timezone.utc)
    user_name = str(user.get("name") or "User").strip()
    user_email = normalize_email(str(user.get("email", "")))
    outcome = "Cyberbullying / Toxic" if rec["isBullying"] else "Safe / Non-Toxic"
    categories_list = rec.get("categories") or []
    categories_str = (
        ", ".join(str(c) for c in categories_list)
        if isinstance(categories_list, list) and categories_list
        else str(rec["category"])
    )

    lines: list[tuple[str, bool, int]] = [
        ("ToxicLens AI - Detection Analysis Report", True, 16),
        (f"Record ID: {rec['id']}", False, 10),
        (f"Account: {user_name} ({user_email})", False, 10),
        (f"Analyzed At: {rec['timestamp']} UTC", False, 10),
        (f"Generated At: {now.strftime('%Y-%m-%d %H:%M:%S')} UTC", False, 10),
        ("", False, 8),
        ("Classification Summary", True, 12),
        (f"Outcome: {outcome}", True, 10),
        (
            f"Input Type: {str(rec['type']).upper()}  |  Language: {rec['language']}  |  "
            f"Severity: {rec['severity']}",
            False,
            10,
        ),
        (
            f"Toxicity Score: {rec['toxicityScore']}%  |  Confidence: {rec['confidence']}%",
            False,
            10,
        ),
        (f"Categories: {categories_str}", False, 10),
        (f"Model: {rec.get('modelName') or 'unitary/toxic-bert'}", False, 10),
    ]

    label_scores = rec.get("labelScores")
    if isinstance(label_scores, dict) and label_scores:
        lines.append(("", False, 8))
        lines.append(("Model Label Probabilities", True, 12))
        formatted_scores = ", ".join(
            f"{k}: {round(float(v) * 100, 1)}%"
            for k, v in sorted(label_scores.items(), key=lambda kv: -float(kv[1]))
        )
        for wrapped in _wrap_text(formatted_scores, max_chars=88):
            lines.append((wrapped, False, 10))

    lines.append(("", False, 8))
    lines.append(("Analyzed Content", True, 12))
    for wrapped in _wrap_text(str(rec["content"]), max_chars=88):
        lines.append((wrapped, False, 10))

    explanation = str(rec.get("explanation") or "").strip()
    if explanation:
        lines.append(("", False, 8))
        lines.append(("Explainable AI Decision Logic", True, 12))
        for wrapped in _wrap_text(explanation, max_chars=88):
            lines.append((wrapped, False, 10))

    safe_rewrite = str(rec.get("safeRewrite") or "").strip()
    if safe_rewrite:
        lines.append(("", False, 8))
        lines.append(("Safe Rewrite Suggestion", True, 12))
        for wrapped in _wrap_text(safe_rewrite, max_chars=88):
            lines.append((wrapped, False, 10))

    pdf_bytes = _render_pdf_document(lines)
    filename = f"toxiclens_detection_{rec['id']}.pdf"
    return pdf_bytes, filename


def update_user_report_schedule(
    user: Mapping[str, Any],
    *,
    enabled: bool,
    email: str,
    frequency: str,
) -> dict[str, object]:
    """Persist the user's report schedule preference in MongoDB ``users``."""
    clean_email = normalize_email(email or "")
    if not clean_email or not is_valid_email(clean_email):
        raise ValueError("Please enter a valid email address")

    clean_freq = (frequency or "").strip().title()
    if clean_freq not in ALLOWED_FREQUENCIES:
        raise ValueError("Invalid frequency. Allowed values: Daily, Weekly, Monthly.")

    updated_at = datetime.now(timezone.utc).isoformat()
    schedule_doc = {
        "enabled": bool(enabled),
        "email": clean_email,
        "frequency": clean_freq,
        "updatedAt": updated_at,
    }

    result = get_users().update_one(
        {"_id": user["_id"]},
        {"$set": {"reportSchedule": schedule_doc}},
    )
    if result.matched_count == 0:
        raise ValueError("User account not found")

    return {
        **schedule_doc,
        "deliveryMode": "preference_saved",
    }
