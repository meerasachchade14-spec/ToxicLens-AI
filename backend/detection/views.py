from django.views.decorators.csrf import csrf_exempt

from authentication.views import (
    get_authenticated_user,
    get_request_data,
    require_post,
    response,
)

from .pipeline import prepare_detection_input
from .preprocessing import SUPPORTED_LANGUAGES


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

    return response(
        "Text preprocessed successfully",
        200,
        **prepared.to_api_payload(),
    )


@csrf_exempt
def pipeline_status(request):
    """Report current detection pipeline capabilities without simulated metrics."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    _, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    return response(
        "Detection pipeline status fetched",
        200,
        preprocessingReady=True,
        modelConfigured=False,
        ocrEngineConfigured=False,
        supportedLanguages=list(SUPPORTED_LANGUAGES),
    )
