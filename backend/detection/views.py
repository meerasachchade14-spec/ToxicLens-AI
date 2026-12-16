import logging

from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt

logger = logging.getLogger(__name__)

from authentication.views import (
    get_authenticated_user,
    get_request_data,
    require_post,
    response,
)

from .history_service import (
    DEFAULT_HISTORY_PAGE_SIZE,
    MAX_HISTORY_PAGE_SIZE,
    clear_user_history,
    delete_user_history_record,
    list_user_history,
    save_analysis_record,
    set_history_record_saved,
)
from .inference import InferenceError, classify_ocr_image_bytes, classify_text
from .model_loader import ModelLoadError, get_model_status
from .ocr_service import (
    MAX_OCR_IMAGE_BYTES,
    OcrEngineError,
    OcrFileTooLargeError,
    OcrValidationError,
    get_ocr_status,
)
from .pipeline import prepare_detection_input
from .preprocessing import SUPPORTED_LANGUAGES
from .report_service import (
    build_user_reports_data,
    generate_single_detection_pdf,
    generate_user_report_pdf,
    update_user_report_schedule,
)


@csrf_exempt
def preprocess_view(request):
    """Preprocess raw text or OCR-extracted text via the NLP pipeline."""
    method_error = require_post(request)
    if method_error:
        return method_error

    _, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    data = get_request_data(request)
    if data is None:
        return response("Invalid request data", 400)

    raw_text = data.get("text")
    raw_language = data.get("language")
    source_type = data.get("sourceType", "text")
    ocr_image_name = data.get("ocrImageName")
    ocr_confidence = data.get("ocrConfidence")

    try:
        prepared = prepare_detection_input(
            raw_text,
            language=raw_language,
            source_type=source_type,
            ocr_image_name=ocr_image_name,
            ocr_confidence=ocr_confidence,
        )
    except ValueError as exc:
        return response(str(exc), 400)

    payload = prepared.to_api_payload()
    payload["pipelineStatus"] = {
        "preprocessingReady": True,
        "modelConfigured": True,
        "ocrEngineConfigured": True,
    }
    return response(
        "Text preprocessed successfully",
        200,
        **payload,
    )


@csrf_exempt
def analyze_view(request):
    """Preprocess and classify text for toxicity and cyberbullying using the ML model."""
    method_error = require_post(request)
    if method_error:
        return method_error

    user, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    data = get_request_data(request)
    if data is None:
        return response("Invalid request data", 400)

    raw_text = data.get("text")
    raw_language = data.get("language")
    source_type = data.get("sourceType", "text")
    ocr_image_name = data.get("ocrImageName")
    ocr_confidence = data.get("ocrConfidence")

    try:
        prediction = classify_text(
            raw_text,
            language=raw_language,
            source_type=source_type,
            ocr_image_name=ocr_image_name,
            ocr_confidence=ocr_confidence,
        )
    except ValueError as exc:
        return response(str(exc), 400)
    except ModelLoadError as exc:
        logger.warning("Text analysis model unavailable: %s", exc)
        if "multilingual" in str(exc).lower():
            return response(
                "Multilingual toxicity model is unavailable for the detected language.",
                503,
            )
        return response("Toxicity classification model is currently unavailable.", 503)
    except InferenceError as exc:
        logger.exception("Text classification inference failed: %s", exc)
        return response(
            "Text classification failed due to an internal inference error.",
            500,
        )

    saved_record = save_analysis_record(user=user, prediction=prediction)
    return response(
        "Text analyzed successfully",
        200,
        **prediction.to_api_payload(),
        record=saved_record,
        recordId=saved_record["id"],
    )


@csrf_exempt
def ocr_extract_view(request):
    """Validate uploaded screenshot, extract OCR text, and run toxicity classification."""
    method_error = require_post(request)
    if method_error:
        return method_error

    user, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    uploaded_file = request.FILES.get("image") or request.FILES.get("file")
    if uploaded_file is None:
        return response(
            "Please upload a PNG, JPG, or JPEG image file.",
            400,
        )

    if getattr(uploaded_file, "size", 0) > MAX_OCR_IMAGE_BYTES:
        uploaded_file.close()
        max_mb = MAX_OCR_IMAGE_BYTES // (1024 * 1024)
        return response(f"Image size must be less than {max_mb}MB.", 413)

    try:
        image_bytes = uploaded_file.read(MAX_OCR_IMAGE_BYTES + 1)
    finally:
        uploaded_file.close()

    if len(image_bytes) > MAX_OCR_IMAGE_BYTES:
        max_mb = MAX_OCR_IMAGE_BYTES // (1024 * 1024)
        return response(f"Image size must be less than {max_mb}MB.", 413)

    requested_language = request.POST.get("language")

    try:
        ocr_result = classify_ocr_image_bytes(
            image_bytes,
            filename=getattr(uploaded_file, "name", "") or "screenshot",
            content_type=getattr(uploaded_file, "content_type", "") or "",
            language=requested_language,
        )
    except ValueError as exc:
        return response(str(exc), 400)
    except OcrFileTooLargeError as exc:
        return response(str(exc), 413)
    except OcrValidationError as exc:
        return response(str(exc), 400)
    except OcrEngineError as exc:
        logger.warning("OCR service unavailable: %s", exc)
        return response("OCR extraction service is temporarily unavailable.", 503)
    except ModelLoadError as exc:
        logger.warning("OCR toxicity model unavailable: %s", exc)
        if "multilingual" in str(exc).lower():
            return response(
                "Multilingual toxicity model is unavailable for the detected language.",
                503,
            )
        return response("Toxicity classification model is currently unavailable.", 503)
    except InferenceError as exc:
        logger.exception("OCR classification inference failed: %s", exc)
        return response(
            "OCR text classification failed due to an internal inference error.",
            500,
        )

    saved_record = None
    if ocr_result.prediction is not None:
        saved_record = save_analysis_record(
            user=user,
            prediction=ocr_result.prediction,
            extraction=ocr_result.extraction,
        )

    msg = (
        "Screenshot analyzed successfully"
        if ocr_result.extraction.has_text
        else "No readable text found in the uploaded image."
    )
    extra_fields = {"record": saved_record}
    if saved_record is not None:
        extra_fields["recordId"] = saved_record["id"]

    return response(
        msg,
        200,
        **ocr_result.to_api_payload(),
        **extra_fields,
    )


def _parse_positive_int(raw_value, default, minimum, maximum):
    if raw_value is None or raw_value == "":
        return default, None
    try:
        parsed = int(raw_value)
    except (TypeError, ValueError):
        return None, "must be an integer"
    if parsed < minimum or parsed > maximum:
        return None, f"must be between {minimum} and {maximum}"
    return parsed, None


@csrf_exempt
def history_view(request):
    """Fetch or clear detection history strictly for the authenticated user."""
    user, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    if request.method == "GET":
        page, page_err = _parse_positive_int(
            request.GET.get("page"), 1, 1, 10000
        )
        if page_err:
            return response(f"page {page_err}", 400)

        page_size, size_err = _parse_positive_int(
            request.GET.get("pageSize"),
            DEFAULT_HISTORY_PAGE_SIZE,
            1,
            MAX_HISTORY_PAGE_SIZE,
        )
        if size_err:
            return response(f"pageSize {size_err}", 400)

        data = list_user_history(
            user,
            page=page,
            page_size=page_size,
            search=request.GET.get("search", ""),
            severity=request.GET.get("severity", "All"),
            category=request.GET.get("category", "All"),
            language=request.GET.get("language", "All"),
            source_type=request.GET.get("type", "All"),
        )
        return response(
            "Detection history fetched successfully",
            200,
            **data,
        )

    if request.method == "DELETE":
        deleted_count = clear_user_history(user)
        return response(
            "Detection history cleared successfully",
            200,
            deletedCount=deleted_count,
        )

    return response("Method not allowed", 405)


@csrf_exempt
def history_detail_view(request, record_id):
    """Update bookmark status (PATCH) or delete (DELETE) a user-owned record."""
    if request.method not in ("PATCH", "DELETE"):
        return response("Method not allowed", 405)

    user, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    if request.method == "PATCH":
        data = get_request_data(request)
        if data is None:
            return response("Invalid request data", 400)

        is_saved = data.get("isSaved")
        if not isinstance(is_saved, bool):
            return response("isSaved must be a boolean", 400)

        try:
            updated_record = set_history_record_saved(
                user, record_id, is_saved=is_saved
            )
        except ValueError as exc:
            return response(str(exc), 400)

        if not updated_record:
            return response("Detection record not found", 404)

        msg = (
            "Detection record bookmarked."
            if is_saved
            else "Detection record removed from bookmarks."
        )
        return response(msg, 200, record=updated_record)

    try:
        deleted = delete_user_history_record(user, record_id)
    except ValueError as exc:
        return response(str(exc), 400)

    if not deleted:
        return response("Detection record not found", 404)

    return response(
        "Detection record deleted successfully",
        200,
        recordId=record_id,
    )


@csrf_exempt
def reports_view(request):
    """Fetch user-scoped analytics/report metadata or save schedule preferences."""
    user, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    if request.method == "GET":
        data = build_user_reports_data(user)
        return response(
            "User reports fetched successfully",
            200,
            **data,
        )

    if request.method == "PATCH":
        data = get_request_data(request)
        if data is None:
            return response("Invalid request data", 400)

        enabled = data.get("enabled", True)
        if not isinstance(enabled, bool):
            return response("enabled must be a boolean", 400)

        email = data.get("email", "")
        frequency = data.get("frequency", "Weekly")
        if not isinstance(email, str) or not isinstance(frequency, str):
            return response("email and frequency must be strings", 400)

        try:
            schedule = update_user_report_schedule(
                user,
                enabled=enabled,
                email=email,
                frequency=frequency,
            )
        except ValueError as exc:
            return response(str(exc), 400)

        msg = (
            f"Automated {schedule['frequency']} report schedule saved."
            if schedule["enabled"]
            else "Automated report schedule disabled."
        )
        return response(msg, 200, schedule=schedule)

    return response("Method not allowed", 405)


@csrf_exempt
def reports_pdf_view(request):
    """Generate and stream a real user-scoped PDF report (period or single record)."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    user, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    record_id = (request.GET.get("recordId") or "").strip()
    if record_id:
        try:
            single_pdf = generate_single_detection_pdf(user, record_id)
        except ValueError as exc:
            return response(str(exc), 400)
        if not single_pdf:
            return response("Detection record not found", 404)
        pdf_bytes, filename = single_pdf
    else:
        report_type = request.GET.get("type", "weekly")
        try:
            pdf_bytes, filename = generate_user_report_pdf(user, report_type)
        except ValueError as exc:
            return response(str(exc), 400)

    http_resp = HttpResponse(pdf_bytes, content_type="application/pdf")
    http_resp["Content-Disposition"] = f'attachment; filename="{filename}"'
    http_resp["Content-Length"] = str(len(pdf_bytes))
    return http_resp


@csrf_exempt
def pipeline_status(request):
    """Report current detection pipeline capabilities without simulated metrics."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    _, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    model_status = get_model_status()
    ocr_status = get_ocr_status()
    return response(
        "Detection pipeline status fetched",
        200,
        preprocessingReady=True,
        supportedLanguages=list(SUPPORTED_LANGUAGES),
        **model_status,
        **ocr_status,
    )
