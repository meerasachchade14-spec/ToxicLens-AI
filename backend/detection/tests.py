import os
import copy
from datetime import datetime, timedelta, timezone
import io
import json
import math
import re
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
    _canonicalize_label_scores,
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
    get_model_status,
    get_multilingual_fallback_model_config,
    get_multilingual_model_config,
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

    def update_one(self, query, update):
        target_id = query.get("_id")
        doc = self._users.get(target_id)
        if not doc:
            return SimpleNamespace(matched_count=0, modified_count=0)
        for key, val in update.get("$set", {}).items():
            doc[key] = val
        return SimpleNamespace(matched_count=1, modified_count=1)


def _matches_mongo_query(doc, query):
    if not query:
        return True
    for key, condition in query.items():
        if key == "$and":
            if not all(_matches_mongo_query(doc, sub) for sub in condition):
                return False
        elif key == "$or":
            if not any(_matches_mongo_query(doc, sub) for sub in condition):
                return False
        elif isinstance(condition, dict):
            val = doc.get(key)
            if "$exists" in condition:
                exists = key in doc
                if exists != bool(condition["$exists"]):
                    return False
            if "$in" in condition:
                if isinstance(val, list):
                    if not any(v in condition["$in"] for v in val):
                        return False
                elif val not in condition["$in"]:
                    return False
            if "$regex" in condition:
                flags = re.IGNORECASE if "i" in condition.get("$options", "") else 0
                if not isinstance(val, str) or not re.search(condition["$regex"], val, flags):
                    return False
        else:
            val = doc.get(key)
            if isinstance(val, list):
                if condition not in val:
                    return False
            elif val != condition:
                return False
    return True


class _InMemoryCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, key_spec):
        for field, direction in reversed(key_spec):
            self._docs.sort(
                key=lambda d: d.get(field) or "",
                reverse=(direction < 0),
            )
        return self

    def skip(self, count):
        self._docs = self._docs[count:]
        return self

    def limit(self, count):
        self._docs = self._docs[:count]
        return self

    def __iter__(self):
        return iter(self._docs)


class _InMemoryAnalysesCollection:
    def __init__(self, initial_docs=None):
        self.docs = [copy.deepcopy(d) for d in (initial_docs or [])]

    def insert_one(self, doc):
        stored = copy.deepcopy(doc)
        if "_id" not in stored:
            stored["_id"] = ObjectId()
        self.docs.append(stored)
        return SimpleNamespace(inserted_id=stored["_id"])

    def count_documents(self, query):
        return sum(1 for d in self.docs if _matches_mongo_query(d, query))

    def find_one(self, query=None):
        for doc in self.docs:
            if _matches_mongo_query(doc, query or {}):
                return copy.deepcopy(doc)
        return None

    def update_one(self, query, update):
        for doc in self.docs:
            if _matches_mongo_query(doc, query):
                for key, val in update.get("$set", {}).items():
                    doc[key] = val
                return SimpleNamespace(matched_count=1, modified_count=1)
        return SimpleNamespace(matched_count=0, modified_count=0)

    def find(self, query=None):
        matched = [
            copy.deepcopy(d)
            for d in self.docs
            if _matches_mongo_query(d, query or {})
        ]
        return _InMemoryCursor(matched)

    def delete_one(self, query):
        for idx, doc in enumerate(self.docs):
            if _matches_mongo_query(doc, query):
                self.docs.pop(idx)
                return SimpleNamespace(deleted_count=1)
        return SimpleNamespace(deleted_count=0)

    def delete_many(self, query):
        before = len(self.docs)
        self.docs = [d for d in self.docs if not _matches_mongo_query(d, query)]
        return SimpleNamespace(deleted_count=before - len(self.docs))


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
        self.fake_analyses = _InMemoryAnalysesCollection()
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
        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.history_service.get_analyses",
            return_value=self.fake_analyses,
        ):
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
        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.history_service.get_analyses",
            return_value=self.fake_analyses,
        ):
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
        self.fake_analyses = _InMemoryAnalysesCollection()
        self.token = create_jwt(user_doc)

    def test_analyze_requires_auth_and_validates_empty_input(self):
        unauth = self.client.post(
            "/api/detection/analyze/",
            data=json.dumps({"text": "hello"}),
            content_type="application/json",
        )
        self.assertEqual(unauth.status_code, 401)

        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.history_service.get_analyses",
            return_value=self.fake_analyses,
        ):
            empty_resp = self.client.post(
                "/api/detection/analyze/",
                data=json.dumps({"text": "   "}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.token}",
            )
        self.assertEqual(empty_resp.status_code, 400)

    def test_analyze_handles_model_load_and_inference_errors_safely(self):
        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.history_service.get_analyses",
            return_value=self.fake_analyses,
        ):
            with patch(
                "detection.views.classify_text",
                side_effect=ModelLoadError("OSError: C:\\secrets\\model_cache failed"),
            ):
                resp_503 = self.client.post(
                    "/api/detection/analyze/",
                    data=json.dumps({"text": "test comment"}),
                    content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
            self.assertEqual(resp_503.status_code, 503)
            self.assertNotIn("C:\\secrets", resp_503.json()["message"])

            with patch(
                "detection.views.classify_text",
                side_effect=InferenceError("RuntimeError at torch/nn/functional.py line 99"),
            ):
                resp_500 = self.client.post(
                    "/api/detection/analyze/",
                    data=json.dumps({"text": "test comment"}),
                    content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {self.token}",
                )
            self.assertEqual(resp_500.status_code, 500)
            self.assertNotIn("functional.py", resp_500.json()["message"])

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
        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.history_service.get_analyses",
            return_value=self.fake_analyses,
        ):
            with patch(
                "detection.history_service.get_analyses",
                return_value=self.fake_analyses,
            ):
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
        self.assertEqual(len(self.fake_analyses.docs), 1)
        self.assertEqual(body["record"]["id"], str(self.fake_analyses.docs[0]["_id"]))
        self.assertEqual(self.fake_analyses.docs[0]["type"], "text")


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
        self.fake_analyses = _InMemoryAnalysesCollection()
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

        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.history_service.get_analyses",
            return_value=self.fake_analyses,
        ):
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
            self.assertIsNone(blank_body["record"])
            # Only the single successful toxic OCR classification was persisted (not blank/error calls).
            self.assertEqual(len(self.fake_analyses.docs), 1)
            self.assertEqual(self.fake_analyses.docs[0]["type"], "ocr")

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


class DetectionHistoryApiTests(SimpleTestCase):
    def setUp(self):
        self.client = Client()
        self.alice = {
            "_id": ObjectId(),
            "name": "Alice",
            "email": "alice@example.com",
            "password_hash": hash_password("AlicePass123!"),
            "role": "user",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        }
        self.bob = {
            "_id": ObjectId(),
            "name": "Bob",
            "email": "bob@example.com",
            "password_hash": hash_password("BobPass123!"),
            "role": "user",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        }
        self.fake_users = _InMemoryUsersCollection([self.alice, self.bob])
        self.fake_analyses = _InMemoryAnalysesCollection()
        self.alice_token = create_jwt(self.alice)
        self.bob_token = create_jwt(self.bob)

    def _loaded_model(self, probs):
        return LoadedToxicityModel(
            model_name="unitary/toxic-bert",
            tokenizer=_FakeTokenizer(),
            model=_FakeModel([_logit(p) for p in probs]),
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

    def test_history_requires_authentication(self):
        self.assertEqual(self.client.get("/api/detection/history/").status_code, 401)
        self.assertEqual(self.client.delete("/api/detection/history/").status_code, 401)
        self.assertEqual(
            self.client.delete(f"/api/detection/history/{ObjectId()}/").status_code,
            401,
        )

    def test_text_and_ocr_persist_real_predictions_with_strict_user_isolation(self):
        toxic_model = self._loaded_model([0.93, 0.14, 0.58, 0.03, 0.85, 0.02])
        safe_model = self._loaded_model([0.02, 0.01, 0.01, 0.01, 0.01, 0.01])

        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.history_service.get_analyses",
            return_value=self.fake_analyses,
        ):
            # Alice runs a real Text Detection
            with patch("detection.inference.get_toxicity_model", return_value=toxic_model):
                alice_text = self.client.post(
                    "/api/detection/analyze/",
                    data=json.dumps({"text": "You are an idiot!", "language": "English"}),
                    content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
                )
            self.assertEqual(alice_text.status_code, 200)
            alice_text_id = alice_text.json()["recordId"]

            # Alice runs a real OCR Detection
            png_bytes = _render_test_image_bytes(["Great job team!"], fmt="PNG")
            ocr_upload = SimpleUploadedFile("praise.png", png_bytes, content_type="image/png")
            with patch("detection.inference.get_toxicity_model", return_value=safe_model):
                alice_ocr = self.client.post(
                    "/api/detection/ocr/",
                    {"image": ocr_upload},
                    HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
                )
            self.assertEqual(alice_ocr.status_code, 200)
            alice_ocr_id = alice_ocr.json()["recordId"]

            # Failed analysis must NOT create a history record
            with patch(
                "detection.inference.get_toxicity_model",
                side_effect=ModelLoadError("weights missing"),
            ):
                failed_resp = self.client.post(
                    "/api/detection/analyze/",
                    data=json.dumps({"text": "should not be saved"}),
                    content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
                )
            self.assertEqual(failed_resp.status_code, 503)

            # Bob runs his own Text Detection
            with patch("detection.inference.get_toxicity_model", return_value=safe_model):
                bob_text = self.client.post(
                    "/api/detection/analyze/",
                    data=json.dumps({"text": "Bob private safe note", "language": "English"}),
                    content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {self.bob_token}",
                )
            self.assertEqual(bob_text.status_code, 200)
            bob_id = bob_text.json()["recordId"]

            # Total stored in collection is 3 (2 for Alice, 1 for Bob)
            self.assertEqual(len(self.fake_analyses.docs), 3)

            # Alice sees only her 2 records
            alice_hist = self.client.get(
                "/api/detection/history/",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(alice_hist.status_code, 200)
            alice_data = alice_hist.json()
            self.assertEqual(alice_data["pagination"]["totalItems"], 2)
            self.assertEqual(alice_data["summary"]["totalScans"], 2)
            self.assertEqual(alice_data["summary"]["textCount"], 1)
            self.assertEqual(alice_data["summary"]["ocrCount"], 1)
            returned_ids = {r["id"] for r in alice_data["records"]}
            self.assertEqual(returned_ids, {alice_text_id, alice_ocr_id})
            self.assertNotIn(bob_id, returned_ids)

            # Bob sees only his 1 record
            bob_hist = self.client.get(
                "/api/detection/history/",
                HTTP_AUTHORIZATION=f"Bearer {self.bob_token}",
            ).json()
            self.assertEqual(bob_hist["pagination"]["totalItems"], 1)
            self.assertEqual(bob_hist["records"][0]["id"], bob_id)

            # Alice CANNOT delete Bob's record
            forbidden_del = self.client.delete(
                f"/api/detection/history/{bob_id}/",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(forbidden_del.status_code, 404)
            self.assertEqual(len(self.fake_analyses.docs), 3)

            # Alice CAN delete her own record
            ok_del = self.client.delete(
                f"/api/detection/history/{alice_text_id}/",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(ok_del.status_code, 200)
            self.assertEqual(len(self.fake_analyses.docs), 2)

            # Alice clearing history does NOT delete Bob's record
            clear_resp = self.client.delete(
                "/api/detection/history/",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(clear_resp.status_code, 200)
            self.assertEqual(clear_resp.json()["deletedCount"], 1)
            self.assertEqual(len(self.fake_analyses.docs), 1)
            self.assertEqual(str(self.fake_analyses.docs[0]["_id"]), bob_id)

    def test_history_filtering_and_pagination(self):
        now = datetime.now(timezone.utc)
        seeded = []
        for idx in range(10):
            seeded.append({
                "_id": ObjectId(),
                "user_id": str(self.alice["_id"]),
                "email": self.alice["email"],
                "type": "ocr" if idx % 2 == 0 else "text",
                "content": f"Message {idx} {'insult' if idx < 4 else 'friendly'}",
                "isBullying": idx < 4,
                "isToxic": idx < 4,
                "toxicityScore": 85.0 if idx < 4 else 4.0,
                "confidence": 85.0 if idx < 4 else 96.0,
                "severity": "High" if idx < 4 else "Low",
                "category": "Insult" if idx < 4 else "Non-Toxic",
                "categories": ["Insult", "Harassment"] if idx < 4 else [],
                "language": "Hinglish" if idx % 3 == 0 else "English",
                "explanation": "Model explanation",
                "created_at": now - timedelta(minutes=idx),
            })
        seeded.append({
            "_id": ObjectId(),
            "user_id": str(self.bob["_id"]),
            "email": self.bob["email"],
            "type": "text",
            "content": "Bob should never appear",
            "isBullying": True,
            "severity": "High",
            "category": "Insult",
            "language": "English",
            "created_at": now,
        })
        self.fake_analyses = _InMemoryAnalysesCollection(seeded)

        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.history_service.get_analyses",
            return_value=self.fake_analyses,
        ):
            page1 = self.client.get(
                "/api/detection/history/?page=1&pageSize=8",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            ).json()
            self.assertEqual(len(page1["records"]), 8)
            self.assertEqual(page1["pagination"]["totalItems"], 10)
            self.assertEqual(page1["pagination"]["totalPages"], 2)
            self.assertTrue(page1["pagination"]["hasNext"])
            self.assertFalse(page1["pagination"]["hasPrev"])

            page2 = self.client.get(
                "/api/detection/history/?page=2&pageSize=8",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            ).json()
            self.assertEqual(len(page2["records"]), 2)
            self.assertFalse(page2["pagination"]["hasNext"])
            self.assertTrue(page2["pagination"]["hasPrev"])

            filtered = self.client.get(
                "/api/detection/history/?severity=High&category=Insult&search=Message",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            ).json()
            self.assertEqual(filtered["pagination"]["totalItems"], 4)
            self.assertTrue(all(r["severity"] == "High" for r in filtered["records"]))

            bad_page = self.client.get(
                "/api/detection/history/?page=abc",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(bad_page.status_code, 400)


class DetectionReportsApiTests(SimpleTestCase):
    def setUp(self):
        self.client = Client()
        self.alice = {
            "_id": ObjectId(),
            "name": "Alice",
            "email": "alice@example.com",
            "password_hash": hash_password("AlicePass123!"),
            "role": "user",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        }
        self.bob = {
            "_id": ObjectId(),
            "name": "Bob",
            "email": "bob@example.com",
            "password_hash": hash_password("BobPass123!"),
            "role": "user",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        }
        self.fake_users = _InMemoryUsersCollection([self.alice, self.bob])
        self.fake_analyses = _InMemoryAnalysesCollection()
        self.alice_token = create_jwt(self.alice)
        self.bob_token = create_jwt(self.bob)

    def test_reports_endpoints_require_authentication(self):
        self.assertEqual(self.client.get("/api/detection/reports/").status_code, 401)
        self.assertEqual(
            self.client.patch(
                "/api/detection/reports/",
                data=json.dumps({"enabled": True, "email": "a@b.com", "frequency": "Weekly"}),
                content_type="application/json",
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.get("/api/detection/reports/pdf/?type=weekly").status_code,
            401,
        )

    def test_user_scoped_reports_metrics_real_pdf_and_schedule_persistence(self):
        now = datetime.now(timezone.utc)
        self.fake_analyses = _InMemoryAnalysesCollection([
            {
                "_id": ObjectId(),
                "user_id": str(self.alice["_id"]),
                "email": self.alice["email"],
                "type": "text",
                "content": "You are an idiot!",
                "isBullying": True,
                "isToxic": True,
                "toxicityScore": 91.0,
                "confidence": 91.0,
                "severity": "High",
                "category": "Insult",
                "categories": ["Harassment", "Insult"],
                "language": "English",
                "created_at": now - timedelta(days=2),
            },
            {
                "_id": ObjectId(),
                "user_id": str(self.alice["_id"]),
                "email": self.alice["email"],
                "type": "ocr",
                "content": "Bhai achha kaam kiya",
                "isBullying": False,
                "isToxic": False,
                "toxicityScore": 2.0,
                "confidence": 98.0,
                "severity": "Low",
                "category": "Non-Toxic",
                "categories": [],
                "language": "Hinglish",
                "created_at": now - timedelta(days=15),
            },
            # Bob's record must NEVER appear in Alice's report metrics or PDF
            {
                "_id": ObjectId(),
                "user_id": str(self.bob["_id"]),
                "email": self.bob["email"],
                "type": "text",
                "content": "Bob private threat",
                "isBullying": True,
                "isToxic": True,
                "toxicityScore": 95.0,
                "confidence": 95.0,
                "severity": "Extreme",
                "category": "Threat",
                "categories": ["Threat"],
                "language": "Hindi",
                "created_at": now - timedelta(days=1),
            },
        ])

        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.report_service.get_users", return_value=self.fake_users
        ), patch(
            "detection.report_service.get_analyses", return_value=self.fake_analyses
        ):
            rep_resp = self.client.get(
                "/api/detection/reports/",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(rep_resp.status_code, 200)
            rep = rep_resp.json()

            self.assertEqual(rep["totalScans"], 2)
            self.assertEqual(rep["bullyingCount"], 1)
            self.assertEqual(rep["safeCount"], 1)
            self.assertEqual(rep["textCount"], 1)
            self.assertEqual(rep["ocrCount"], 1)

            snapshot = {item["key"]: item for item in rep["toxicitySnapshot"]}
            self.assertEqual(snapshot["Harassment"]["count"], 1)
            self.assertEqual(snapshot["Harassment"]["percentage"], 50.0)
            self.assertEqual(snapshot["Insult"]["count"], 1)
            self.assertEqual(snapshot["Threat"]["count"], 0)

            langs = {item["language"]: item for item in rep["languageScans"]}
            self.assertEqual(langs["English"]["percentage"], 50.0)
            self.assertEqual(langs["Hinglish"]["percentage"], 50.0)
            self.assertEqual(langs["Hindi"]["count"], 0)

            summaries = {item["type"]: item for item in rep["summaries"]}
            self.assertEqual(summaries["weekly"]["recordCount"], 1)
            self.assertEqual(summaries["monthly"]["recordCount"], 2)
            self.assertGreater(summaries["weekly"]["sizeBytes"], 500)

            # Download real weekly PDF and verify PDF binary structure & isolation
            pdf_resp = self.client.get(
                "/api/detection/reports/pdf/?type=weekly",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(pdf_resp.status_code, 200)
            self.assertEqual(pdf_resp["Content-Type"], "application/pdf")
            self.assertIn("attachment; filename=", pdf_resp["Content-Disposition"])
            pdf_bytes = pdf_resp.content
            self.assertTrue(pdf_bytes.startswith(b"%PDF-1.4"))
            self.assertIn(b"%%EOF", pdf_bytes)
            self.assertIn(b"alice@example.com", pdf_bytes)
            self.assertIn(b"You are an idiot!", pdf_bytes)
            self.assertNotIn(b"Bob private threat", pdf_bytes)

            bad_pdf = self.client.get(
                "/api/detection/reports/pdf/?type=yearly",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(bad_pdf.status_code, 400)

            # Persist schedule preference in user document
            bad_sched = self.client.patch(
                "/api/detection/reports/",
                data=json.dumps({"enabled": True, "email": "not-an-email", "frequency": "Weekly"}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(bad_sched.status_code, 400)

            save_sched = self.client.patch(
                "/api/detection/reports/",
                data=json.dumps({"enabled": True, "email": "alerts@example.com", "frequency": "Daily"}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(save_sched.status_code, 200)
            self.assertTrue(save_sched.json()["schedule"]["enabled"])
            self.assertEqual(save_sched.json()["schedule"]["frequency"], "Daily")

            # Reloading reports reflects persisted schedule
            reloaded = self.client.get(
                "/api/detection/reports/",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            ).json()
            self.assertTrue(reloaded["schedule"]["enabled"])
            self.assertEqual(reloaded["schedule"]["email"], "alerts@example.com")
            self.assertEqual(reloaded["schedule"]["frequency"], "Daily")

            # Disable schedule
            cancel_sched = self.client.patch(
                "/api/detection/reports/",
                data=json.dumps({"enabled": False, "email": "alerts@example.com", "frequency": "Daily"}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(cancel_sched.status_code, 200)
            self.assertFalse(cancel_sched.json()["schedule"]["enabled"])

    def test_bookmark_save_without_duplicates_and_single_detection_pdf(self):
        now = datetime.now(timezone.utc)
        alice_id = ObjectId()
        bob_id = ObjectId()
        self.fake_analyses = _InMemoryAnalysesCollection([
            {
                "_id": alice_id,
                "user_id": str(self.alice["_id"]),
                "email": self.alice["email"],
                "type": "text",
                "content": "You are a pathetic loser!",
                "isBullying": True,
                "isToxic": True,
                "toxicityScore": 94.0,
                "confidence": 94.0,
                "severity": "High",
                "category": "Insult",
                "categories": ["Harassment", "Insult"],
                "labelScores": {"toxic": 0.94, "insult": 0.89},
                "language": "English",
                "explanation": "Flagged as toxic insult.",
                "modelName": "unitary/toxic-bert",
                "isSaved": False,
                "savedAt": None,
                "created_at": now,
            },
            {
                "_id": bob_id,
                "user_id": str(self.bob["_id"]),
                "email": self.bob["email"],
                "type": "text",
                "content": "Bob secret content",
                "isBullying": False,
                "isToxic": False,
                "toxicityScore": 1.0,
                "confidence": 99.0,
                "severity": "Low",
                "category": "Non-Toxic",
                "categories": [],
                "language": "English",
                "created_at": now,
            },
        ])

        with patch("authentication.views.get_users", return_value=self.fake_users), patch(
            "detection.history_service.get_analyses", return_value=self.fake_analyses
        ), patch(
            "detection.report_service.get_analyses", return_value=self.fake_analyses
        ):
            # Bookmark Alice's existing record without creating duplicates
            save_resp = self.client.patch(
                f"/api/detection/history/{alice_id}/",
                data=json.dumps({"isSaved": True}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(save_resp.status_code, 200)
            self.assertTrue(save_resp.json()["record"]["isSaved"])
            self.assertIsNotNone(save_resp.json()["record"]["savedAt"])
            self.assertEqual(len(self.fake_analyses.docs), 2)

            # Unbookmark Alice's record
            unsave_resp = self.client.patch(
                f"/api/detection/history/{alice_id}/",
                data=json.dumps({"isSaved": False}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(unsave_resp.status_code, 200)
            self.assertFalse(unsave_resp.json()["record"]["isSaved"])
            self.assertEqual(len(self.fake_analyses.docs), 2)

            # Invalid bookmark payload or cross-user access rejected
            bad_save = self.client.patch(
                f"/api/detection/history/{alice_id}/",
                data=json.dumps({"isSaved": "yes"}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(bad_save.status_code, 400)

            cross_save = self.client.patch(
                f"/api/detection/history/{bob_id}/",
                data=json.dumps({"isSaved": True}),
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(cross_save.status_code, 404)

            # Single-detection PDF download
            pdf_resp = self.client.get(
                f"/api/detection/reports/pdf/?recordId={alice_id}",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(pdf_resp.status_code, 200)
            self.assertEqual(pdf_resp["Content-Type"], "application/pdf")
            self.assertIn(f"toxiclens_detection_{alice_id}.pdf", pdf_resp["Content-Disposition"])
            self.assertTrue(pdf_resp.content.startswith(b"%PDF-1.4"))
            self.assertIn(b"%%EOF", pdf_resp.content)
            self.assertIn(b"You are a pathetic loser!", pdf_resp.content)
            self.assertNotIn(b"Bob secret content", pdf_resp.content)

            # Cross-user and invalid recordId PDF checks
            cross_pdf = self.client.get(
                f"/api/detection/reports/pdf/?recordId={bob_id}",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(cross_pdf.status_code, 404)

            bad_pdf = self.client.get(
                "/api/detection/reports/pdf/?recordId=not-valid",
                HTTP_AUTHORIZATION=f"Bearer {self.alice_token}",
            )
            self.assertEqual(bad_pdf.status_code, 400)


class MultilingualRoutingAndCalibrationTests(SimpleTestCase):
    def tearDown(self):
        clear_model_cache()

    def test_devanagari_matra_normalization_and_hinglish_autodetect(self):
        cleaned = normalize_repeated_characters("तू पाागल है क्याा😡😡")
        self.assertEqual(cleaned, "तू पागल है क्या😡😡")

        hindi_pre = preprocess_text("तू बकवाास बंद कर 😡😡")
        self.assertEqual(hindi_pre.language, "Hindi")
        self.assertIn("बकवास", hindi_pre.cleaned_text)
        self.assertIn("😡", hindi_pre.emojis)

        safe_hinglish = preprocess_text("kal subah meeting 10 baje hai, sab ready rehna.")
        self.assertEqual(safe_hinglish.language, "Hinglish")

        toxic_hinglish = preprocess_text("tu nalayak insaan hai")
        self.assertEqual(toxic_hinglish.language, "Hinglish")

    def test_canonicalizes_seven_head_hinglish_labels(self):
        id2label = {
            0: "profanity_vulgarity",
            1: "targeted_abuse_harassment",
            2: "discriminatory_hate_speech",
            3: "caste",
            4: "communal_religious",
            5: "regional_xenophobic",
            6: "misogyny_gender",
        }
        probs = [0.76, 0.91, 0.12, 0.04, 0.03, 0.05, 0.18]
        scores = _canonicalize_label_scores(probs, id2label)

        self.assertAlmostEqual(scores["obscene"], 0.76, places=4)
        self.assertAlmostEqual(scores["insult"], 0.91, places=4)
        self.assertAlmostEqual(scores["identity_hate"], 0.18, places=4)
        self.assertAlmostEqual(scores["toxic"], 0.91, places=4)

        cat, cats = _derive_categories(scores, is_toxic=True, category_threshold=0.5)
        self.assertEqual(cat, "Insult")
        self.assertIn("Profanity", cats)
        self.assertIn("Harassment", cats)

    def test_multi_model_cache_retains_both_models_concurrently(self):
        clear_model_cache()
        primary_cfg = ModelConfig(model_name="unitary/toxic-bert")
        multi_cfg = get_multilingual_model_config()

        primary_loaded = LoadedToxicityModel(
            model_name=primary_cfg.model_name,
            tokenizer=_FakeTokenizer(),
            model=_FakeModel([0.0] * 6),
            id2label={0: "toxic"},
            device="cpu",
            max_length=256,
        )
        multi_loaded = LoadedToxicityModel(
            model_name=multi_cfg.model_name,
            tokenizer=_FakeTokenizer(),
            model=_FakeModel([0.0] * 7),
            id2label={0: "profanity_vulgarity"},
            device="cpu",
            max_length=256,
        )

        with patch(
            "detection.model_loader.load_toxicity_model",
            side_effect=[primary_loaded, multi_loaded],
        ) as loader_mock:
            m1 = get_toxicity_model(primary_cfg)
            m2 = get_toxicity_model(multi_cfg)
            m1_again = get_toxicity_model(primary_cfg)

        self.assertEqual(loader_mock.call_count, 2)
        self.assertIs(m1, primary_loaded)
        self.assertIs(m2, multi_loaded)
        self.assertIs(m1_again, primary_loaded)

        status = get_model_status()
        self.assertTrue(status["modelLoaded"])
        self.assertEqual(
            status["loadedModels"],
            [primary_cfg.model_name, multi_cfg.model_name],
        )

        # Transient error for an unavailable config clears cleanly on healthy cache hit
        with patch(
            "detection.model_loader.load_toxicity_model",
            side_effect=ModelLoadError("transient failure"),
        ):
            with self.assertRaises(ModelLoadError):
                get_toxicity_model(ModelConfig(model_name="broken/model"))
        self.assertIsNotNone(get_model_status()["lastError"])
        get_toxicity_model(primary_cfg)
        self.assertIsNone(get_model_status()["lastError"])

    def test_language_routing_and_english_uncertainty_calibration(self):
        english_model = LoadedToxicityModel(
            model_name="unitary/toxic-bert",
            tokenizer=_FakeTokenizer(),
            model=_FakeModel([
                _logit(0.92),  # toxic
                _logit(0.01),  # severe_toxic
                _logit(0.55),  # obscene
                _logit(0.01),  # threat
                _logit(0.18),  # insult (< 0.50 -> triggers secondary check)
                _logit(0.01),  # identity_hate
            ]),
            id2label={
                0: "toxic",
                1: "severe_toxic",
                2: "obscene",
                3: "threat",
                4: "insult",
                5: "identity_hate",
            },
            device="cpu",
            max_length=256,
        )
        multilingual_low = LoadedToxicityModel(
            model_name="darelphilip/hinglish-toxicity-classifier",
            tokenizer=_FakeTokenizer(),
            model=_FakeModel([_logit(0.04)] * 7),
            id2label={
                0: "profanity_vulgarity",
                1: "targeted_abuse_harassment",
                2: "discriminatory_hate_speech",
                3: "caste",
                4: "communal_religious",
                5: "regional_xenophobic",
                6: "misogyny_gender",
            },
            device="cpu",
            max_length=256,
        )
        multilingual_high = LoadedToxicityModel(
            model_name="darelphilip/hinglish-toxicity-classifier",
            tokenizer=_FakeTokenizer(),
            model=_FakeModel([
                _logit(0.62),
                _logit(0.88),
                _logit(0.05),
                _logit(0.02),
                _logit(0.02),
                _logit(0.02),
                _logit(0.04),
            ]),
            id2label=multilingual_low.id2label,
            device="cpu",
            max_length=256,
        )

        # 1. Hindi/Hinglish routes directly to the multilingual classifier
        with patch(
            "detection.inference.get_toxicity_model",
            return_value=multilingual_high,
        ) as routed_mock:
            hinglish_pred = classify_text("tu bahut bada bewakoof hai")

        self.assertEqual(routed_mock.call_count, 1)
        called_cfg = routed_mock.call_args[0][0]
        self.assertEqual(called_cfg.model_name, "darelphilip/hinglish-toxicity-classifier")
        self.assertTrue(hinglish_pred.is_toxic)
        self.assertEqual(hinglish_pred.model_name, "darelphilip/hinglish-toxicity-classifier")

        # 2. Ambiguous non-targeted English profanity is calibrated to safe when uncorroborated
        with patch(
            "detection.inference.get_toxicity_model",
            side_effect=[english_model, multilingual_low],
        ):
            idiom_pred = classify_text("This stupid bug kept me up all night!")

        self.assertFalse(idiom_pred.is_toxic)
        self.assertLess(idiom_pred.toxicity_score, 50.0)

        # 3. English toxic input without strong sublabels remains toxic when corroborated
        with patch(
            "detection.inference.get_toxicity_model",
            side_effect=[english_model, multilingual_high],
        ):
            corroborated_pred = classify_text("You are pathetic and disgusting!")

        self.assertTrue(corroborated_pred.is_toxic)
        self.assertGreater(corroborated_pred.toxicity_score, 90.0)

        # 4. English prediction degrades cleanly if optional secondary model fails to load
        with patch(
            "detection.inference.get_toxicity_model",
            side_effect=[english_model, ModelLoadError("secondary missing")],
        ):
            english_fallback_safe = classify_text("What the hell is wrong here?")

        self.assertTrue(english_fallback_safe.is_toxic)
        self.assertEqual(english_fallback_safe.model_name, "unitary/toxic-bert")

    def test_missing_multilingual_model_fails_explicitly_or_uses_configured_fallback(self):
        with self.settings(
            TOXICLENS_MULTILINGUAL_MODEL_NAME="missing/multilingual-model",
            TOXICLENS_MULTILINGUAL_FALLBACK_MODEL_NAME="",
        ):
            with patch(
                "detection.inference.get_toxicity_model",
                side_effect=ModelLoadError("offline cache miss"),
            ) as loader_mock:
                with self.assertRaises(ModelLoadError) as ctx:
                    classify_text("तुम बहुत बेवकूफ हो।")

        self.assertIn("missing/multilingual-model", str(ctx.exception))
        self.assertEqual(loader_mock.call_count, 1)

        explicit_fallback_model = LoadedToxicityModel(
            model_name="custom/multilingual-fallback",
            tokenizer=_FakeTokenizer(),
            model=_FakeModel([_logit(0.89)] + [_logit(0.05)] * 6),
            id2label={
                0: "profanity_vulgarity",
                1: "targeted_abuse_harassment",
                2: "discriminatory_hate_speech",
                3: "caste",
                4: "communal_religious",
                5: "regional_xenophobic",
                6: "misogyny_gender",
            },
            device="cpu",
            max_length=256,
        )

        with self.settings(
            TOXICLENS_MULTILINGUAL_MODEL_NAME="missing/primary-multi",
            TOXICLENS_MULTILINGUAL_FALLBACK_MODEL_NAME="custom/multilingual-fallback",
        ):
            with patch(
                "detection.inference.get_toxicity_model",
                side_effect=[ModelLoadError("primary offline"), explicit_fallback_model],
            ) as loader_mock:
                pred = classify_text("tu bahut bada bewakoof hai")

        self.assertEqual(loader_mock.call_count, 2)
        self.assertEqual(pred.model_name, "custom/multilingual-fallback")
        self.assertTrue(pred.is_toxic)

    def test_environment_and_settings_config_overrides(self):
        with patch.dict(
            os.environ,
            {
                "TOXICLENS_MULTILINGUAL_MODEL_NAME": "env/custom-multi",
                "TOXICLENS_MULTILINGUAL_FALLBACK_MODEL_NAME": "env/fallback-multi",
                "TOXICLENS_LOCAL_FILES_ONLY": "True",
            },
        ):
            cfg = get_multilingual_model_config()
            fb_cfg = get_multilingual_fallback_model_config()

        self.assertEqual(cfg.model_name, "env/custom-multi")
        self.assertTrue(cfg.local_files_only)
        self.assertIsNotNone(fb_cfg)
        self.assertEqual(fb_cfg.model_name, "env/fallback-multi")

    def test_document_upload_rejected_and_error_responses_sanitized(self):
        user_doc = {
            "_id": ObjectId(),
            "name": "UploadTester",
            "email": "uploadtester@example.com",
            "password_hash": hash_password("TestPass123!"),
            "role": "user",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        }
        fake_users = _InMemoryUsersCollection([user_doc])
        token = create_jwt(user_doc)
        client = Client()

        with patch("authentication.views.get_users", return_value=fake_users):
            pdf_upload = SimpleUploadedFile(
                "sample.pdf",
                b"%PDF-1.4\nfake",
                content_type="application/pdf",
            )
            pdf_resp = client.post(
                "/api/detection/ocr/",
                {"image": pdf_upload},
                HTTP_AUTHORIZATION=f"Bearer {token}",
            )
            self.assertEqual(pdf_resp.status_code, 400)

            docx_upload = SimpleUploadedFile(
                "sample.docx",
                b"PK\x03\x04fake",
                content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
            docx_resp = client.post(
                "/api/detection/ocr/",
                {"image": docx_upload},
                HTTP_AUTHORIZATION=f"Bearer {token}",
            )
            self.assertEqual(docx_resp.status_code, 400)
