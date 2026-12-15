from datetime import datetime, timezone
import io
import json
import math
from types import SimpleNamespace
from unittest.mock import patch

from bson import ObjectId
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, SimpleTestCase
from PIL import Image, ImageDraw, ImageFont
import torch

from authentication.utils import create_jwt, hash_password

from .inference import (
    InferenceError,
    _compute_confidence_and_score,
    _derive_categories,
    _derive_severity,
    classify_ocr_image_bytes,
    classify_text,
)
from .model_loader import (
    LoadedToxicityModel,
    ModelConfig,
    ModelLoadError,
    clear_model_cache,
    get_toxicity_model,
)
from .ocr_service import (
    MAX_OCR_IMAGE_BYTES,
    OcrEngineError,
    OcrFileTooLargeError,
    OcrValidationError,
    extract_text_from_image_bytes,
)
from .pipeline import prepare_detection_input, prepare_ocr_detection_input
from .preprocessing import (
    extract_emojis,
    handle_hashtags,
    handle_mentions,
    handle_urls,
    normalize_english_expressions,
    normalize_hinglish_expressions,
    normalize_punctuation_and_emojis,
    normalize_repeated_characters,
    normalize_unicode_and_entities,
    normalize_whitespace,
    preprocess_text,
    remove_invisible_characters,
    tokenize_text,
)


class NlpPreprocessingUnitTests(SimpleTestCase):
    def test_preserves_original_text_verbatim(self):
        raw = "  @User1 Check https://example.com/path!! YOU ARE stuuuupid 🙄🙄🙄  "
        result = preprocess_text(raw, language="English")

        self.assertEqual(result.original_text, raw)
        self.assertNotEqual(result.cleaned_text, raw)
        self.assertIn("<user>", result.cleaned_text)
        self.assertIn("<url>", result.cleaned_text)
        self.assertEqual(result.urls, ["https://example.com/path"])
        self.assertEqual(result.mentions, ["User1"])
        self.assertEqual(result.emojis, ["🙄", "🙄", "🙄"])

    def test_unicode_entities_and_zero_width_evasion_while_keeping_zwj_emoji(self):
        raw = "You &amp; your i\u200bd\u200ciot friends are ｓｔｕｐｉｄ 🤦‍♀️"
        normalized = normalize_unicode_and_entities(raw)
        cleaned = remove_invisible_characters(normalized)

        self.assertIn("&", cleaned)
        self.assertIn("idiot", cleaned)
        self.assertIn("stupid", cleaned)
        self.assertIn("🤦‍♀️", cleaned)

        full = preprocess_text("f\u200duck you 🤦‍♀️")
        self.assertIn("fuck", full.cleaned_text)
        self.assertIn("🤦‍♀️", full.cleaned_text)

    def test_urls_mentions_hashtags_and_emails(self):
        text = "Email me@example.com or ping @Troll_99 at https://bad.link/x?a=1! #StopCyberBullying #hate_speech"
        after_urls, urls = handle_urls(text)
        after_mentions, mentions = handle_mentions(after_urls)
        after_tags, hashtags = handle_hashtags(after_mentions)

        self.assertEqual(urls, ["https://bad.link/x?a=1"])
        self.assertEqual(mentions, ["Troll_99"])
        self.assertEqual(hashtags, ["StopCyberBullying", "hate_speech"])
        self.assertIn("me@example.com", after_tags)
        self.assertIn("<user>", after_tags)
        self.assertIn("<url>!", after_tags)
        self.assertIn("Stop Cyber Bullying", after_tags)
        self.assertIn("hate speech", after_tags)

    def test_repeated_characters_and_whitespace(self):
        self.assertEqual(
            normalize_repeated_characters("killlll assss bewakoooof gaaaali"),
            "kill ass bewakoof gaali",
        )
        self.assertEqual(
            normalize_whitespace("  hello\t\tworld \n\n  here  "),
            "hello world here",
        )

    def test_preserves_meaningful_emojis_punctuation_and_masked_profanity(self):
        raw = "Oh brilliant!!!! Are you f***ing serious??? b!tch🙄😡..."
        step = normalize_punctuation_and_emojis(raw)
        self.assertIn("!!", step)
        self.assertNotIn("!!!!", step)
        self.assertIn("??", step)
        self.assertNotIn("???", step)
        self.assertIn("...", step)

        emojis = extract_emojis(step)
        self.assertEqual(emojis, ["🙄", "😡"])

        tokens = tokenize_text(normalize_whitespace(step.lower()))
        self.assertIn("f***ing", tokens)
        self.assertIn("b!tch", tokens)
        self.assertIn("🙄", tokens)
        self.assertIn("😡", tokens)
        self.assertIn("!!", tokens)
        self.assertIn("??", tokens)

    def test_english_expressions_and_negation_preservation(self):
        result = preprocess_text("Don't be an idiot, u r NOT helping, stfu!!")
        self.assertIn("do not", result.cleaned_text)
        self.assertIn("not", result.tokens)
        self.assertIn("idiot", result.tokens)
        self.assertIn("shut the fuck up", result.cleaned_text)
        self.assertFalse(result.metadata["stopwords_removed"])

        self.assertEqual(
            normalize_english_expressions("KYS! You can't talk."),
            "kill yourself! You cannot talk.",
        )

    def test_hinglish_expressions_and_english_homograph_safety(self):
        hinglish_raw = "Tu bht bada bewkoof h, tujhe kch nhi pata!! #SharamKaro"
        res = preprocess_text(hinglish_raw)
        self.assertEqual(res.language, "Hinglish")
        self.assertIn("bahut", res.cleaned_text)
        self.assertIn("bewakoof", res.cleaned_text)
        self.assertIn("hai", res.cleaned_text)
        self.assertIn("kuch", res.cleaned_text)
        self.assertIn("nahi", res.cleaned_text)
        self.assertIn("sharam karo", res.cleaned_text)

        # English word "sale" must NOT be rewritten to Hinglish "saale" in English context.
        english_sale = preprocess_text("This laptop is on sale today.", language="English")
        self.assertIn("sale", english_sale.tokens)
        self.assertNotIn("saale", english_sale.tokens)

        # In Hinglish context, "sale" maps cleanly to "saale".
        hinglish_sale = normalize_hinglish_expressions(
            "chup reh sale bewkoof",
            language="Hinglish",
        )
        self.assertIn("saale", hinglish_sale)
        self.assertIn("bewakoof", hinglish_sale)

    def test_hindi_devanagari_detection_and_preservation(self):
        hindi_raw = "तुम बहुत बेवकूफ हो।"
        res = preprocess_text(hindi_raw)
        self.assertEqual(res.language, "Hindi")
        self.assertEqual(res.original_text, hindi_raw)
        self.assertIn("बेवकूफ", res.tokens)

    def test_pipeline_text_and_ocr_helpers(self):
        ocr_prepared = prepare_ocr_detection_input(
            "  @bully  Tu   paagal   hai!!  ",
            image_name="chat.png",
            ocr_confidence=94.5,
        )
        payload = ocr_prepared.to_api_payload()
        self.assertEqual(payload["sourceType"], "ocr")
        self.assertEqual(payload["originalText"], "  @bully  Tu   paagal   hai!!  ")
        self.assertEqual(payload["cleanedText"], "<user> tu pagal hai!!")
        self.assertEqual(payload["ocrImageName"], "chat.png")
        self.assertEqual(payload["ocrConfidence"], 94.5)
        self.assertFalse(payload["pipelineStatus"]["modelConfigured"])

        with self.assertRaises(ValueError):
            prepare_detection_input("   ")


class _InMemoryUsersCollection:
    def __init__(self, users_list):
        self._users = {u["_id"]: u for u in users_list}

    def find_one(self, query):
        target_id = query.get("_id")
        return self._users.get(target_id)


class DetectionPreprocessApiTests(SimpleTestCase):
    def setUp(self):
        self.client = Client()
        user_id = ObjectId()
        self.user_doc = {
            "_id": user_id,
            "name": "Tester",
            "email": "tester@example.com",
            "password_hash": hash_password("TestPass123!"),
            "role": "user",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        }
        self.fake_users = _InMemoryUsersCollection([self.user_doc])
        self.token = create_jwt(self.user_doc)

    def test_preprocess_requires_authentication(self):
        resp = self.client.post(
            "/api/detection/preprocess/",
            data=json.dumps({"text": "hello"}),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 401)

    def test_preprocess_endpoint_success_and_no_fake_prediction(self):
        raw = "@user You're a stuuuupid bewkoof!! 🙄 https://t.co/abc"
        with patch("authentication.views.get_users", return_value=self.fake_users):
            resp = self.client.post(
                "/api/detection/preprocess/",
                data=json.dumps({"text": raw, "language": "Hinglish"}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.token}",
            )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["originalText"], raw)
        self.assertIn("<user>", body["cleanedText"])
        self.assertIn("<url>", body["cleanedText"])
        self.assertIn("bewakoof", body["cleanedText"])
        self.assertIn("🙄", body["tokens"])
        self.assertTrue(body["pipelineStatus"]["modelConfigured"])
        self.assertNotIn("isBullying", body)
        self.assertNotIn("toxicityScore", body)

    def test_preprocess_validation_and_status_endpoint(self):
        with patch("authentication.views.get_users", return_value=self.fake_users):
            bad_resp = self.client.post(
                "/api/detection/preprocess/",
                data=json.dumps({"text": "   "}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.token}",
            )
            self.assertEqual(bad_resp.status_code, 400)

            status_resp = self.client.get(
                "/api/detection/status/",
                HTTP_AUTHORIZATION=f"Bearer {self.token}",
            )
            self.assertEqual(status_resp.status_code, 200)
            status_body = status_resp.json()
            self.assertTrue(status_body["preprocessingReady"])
            self.assertTrue(status_body["modelConfigured"])
            self.assertTrue(status_body["ocrEngineConfigured"])


class _FakeModel:
    def __init__(self, logits_row):
        self._logits_row = logits_row

    def __call__(self, **_kwargs):
        return SimpleNamespace(logits=torch.tensor([self._logits_row], dtype=torch.float32))


class _FakeTokenizer:
    def __call__(self, text, **_kwargs):
        self.last_text = text
        return {"input_ids": torch.tensor([[101, 102]], dtype=torch.long)}


def _logit(prob: float) -> float:
    return math.log(prob / (1.0 - prob))


class ToxicityInferenceUnitTests(SimpleTestCase):
    def tearDown(self):
        clear_model_cache()

    def test_severity_and_category_mapping_from_probabilities(self):
        non_toxic = {
            "toxic": 0.03,
            "severe_toxic": 0.01,
            "obscene": 0.01,
            "threat": 0.01,
            "insult": 0.02,
            "identity_hate": 0.01,
        }
        cat, cats = _derive_categories(
            non_toxic, is_toxic=False, category_threshold=0.5
        )
        self.assertEqual(cat, "Non-Toxic")
        self.assertEqual(cats, [])
        self.assertEqual(_derive_severity(non_toxic, is_toxic=False), "Low")
        tox_score, conf = _compute_confidence_and_score(non_toxic, is_toxic=False)
        self.assertEqual(tox_score, 3.0)
        self.assertEqual(conf, 97.0)

        extreme_threat = {
            "toxic": 0.94,
            "severe_toxic": 0.62,
            "obscene": 0.35,
            "threat": 0.88,
            "insult": 0.72,
            "identity_hate": 0.12,
        }
        cat, cats = _derive_categories(
            extreme_threat, is_toxic=True, category_threshold=0.5
        )
        self.assertEqual(cat, "Threat")
        self.assertIn("Harassment", cats)
        self.assertIn("Insult", cats)
        self.assertEqual(
            _derive_severity(extreme_threat, is_toxic=True),
            "Extreme",
        )

        identity_hate = {
            "toxic": 0.83,
            "severe_toxic": 0.15,
            "obscene": 0.20,
            "threat": 0.05,
            "insult": 0.45,
            "identity_hate": 0.78,
        }
        cat, cats = _derive_categories(
            identity_hate, is_toxic=True, category_threshold=0.5
        )
        self.assertEqual(cat, "Identity-Based Hate")
        self.assertEqual(_derive_severity(identity_hate, is_toxic=True), "High")

        mild_profanity = {
            "toxic": 0.64,
            "severe_toxic": 0.02,
            "obscene": 0.71,
            "threat": 0.01,
            "insult": 0.30,
            "identity_hate": 0.02,
        }
        cat, _ = _derive_categories(
            mild_profanity, is_toxic=True, category_threshold=0.5
        )
        self.assertEqual(cat, "Profanity")
        self.assertEqual(_derive_severity(mild_profanity, is_toxic=True), "Medium")

    def test_classify_text_uses_loaded_model_and_preserves_original(self):
        fake_tokenizer = _FakeTokenizer()
        logits = [
            _logit(0.91),
            _logit(0.12),
            _logit(0.55),
            _logit(0.04),
            _logit(0.84),
            _logit(0.03),
        ]
        loaded = LoadedToxicityModel(
            model_name="unitary/toxic-bert",
            tokenizer=fake_tokenizer,
            model=_FakeModel(logits),
            id2label={
                0: "toxicity",
                1: "severe_toxicity",
                2: "obscene",
                3: "threat",
                4: "insult",
                5: "identity_attack",
            },
            device="cpu",
            max_length=256,
        )

        raw = "  @User1 You are an iiiidiot!!  "
        with patch("detection.inference.get_toxicity_model", return_value=loaded):
            pred = classify_text(raw, language="English")

        self.assertTrue(pred.is_toxic)
        self.assertEqual(pred.primary_category, "Insult")
        self.assertIn("Profanity", pred.categories)
        self.assertIn("Harassment", pred.categories)
        self.assertEqual(pred.severity, "High")
        self.assertAlmostEqual(pred.toxicity_score, 91.0, places=1)
        self.assertAlmostEqual(pred.confidence, 91.0, places=1)
        self.assertEqual(pred.prepared.original_text, raw)
        self.assertEqual(fake_tokenizer.last_text, "<user> you are an iidiot!!")

    def test_empty_input_and_model_load_error_handling(self):
        with self.assertRaises(ValueError):
            classify_text("   ")

        with self.assertRaises(ModelLoadError):
            get_toxicity_model(ModelConfig(model_name="   "), force_reload=True)


class AnalyzeApiTests(SimpleTestCase):
    def setUp(self):
        self.client = Client()
        user_doc = {
            "_id": ObjectId(),
            "name": "Tester",
            "email": "tester@example.com",
            "password_hash": hash_password("TestPass123!"),
            "role": "user",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        }
        self.fake_users = _InMemoryUsersCollection([user_doc])
        self.token = create_jwt(user_doc)

    def test_analyze_requires_auth_and_validates_empty_input(self):
        unauth = self.client.post(
            "/api/detection/analyze/",
            data=json.dumps({"text": "hello"}),
            content_type="application/json",
        )
        self.assertEqual(unauth.status_code, 401)

        with patch("authentication.views.get_users", return_value=self.fake_users):
            empty_resp = self.client.post(
                "/api/detection/analyze/",
                data=json.dumps({"text": "   "}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.token}",
            )
        self.assertEqual(empty_resp.status_code, 400)

    def test_analyze_handles_model_load_and_inference_errors_safely(self):
        with patch("authentication.views.get_users", return_value=self.fake_users):
            with patch(
                "detection.views.classify_text",
                side_effect=ModelLoadError("Model weights unavailable"),
            ):
                resp_503 = self.client.post(
                    "/api/detection/analyze/",
                    data=json.dumps({"text": "test comment"}),
                    content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
            self.assertEqual(resp_503.status_code, 503)

            with patch(
                "detection.views.classify_text",
                side_effect=InferenceError("Runtime inference error"),
            ):
                resp_500 = self.client.post(
                    "/api/detection/analyze/",
                    data=json.dumps({"text": "test comment"}),
                    content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
            self.assertEqual(resp_500.status_code, 500)

    def test_analyze_returns_prediction_payload(self):
        fake_tokenizer = _FakeTokenizer()
        logits = [
            _logit(0.04),
            _logit(0.01),
            _logit(0.02),
            _logit(0.01),
            _logit(0.02),
            _logit(0.01),
        ]
        loaded = LoadedToxicityModel(
            model_name="unitary/toxic-bert",
            tokenizer=fake_tokenizer,
            model=_FakeModel(logits),
            id2label={
                0: "toxicity",
                1: "severe_toxicity",
                2: "obscene",
                3: "threat",
                4: "insult",
                5: "identity_attack",
            },
            device="cpu",
            max_length=256,
        )
        with patch("authentication.views.get_users", return_value=self.fake_users):
            with patch("detection.inference.get_toxicity_model", return_value=loaded):
                resp = self.client.post(
                    "/api/detection/analyze/",
                    data=json.dumps({
                        "text": "Great presentation on safety!",
                        "language": "English",
                    }),
                    content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["originalText"], "Great presentation on safety!")
        self.assertFalse(body["prediction"]["isToxic"])
        self.assertEqual(body["prediction"]["category"], "Non-Toxic")
        self.assertEqual(body["prediction"]["severity"], "Low")
        self.assertGreater(body["prediction"]["confidence"], 90.0)


def _get_test_font(size: int = 28):
    for font_name in ("arial.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf"):
        try:
            return ImageFont.truetype(font_name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def _render_test_image_bytes(
    lines: list[str],
    *,
    fmt: str = "PNG",
    bg_color: tuple[int, int, int] = (24, 24, 36),
    text_color: tuple[int, int, int] = (245, 245, 255),
) -> bytes:
    img = Image.new("RGB", (640, 200), color=bg_color)
    if lines:
        draw = ImageDraw.Draw(img)
        font = _get_test_font(28)
        y = 40
        for line in lines:
            draw.text((30, y), line, fill=text_color, font=font)
            y += 50
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


class OcrServiceAndApiTests(SimpleTestCase):
    def setUp(self):
        self.client = Client()
        user_doc = {
            "_id": ObjectId(),
            "name": "OCR Tester",
            "email": "ocr@example.com",
            "password_hash": hash_password("TestPass123!"),
            "role": "user",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        }
        self.fake_users = _InMemoryUsersCollection([user_doc])
        self.token = create_jwt(user_doc)

    def test_extracts_text_from_png_and_jpeg_without_classification(self):
        png_bytes = _render_test_image_bytes(
            ["Hello Discord user", "Please stop spamming!"],
            fmt="PNG",
        )
        png_res = extract_text_from_image_bytes(
            png_bytes,
            filename="chat.png",
            content_type="image/png",
        )
        self.assertTrue(png_res.has_text)
        self.assertIn("Hello Discord user", png_res.extracted_text)
        self.assertIn("Please stop spamming!", png_res.extracted_text)
        self.assertIsNotNone(png_res.ocr_confidence)
        self.assertEqual(png_res.image_format, "PNG")

        jpg_bytes = _render_test_image_bytes(
            ["Readable JPEG screenshot text"],
            fmt="JPEG",
        )
        jpg_res = extract_text_from_image_bytes(
            jpg_bytes,
            filename="photo.jpg",
            content_type="image/jpeg",
        )
        self.assertTrue(jpg_res.has_text)
        self.assertIn("Readable JPEG screenshot text", jpg_res.extracted_text)
        self.assertEqual(jpg_res.image_format, "JPEG")

    def test_handles_image_with_no_readable_text(self):
        blank_bytes = _render_test_image_bytes([], fmt="PNG", bg_color=(255, 255, 255))
        res = extract_text_from_image_bytes(
            blank_bytes,
            filename="blank.png",
            content_type="image/png",
        )
        self.assertFalse(res.has_text)
        self.assertEqual(res.extracted_text, "")
        self.assertEqual(res.line_count, 0)
        self.assertIsNone(res.ocr_confidence)

    def test_validates_file_type_magic_bytes_and_size(self):
        with self.assertRaises(OcrValidationError):
            extract_text_from_image_bytes(b"", filename="empty.png")

        with self.assertRaises(OcrValidationError):
            extract_text_from_image_bytes(
                b"not a real png file",
                filename="fake.png",
                content_type="image/png",
            )

        with self.assertRaises(OcrValidationError):
            extract_text_from_image_bytes(
                _render_test_image_bytes(["hi"], fmt="PNG"),
                filename="doc.txt",
                content_type="text/plain",
            )

        oversized = b"\x89PNG\r\n\x1a\n" + (b"0" * MAX_OCR_IMAGE_BYTES)
        with self.assertRaises(OcrFileTooLargeError):
            extract_text_from_image_bytes(oversized, filename="big.png")

    def test_ocr_api_endpoint_auth_validation_extraction_and_error_handling(self):
        png_bytes = _render_test_image_bytes(
            ["You are a stupid idiot!"],
            fmt="PNG",
        )
        upload = SimpleUploadedFile(
            "screenshot.png",
            png_bytes,
            content_type="image/png",
        )
        unauth = self.client.post("/api/detection/ocr/", {"image": upload})
        self.assertEqual(unauth.status_code, 401)

        fake_tokenizer = _FakeTokenizer()
        toxic_logits = [
            _logit(0.92),
            _logit(0.18),
            _logit(0.62),
            _logit(0.03),
            _logit(0.87),
            _logit(0.02),
        ]
        loaded = LoadedToxicityModel(
            model_name="unitary/toxic-bert",
            tokenizer=fake_tokenizer,
            model=_FakeModel(toxic_logits),
            id2label={
                0: "toxicity",
                1: "severe_toxicity",
                2: "obscene",
                3: "threat",
                4: "insult",
                5: "identity_attack",
            },
            device="cpu",
            max_length=256,
        )

        with patch("authentication.views.get_users", return_value=self.fake_users):
            missing = self.client.post(
                "/api/detection/ocr/",
                {},
                HTTP_AUTHORIZATION=f"Bearer {self.token}",
            )
            self.assertEqual(missing.status_code, 400)

            bad_file = SimpleUploadedFile(
                "evil.png",
                b"plain text disguised as png",
                content_type="image/png",
            )
            bad_resp = self.client.post(
                "/api/detection/ocr/",
                {"image": bad_file},
                HTTP_AUTHORIZATION=f"Bearer {self.token}",
            )
            self.assertEqual(bad_resp.status_code, 400)

            invalid_lang_upload = SimpleUploadedFile(
                "screenshot.png",
                png_bytes,
                content_type="image/png",
            )
            bad_lang_resp = self.client.post(
                "/api/detection/ocr/",
                {"image": invalid_lang_upload, "language": "Spanish"},
                HTTP_AUTHORIZATION=f"Bearer {self.token}",
            )
            self.assertEqual(bad_lang_resp.status_code, 400)

            ok_upload = SimpleUploadedFile(
                "screenshot.png",
                png_bytes,
                content_type="image/png",
            )
            with patch("detection.inference.get_toxicity_model", return_value=loaded):
                ok_resp = self.client.post(
                    "/api/detection/ocr/",
                    {"image": ok_upload},
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
            self.assertEqual(ok_resp.status_code, 200)
            body = ok_resp.json()
            self.assertTrue(body["hasText"])
            self.assertEqual(body["sourceType"], "ocr")
            self.assertIn("You are a stupid idiot!", body["extractedText"])
            self.assertEqual(body["originalText"], body["extractedText"])
            self.assertEqual(fake_tokenizer.last_text, "you are a stupid idiot!")
            self.assertIsNotNone(body["prediction"])
            self.assertTrue(body["prediction"]["isToxic"])
            self.assertTrue(body["prediction"]["isBullying"])
            self.assertEqual(body["prediction"]["category"], "Insult")
            self.assertIn("Insult", body["prediction"]["categories"])
            self.assertIn("Profanity", body["prediction"]["categories"])
            self.assertEqual(body["prediction"]["severity"], "High")
            self.assertAlmostEqual(body["prediction"]["toxicityScore"], 92.0, places=1)
            self.assertAlmostEqual(body["prediction"]["confidence"], 92.0, places=1)
            self.assertTrue(body["pipelineStatus"]["ocrEngineConfigured"])
            self.assertTrue(body["pipelineStatus"]["modelConfigured"])

            blank_upload = SimpleUploadedFile(
                "blank.png",
                _render_test_image_bytes([], fmt="PNG", bg_color=(255, 255, 255)),
                content_type="image/png",
            )
            with patch(
                "detection.inference.get_toxicity_model",
                side_effect=AssertionError("Model should not be called on empty OCR output"),
            ):
                blank_resp = self.client.post(
                    "/api/detection/ocr/",
                    {"image": blank_upload},
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
            self.assertEqual(blank_resp.status_code, 200)
            blank_body = blank_resp.json()
            self.assertFalse(blank_body["hasText"])
            self.assertEqual(blank_body["extractedText"], "")
            self.assertIsNone(blank_body["prediction"])

            with patch(
                "detection.inference.extract_text_from_image_bytes",
                side_effect=OcrEngineError("OCR runtime unavailable"),
            ):
                err_upload = SimpleUploadedFile(
                    "screenshot.png",
                    png_bytes,
                    content_type="image/png",
                )
                err_resp = self.client.post(
                    "/api/detection/ocr/",
                    {"image": err_upload},
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
            self.assertEqual(err_resp.status_code, 503)

            with patch(
                "detection.inference.get_toxicity_model",
                side_effect=ModelLoadError("Model weights unavailable"),
            ):
                ml_err_upload = SimpleUploadedFile(
                    "screenshot.png",
                    png_bytes,
                    content_type="image/png",
                )
                ml_err_resp = self.client.post(
                    "/api/detection/ocr/",
                    {"image": ml_err_upload},
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
            self.assertEqual(ml_err_resp.status_code, 503)

            with patch(
                "detection.inference.classify_prepared_input",
                side_effect=InferenceError("Runtime inference error"),
            ):
                inf_err_upload = SimpleUploadedFile(
                    "screenshot.png",
                    png_bytes,
                    content_type="image/png",
                )
                inf_err_resp = self.client.post(
                    "/api/detection/ocr/",
                    {"image": inf_err_upload},
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
            self.assertEqual(inf_err_resp.status_code, 500)

    def test_classify_ocr_image_bytes_handles_nontoxic_and_empty_images(self):
        fake_tokenizer = _FakeTokenizer()
        safe_logits = [
            _logit(0.03),
            _logit(0.01),
            _logit(0.01),
            _logit(0.01),
            _logit(0.02),
            _logit(0.01),
        ]
        loaded = LoadedToxicityModel(
            model_name="unitary/toxic-bert",
            tokenizer=fake_tokenizer,
            model=_FakeModel(safe_logits),
            id2label={
                0: "toxicity",
                1: "severe_toxicity",
                2: "obscene",
                3: "threat",
                4: "insult",
                5: "identity_attack",
            },
            device="cpu",
            max_length=256,
        )

        safe_png = _render_test_image_bytes(
            ["Great presentation on safety!"],
            fmt="PNG",
        )
        with patch("detection.inference.get_toxicity_model", return_value=loaded):
            safe_res = classify_ocr_image_bytes(
                safe_png,
                filename="safe.png",
                content_type="image/png",
                language="Auto",
            )
        self.assertTrue(safe_res.extraction.has_text)
        self.assertIsNotNone(safe_res.prediction)
        assert safe_res.prediction is not None
        self.assertFalse(safe_res.prediction.is_toxic)
        self.assertEqual(safe_res.prediction.primary_category, "Non-Toxic")
        self.assertEqual(safe_res.prediction.severity, "Low")
        self.assertEqual(safe_res.prediction.prepared.source_type, "ocr")

        blank_png = _render_test_image_bytes([], fmt="PNG", bg_color=(255, 255, 255))
        empty_res = classify_ocr_image_bytes(
            blank_png,
            filename="blank.png",
            content_type="image/png",
        )
        self.assertFalse(empty_res.extraction.has_text)
        self.assertIsNone(empty_res.prediction)
