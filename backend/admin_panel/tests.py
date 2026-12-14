from datetime import datetime, timedelta, timezone
import json
from unittest.mock import patch

import jwt
from django.conf import settings
from django.test import Client, SimpleTestCase, override_settings

from authentication.admin_provision import provision_authorized_admin
from authentication.mongo import (
    close_connection,
    get_admin_audit_logs,
    get_db,
    get_password_resets,
    get_pending_registrations,
    get_users,
)
from authentication.utils import AUTHORIZED_ADMIN_EMAIL, hash_password


@override_settings(MONGO_DATABASE="toxiclens_ai_admin_panel_test")
class AdminPanelApiAndSecurityTests(SimpleTestCase):
    def setUp(self):
        close_connection()
        self.client = Client()
        db = get_db()
        for name in db.list_collection_names():
            db[name].delete_many({})

        self.admin_password = "AdminTestPassword!123"
        self.user_password = "UserTestPassword!123"

        provision_authorized_admin(
            password=self.admin_password,
            name="Meera Admin",
            reset_password=True,
        )
        self.admin_doc = get_users().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        self.admin_id = str(self.admin_doc["_id"])

        now = datetime.now(timezone.utc)

        self.standard_oid = get_users().insert_one({
            "name": "Alice Standard",
            "email": "alice.standard@example.com",
            "password_hash": hash_password(self.user_password),
            "role": "user",
            "phone": "1112223333",
            "dateOfBirth": "2001-05-10",
            "avatar": "",
            "verified": True,
            "is_active": True,
            "created_at": now - timedelta(days=5),
        }).inserted_id
        self.standard_id = str(self.standard_oid)

        self.moderator_oid = get_users().insert_one({
            "name": "Bob Moderator",
            "email": "bob.mod@example.com",
            "password_hash": hash_password(self.user_password),
            "role": "moderator",
            "phone": "",
            "dateOfBirth": "",
            "avatar": "",
            "verified": True,
            "is_active": True,
            "created_at": now - timedelta(days=3),
        }).inserted_id
        self.moderator_id = str(self.moderator_oid)

        self.inactive_oid = get_users().insert_one({
            "name": "Charlie Inactive",
            "email": "charlie.inactive@example.com",
            "password_hash": hash_password(self.user_password),
            "role": "user",
            "phone": "",
            "dateOfBirth": "",
            "avatar": "",
            "verified": False,
            "is_active": False,
            "created_at": now - timedelta(days=10),
        }).inserted_id
        self.inactive_id = str(self.inactive_oid)

    def tearDown(self):
        db = get_db()
        db.client.drop_database(settings.MONGO_DATABASE)
        close_connection()

    def _auth_headers(self, token=None, raw_header=None):
        if raw_header is not None:
            return {"HTTP_AUTHORIZATION": raw_header}
        if token is not None:
            return {"HTTP_AUTHORIZATION": f"Bearer {token}"}
        return {}

    def _get(self, path, token=None, raw_header=None):
        return self.client.get(
            path, **self._auth_headers(token=token, raw_header=raw_header)
        )

    def _post_json(self, path, payload, token=None, raw_header=None):
        return self.client.post(
            path,
            data=json.dumps(payload),
            content_type="application/json",
            **self._auth_headers(token=token, raw_header=raw_header),
        )

    def _patch_json(self, path, payload, token=None, raw_header=None):
        return self.client.patch(
            path,
            data=json.dumps(payload),
            content_type="application/json",
            **self._auth_headers(token=token, raw_header=raw_header),
        )

    def _login(self, email, password):
        resp = self._post_json(
            "/api/auth/login/",
            {"email": email, "password": password},
        )
        self.assertEqual(resp.status_code, 200, resp.content.decode())
        return resp.json()

    # ------------------------------------------------------------------
    # ADMIN API TESTING: ALL 7 ENDPOINTS & RESPONSE SHAPES
    # ------------------------------------------------------------------

    def test_all_admin_endpoints_and_method_enforcement(self):
        admin_login = self._login(AUTHORIZED_ADMIN_EMAIL, self.admin_password)
        token = admin_login["token"]

        # 1. GET /api/admin/verify/
        verify_resp = self._get("/api/admin/verify/", token=token)
        self.assertEqual(verify_resp.status_code, 200)
        verify_body = verify_resp.json()
        self.assertEqual(verify_body["user"]["email"], AUTHORIZED_ADMIN_EMAIL)
        self.assertEqual(verify_body["user"]["role"], "admin")
        self.assertEqual(
            self._post_json("/api/admin/verify/", {}, token=token).status_code,
            405,
        )

        # 2. GET /api/admin/dashboard/
        dash_resp = self._get("/api/admin/dashboard/?recentLimit=2", token=token)
        self.assertEqual(dash_resp.status_code, 200)
        dash = dash_resp.json()
        self.assertIn("user", dash)
        self.assertIn("stats", dash)
        self.assertIn("recentRegistrations", dash)
        self.assertIn("auditLogs", dash)
        self.assertEqual(len(dash["recentRegistrations"]), 2)
        self.assertEqual(dash["stats"]["totalUsers"], 4)
        self.assertEqual(dash["stats"]["verifiedUsers"], 3)
        self.assertEqual(dash["stats"]["activeUsers"], 3)
        self.assertEqual(dash["stats"]["inactiveUsers"], 1)
        self.assertEqual(
            dash["stats"]["usersByRole"],
            {"admin": 1, "moderator": 1, "user": 2},
        )
        self.assertEqual(
            self._get("/api/admin/dashboard/?recentLimit=bad", token=token).status_code,
            400,
        )
        self.assertEqual(
            self._post_json("/api/admin/dashboard/", {}, token=token).status_code,
            405,
        )

        # 3. GET /api/admin/users/
        users_resp = self._get("/api/admin/users/?page=1&pageSize=2", token=token)
        self.assertEqual(users_resp.status_code, 200)
        users_body = users_resp.json()
        self.assertEqual(len(users_body["users"]), 2)
        self.assertEqual(
            users_body["pagination"],
            {
                "page": 1,
                "pageSize": 2,
                "totalItems": 4,
                "totalPages": 2,
                "hasNext": True,
                "hasPrev": False,
            },
        )
        self.assertEqual(
            self._post_json("/api/admin/users/", {}, token=token).status_code,
            405,
        )

        # 4. GET /api/admin/users/<user_id>/
        detail_resp = self._get(
            f"/api/admin/users/{self.standard_id}/", token=token
        )
        self.assertEqual(detail_resp.status_code, 200)
        detail = detail_resp.json()
        self.assertEqual(detail["user"]["id"], self.standard_id)
        self.assertEqual(detail["user"]["phone"], "1112223333")
        self.assertEqual(detail["user"]["dateOfBirth"], "2001-05-10")
        self.assertFalse(detail["user"]["hasAvatar"])
        self.assertIn("totalLogins", detail["activity"])
        self.assertIn("failedAdminAttempts", detail["activity"])
        self.assertIn("hasPendingPasswordReset", detail["activity"])
        self.assertIn("textAnalysesCount", detail["activity"])
        self.assertIn("ocrAnalysesCount", detail["activity"])
        self.assertIsInstance(detail["recentLogs"], list)
        self.assertEqual(
            self._post_json(
                f"/api/admin/users/{self.standard_id}/", {}, token=token
            ).status_code,
            405,
        )

        # 5. PATCH /api/admin/users/<user_id>/role/
        role_resp = self._patch_json(
            f"/api/admin/users/{self.standard_id}/role/",
            {"role": "moderator"},
            token=token,
        )
        self.assertEqual(role_resp.status_code, 200)
        self.assertEqual(role_resp.json()["user"]["role"], "moderator")
        self.assertEqual(
            self._get(
                f"/api/admin/users/{self.standard_id}/role/", token=token
            ).status_code,
            405,
        )

        # 6. PATCH /api/admin/users/<user_id>/status/
        status_resp = self._patch_json(
            f"/api/admin/users/{self.standard_id}/status/",
            {"isActive": False},
            token=token,
        )
        self.assertEqual(status_resp.status_code, 200)
        self.assertFalse(status_resp.json()["user"]["isActive"])
        self.assertEqual(
            self._get(
                f"/api/admin/users/{self.standard_id}/status/", token=token
            ).status_code,
            405,
        )

        # 7. GET /api/admin/reports/
        rep_resp = self._get("/api/admin/reports/", token=token)
        self.assertEqual(rep_resp.status_code, 200)
        rep = rep_resp.json()
        self.assertIn("filters", rep)
        self.assertIn("analysisStats", rep)
        self.assertIn("userActivitySummary", rep)
        self.assertIn("auditLogs", rep)
        self.assertEqual(rep["filters"]["range"], "30d")
        self.assertEqual(
            self._post_json("/api/admin/reports/", {}, token=token).status_code,
            405,
        )

    def test_user_listing_pagination_search_role_status_filters_and_detail_errors(self):
        token = self._login(AUTHORIZED_ADMIN_EMAIL, self.admin_password)["token"]

        # Search by name (case-insensitive)
        by_name = self._get("/api/admin/users/?search=ALICE", token=token).json()
        self.assertEqual(len(by_name["users"]), 1)
        self.assertEqual(by_name["users"][0]["email"], "alice.standard@example.com")

        # Search by email
        by_email = self._get("/api/admin/users/?search=bob.mod", token=token).json()
        self.assertEqual(len(by_email["users"]), 1)
        self.assertEqual(by_email["users"][0]["role"], "moderator")

        # Role filters
        mods = self._get("/api/admin/users/?role=moderator", token=token).json()
        self.assertEqual(len(mods["users"]), 1)
        self.assertEqual(mods["users"][0]["id"], self.moderator_id)

        # Status filters
        inactive = self._get("/api/admin/users/?status=inactive", token=token).json()
        self.assertEqual(len(inactive["users"]), 1)
        self.assertEqual(inactive["users"][0]["id"], self.inactive_id)

        active = self._get("/api/admin/users/?status=active", token=token).json()
        self.assertEqual(len(active["users"]), 3)

        # Empty search result returns totalPages=1, users=[], hasNext/hasPrev=False
        empty = self._get("/api/admin/users/?search=nonexistent_xyz", token=token).json()
        self.assertEqual(empty["users"], [])
        self.assertEqual(empty["pagination"]["totalItems"], 0)
        self.assertEqual(empty["pagination"]["totalPages"], 1)
        self.assertFalse(empty["pagination"]["hasNext"])
        self.assertFalse(empty["pagination"]["hasPrev"])

        # Out-of-bounds page clamps to totalPages
        clamped = self._get("/api/admin/users/?page=99&pageSize=2", token=token).json()
        self.assertEqual(clamped["pagination"]["page"], 2)
        self.assertEqual(len(clamped["users"]), 2)

        # Invalid query parameters
        self.assertEqual(
            self._get("/api/admin/users/?page=abc", token=token).status_code, 400
        )
        self.assertEqual(
            self._get("/api/admin/users/?pageSize=xyz", token=token).status_code, 400
        )
        self.assertEqual(
            self._get("/api/admin/users/?role=superuser", token=token).status_code,
            400,
        )
        self.assertEqual(
            self._get("/api/admin/users/?status=banned", token=token).status_code,
            400,
        )

        # Detail errors (invalid ObjectId / not found)
        self.assertEqual(
            self._get("/api/admin/users/not-an-object-id/", token=token).status_code,
            400,
        )
        self.assertEqual(
            self._get(
                "/api/admin/users/000000000000000000000000/", token=token
            ).status_code,
            404,
        )

    def test_account_status_and_login_tracking(self):
        admin_token = self._login(AUTHORIZED_ADMIN_EMAIL, self.admin_password)["token"]

        # Before Alice logs in, lastLoginAt is empty and totalLogins is 0
        before_detail = self._get(
            f"/api/admin/users/{self.standard_id}/", token=admin_token
        ).json()
        self.assertEqual(before_detail["user"]["lastLoginAt"], "")
        self.assertEqual(before_detail["activity"]["totalLogins"], 0)

        # Alice logs in twice
        first_login = self._login("alice.standard@example.com", self.user_password)
        alice_token = first_login["token"]
        self._login("alice.standard@example.com", self.user_password)

        after_detail = self._get(
            f"/api/admin/users/{self.standard_id}/", token=admin_token
        ).json()
        self.assertNotEqual(after_detail["user"]["lastLoginAt"], "")
        self.assertEqual(after_detail["activity"]["totalLogins"], 2)

        # Verify login tracking also appears in /api/admin/users/
        alice_row = self._get(
            "/api/admin/users/?search=alice.standard", token=admin_token
        ).json()["users"][0]
        self.assertNotEqual(alice_row["lastLoginAt"], "")

        # Invalid status payload rejected
        self.assertEqual(
            self._patch_json(
                f"/api/admin/users/{self.standard_id}/status/",
                {"isActive": "false"},
                token=admin_token,
            ).status_code,
            400,
        )

        # Deactivate Alice -> login & existing JWT rejected (403)
        deact = self._patch_json(
            f"/api/admin/users/{self.standard_id}/status/",
            {"isActive": False},
            token=admin_token,
        )
        self.assertEqual(deact.status_code, 200)
        self.assertFalse(deact.json()["user"]["isActive"])

        blocked_login = self._post_json(
            "/api/auth/login/",
            {"email": "alice.standard@example.com", "password": self.user_password},
        )
        self.assertEqual(blocked_login.status_code, 403)
        self.assertEqual(
            self._get("/api/auth/profile/", token=alice_token).status_code,
            403,
        )

        # Reactivate Alice -> login succeeds again
        react = self._patch_json(
            f"/api/admin/users/{self.standard_id}/status/",
            {"isActive": True},
            token=admin_token,
        )
        self.assertEqual(react.status_code, 200)
        self.assertTrue(react.json()["user"]["isActive"])
        self._login("alice.standard@example.com", self.user_password)

    def test_reports_presets_custom_date_filters_and_mongodb_aggregations(self):
        now = datetime.now(timezone.utc)
        d5 = now - timedelta(days=5)
        d20 = now - timedelta(days=20)
        d60 = now - timedelta(days=60)
        d120 = now - timedelta(days=120)

        get_db()["analyses"].insert_many([
            {
                "type": "text",
                "isBullying": True,
                "severity": "High",
                "category": "Harassment",
                "language": "English",
                "user_id": self.standard_id,
                "created_at": d5,
            },
            {
                "type": "ocr",
                "isBullying": False,
                "severity": "Low",
                "category": "Safe",
                "language": "Hinglish",
                "email": "alice.standard@example.com",
                "created_at": d20,
            },
            {
                "type": "text",
                "isBullying": True,
                "severity": "Extreme",
                "category": "Threat",
                "language": "Hindi",
                "created_at": d60,
            },
            {
                "type": "ocr",
                "isBullying": True,
                "severity": "Medium",
                "category": "Insult",
                "language": "English",
                "created_at": d120,
            },
        ])

        get_pending_registrations().insert_one({
            "email": "pending@example.com",
            "expires_at": now + timedelta(minutes=5),
        })
        get_password_resets().insert_one({
            "email": "alice.standard@example.com",
            "expires_at": now + timedelta(minutes=5),
            "verified": False,
        })

        admin_token = self._login(AUTHORIZED_ADMIN_EMAIL, self.admin_password)["token"]

        # Dashboard reflects real MongoDB analysis, pending registration, and reset counts
        dash = self._get("/api/admin/dashboard/", token=admin_token).json()
        self.assertEqual(dash["stats"]["totalTextAnalyses"], 2)
        self.assertEqual(dash["stats"]["totalOcrAnalyses"], 2)
        self.assertEqual(dash["stats"]["totalAnalyses"], 4)
        self.assertTrue(dash["stats"]["hasServerAnalysisRecords"])
        self.assertEqual(dash["stats"]["pendingRegistrations"], 1)
        self.assertEqual(dash["stats"]["activePasswordResets"], 1)

        # User detail reflects Alice's analyses & pending reset
        alice_detail = self._get(
            f"/api/admin/users/{self.standard_id}/", token=admin_token
        ).json()
        self.assertEqual(alice_detail["activity"]["textAnalysesCount"], 1)
        self.assertEqual(alice_detail["activity"]["ocrAnalysesCount"], 1)
        self.assertTrue(alice_detail["activity"]["hasPendingPasswordReset"])

        # Range presets: 7d (1), 30d (2), 90d (3), all (4)
        self.assertEqual(
            self._get("/api/admin/reports/?range=7d", token=admin_token).json()[
                "analysisStats"
            ]["totalAnalyses"],
            1,
        )
        self.assertEqual(
            self._get("/api/admin/reports/?range=30d", token=admin_token).json()[
                "analysisStats"
            ]["totalAnalyses"],
            2,
        )
        self.assertEqual(
            self._get("/api/admin/reports/?range=90d", token=admin_token).json()[
                "analysisStats"
            ]["totalAnalyses"],
            3,
        )
        all_rep = self._get("/api/admin/reports/?range=all", token=admin_token).json()
        self.assertEqual(all_rep["analysisStats"]["totalAnalyses"], 4)
        self.assertEqual(all_rep["analysisStats"]["bullyingCount"], 3)
        self.assertEqual(all_rep["analysisStats"]["safeCount"], 1)
        self.assertEqual(
            all_rep["analysisStats"]["bySeverity"],
            {"Low": 1, "Medium": 1, "High": 1, "Extreme": 1},
        )
        self.assertGreaterEqual(len(all_rep["analysisStats"]["dailyTrend"]), 4)

        # Custom startDate + endDate filter matching only d20
        d20_iso = d20.date().isoformat()
        custom_rep = self._get(
            f"/api/admin/reports/?startDate={d20_iso}&endDate={d20_iso}",
            token=admin_token,
        ).json()
        self.assertEqual(custom_rep["filters"]["range"], "custom")
        self.assertEqual(custom_rep["analysisStats"]["totalAnalyses"], 1)
        self.assertEqual(custom_rep["analysisStats"]["ocrAnalyses"], 1)

        # Start date only & end date only
        start_only = self._get(
            f"/api/admin/reports/?startDate={(now - timedelta(days=25)).date().isoformat()}",
            token=admin_token,
        )
        self.assertEqual(start_only.status_code, 200)
        self.assertEqual(start_only.json()["analysisStats"]["totalAnalyses"], 2)

        end_only = self._get(
            f"/api/admin/reports/?endDate={(now - timedelta(days=50)).date().isoformat()}",
            token=admin_token,
        )
        self.assertEqual(end_only.status_code, 200)
        self.assertEqual(end_only.json()["analysisStats"]["totalAnalyses"], 2)

        # Invalid range & date validation
        self.assertEqual(
            self._get("/api/admin/reports/?range=1y", token=admin_token).status_code,
            400,
        )
        self.assertEqual(
            self._get(
                "/api/admin/reports/?endDate=invalid-date", token=admin_token
            ).status_code,
            400,
        )

    # ------------------------------------------------------------------
    # ADMIN SECURITY TESTING: ROLES, TOKENS, AND BYPASS PREVENTION
    # ------------------------------------------------------------------

    def test_standard_and_moderator_denied_all_admin_endpoints(self):
        standard_login = self._login("alice.standard@example.com", self.user_password)
        self.assertEqual(standard_login["user"]["role"], "user")

        mod_login = self._login("bob.mod@example.com", self.user_password)
        self.assertEqual(mod_login["user"]["role"], "moderator")

        for label, token in (
            ("standard", standard_login["token"]),
            ("moderator", mod_login["token"]),
        ):
            for path in (
                "/api/admin/verify/",
                "/api/admin/dashboard/",
                "/api/admin/users/",
                f"/api/admin/users/{self.standard_id}/",
                "/api/admin/reports/",
            ):
                resp = self._get(path, token=token)
                self.assertEqual(resp.status_code, 403, f"{label} GET {path}")

            role_attempt = self._patch_json(
                f"/api/admin/users/{self.standard_id}/role/",
                {"role": "moderator"},
                token=token,
            )
            self.assertEqual(role_attempt.status_code, 403, f"{label} PATCH role")

            status_attempt = self._patch_json(
                f"/api/admin/users/{self.standard_id}/status/",
                {"isActive": False},
                token=token,
            )
            self.assertEqual(status_attempt.status_code, 403, f"{label} PATCH status")

        # Verify target user remained unmodified in MongoDB
        alice_doc = get_users().find_one({"_id": self.standard_oid})
        self.assertEqual(alice_doc["role"], "user")
        self.assertTrue(alice_doc["is_active"])

        # Verify unauthorized access attempts were audit-logged
        denied_count = get_admin_audit_logs().count_documents({
            "action": "Unauthorized Admin Access Attempt",
            "status": "Failed",
        })
        self.assertGreaterEqual(denied_count, 14)

    def test_missing_malformed_invalid_and_expired_tokens_rejected(self):
        expired_admin_token = jwt.encode(
            {
                "user_id": self.admin_id,
                "email": AUTHORIZED_ADMIN_EMAIL,
                "role": "admin",
                "iat": datetime.now(timezone.utc) - timedelta(hours=2),
                "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
            },
            settings.JWT_SECRET,
            algorithm=settings.JWT_ALGORITHM,
        )
        wrong_secret_token = jwt.encode(
            {
                "user_id": self.admin_id,
                "email": AUTHORIZED_ADMIN_EMAIL,
                "role": "admin",
                "iat": datetime.now(timezone.utc),
                "exp": datetime.now(timezone.utc) + timedelta(minutes=10),
            },
            "wrong-secret-key",
            algorithm=settings.JWT_ALGORITHM,
        )

        auth_cases = [
            ("missing", {}),
            ("non_bearer", {"raw_header": "Token abc123"}),
            ("empty_bearer", {"raw_header": "Bearer "}),
            ("corrupted", {"token": "not.a.valid.jwt"}),
            ("wrong_secret", {"token": wrong_secret_token}),
            ("expired", {"token": expired_admin_token}),
        ]

        for case_name, kwargs in auth_cases:
            for path in (
                "/api/admin/verify/",
                "/api/admin/dashboard/",
                "/api/admin/users/",
                f"/api/admin/users/{self.standard_id}/",
                "/api/admin/reports/",
            ):
                resp = self._get(path, **kwargs)
                self.assertEqual(resp.status_code, 401, f"{case_name} GET {path}")

            self.assertEqual(
                self._patch_json(
                    f"/api/admin/users/{self.standard_id}/role/",
                    {"role": "moderator"},
                    **kwargs,
                ).status_code,
                401,
                f"{case_name} PATCH role",
            )
            self.assertEqual(
                self._patch_json(
                    f"/api/admin/users/{self.standard_id}/status/",
                    {"isActive": False},
                    **kwargs,
                ).status_code,
                401,
                f"{case_name} PATCH status",
            )

    def test_direct_api_authorization_bypass_attempts_blocked(self):
        # 1. Forged JWT with admin's user_id + email but role != admin
        low_role_token = jwt.encode(
            {
                "user_id": self.admin_id,
                "email": AUTHORIZED_ADMIN_EMAIL,
                "role": "user",
                "iat": datetime.now(timezone.utc),
                "exp": datetime.now(timezone.utc) + timedelta(minutes=10),
            },
            settings.JWT_SECRET,
            algorithm=settings.JWT_ALGORITHM,
        )
        self.assertEqual(
            self._get("/api/admin/verify/", token=low_role_token).status_code,
            403,
        )

        # 2. Forged JWT with moderator's user_id claiming authorized admin email/role
        forged_mod_token = jwt.encode(
            {
                "user_id": self.moderator_id,
                "email": AUTHORIZED_ADMIN_EMAIL,
                "role": "admin",
                "iat": datetime.now(timezone.utc),
                "exp": datetime.now(timezone.utc) + timedelta(minutes=10),
            },
            settings.JWT_SECRET,
            algorithm=settings.JWT_ALGORITHM,
        )
        self.assertEqual(
            self._get("/api/admin/dashboard/", token=forged_mod_token).status_code,
            403,
        )

        # 3. Registration cannot inject moderator role, verified=True, or isActive=False
        for payload in (
            {
                "name": "Sneaky Mod",
                "email": "sneakymod@example.com",
                "password": "Password123",
                "agreeTerms": True,
                "role": "moderator",
            },
            {
                "name": "Sneaky Verified",
                "email": "sneakyver@example.com",
                "password": "Password123",
                "agreeTerms": True,
                "verified": True,
            },
            {
                "name": "Sneaky Status",
                "email": "sneakystatus@example.com",
                "password": "Password123",
                "agreeTerms": True,
                "isActive": False,
            },
        ):
            self.assertEqual(
                self._post_json("/api/auth/register/", payload).status_code,
                403,
            )

        # 4. Profile PATCH cannot alter verified or isActive
        alice_token = self._login("alice.standard@example.com", self.user_password)["token"]
        self.assertEqual(
            self._patch_json(
                "/api/auth/profile/",
                {"verified": False},
                token=alice_token,
            ).status_code,
            403,
        )
        self.assertEqual(
            self._patch_json(
                "/api/auth/profile/",
                {"isActive": False},
                token=alice_token,
            ).status_code,
            403,
        )

    @patch("authentication.views.send_otp_email", return_value=True)
    @patch("authentication.views.generate_otp", return_value="112233")
    def test_auth_and_profile_regression_flows(self, _mock_otp, _mock_email):
        # Register -> Verify OTP -> Login -> Profile GET/PATCH -> Forgot Password -> Verify Reset OTP -> Reset Password -> Login -> Delete Account
        reg = self._post_json(
            "/api/auth/register/",
            {
                "name": "Regression User",
                "email": "regression@example.com",
                "password": "RegressionPass123",
                "agreeTerms": True,
            },
        )
        self.assertEqual(reg.status_code, 200)

        ver = self._post_json(
            "/api/auth/verify-register-otp/",
            {"email": "regression@example.com", "otp": "112233"},
        )
        self.assertEqual(ver.status_code, 201)

        login_data = self._login("regression@example.com", "RegressionPass123")
        token = login_data["token"]

        prof_get = self._get("/api/auth/profile/", token=token)
        self.assertEqual(prof_get.status_code, 200)
        self.assertEqual(prof_get.json()["user"]["email"], "regression@example.com")

        prof_patch = self._patch_json(
            "/api/auth/profile/",
            {
                "name": "Regression Updated",
                "phone": "9876543210",
                "dateOfBirth": "1999-12-31",
                "avatar": "",
            },
            token=token,
        )
        self.assertEqual(prof_patch.status_code, 200)
        self.assertEqual(prof_patch.json()["user"]["name"], "Regression Updated")

        self.assertEqual(
            self._post_json(
                "/api/auth/forgot-password/",
                {"email": "regression@example.com"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self._post_json(
                "/api/auth/verify-reset-otp/",
                {"email": "regression@example.com", "otp": "112233"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self._post_json(
                "/api/auth/reset-password/",
                {
                    "email": "regression@example.com",
                    "password": "NewRegressionPass123",
                    "confirmPassword": "NewRegressionPass123",
                },
            ).status_code,
            200,
        )

        new_token = self._login("regression@example.com", "NewRegressionPass123")[
            "token"
        ]
        del_resp = self.client.delete(
            "/api/auth/delete-account/",
            HTTP_AUTHORIZATION=f"Bearer {new_token}",
        )
        self.assertEqual(del_resp.status_code, 200)

    def test_admin_login_endpoint_success_and_security(self):
        # Method and payload validation
        self.assertEqual(self._get("/api/admin/login/").status_code, 405)
        self.assertEqual(
            self.client.post(
                "/api/admin/login/",
                data="not-json",
                content_type="application/json",
            ).status_code,
            400,
        )
        self.assertEqual(
            self._post_json(
                "/api/admin/login/",
                {"email": "invalid-email", "password": self.admin_password},
            ).status_code,
            400,
        )

        # Reject non-admin accounts (standard, moderator, inactive, unknown, tampered DB role) with 403
        get_users().insert_one({
            "name": "Rogue Admin",
            "email": "rogue.admin@example.com",
            "password_hash": hash_password(self.user_password),
            "role": "admin",
            "phone": "",
            "dateOfBirth": "",
            "avatar": "",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        })
        for candidate_email in (
            "alice.standard@example.com",
            "bob.mod@example.com",
            "charlie.inactive@example.com",
            "rogue.admin@example.com",
            "nobody@example.com",
        ):
            resp = self._post_json(
                "/api/admin/login/",
                {"email": candidate_email, "password": self.user_password},
            )
            self.assertEqual(resp.status_code, 403, candidate_email)

        # Wrong password for authorized admin returns 401
        wrong_pw_resp = self._post_json(
            "/api/admin/login/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "password": "WrongPassword!1"},
        )
        self.assertEqual(wrong_pw_resp.status_code, 401)

        # Authorized admin login succeeds (case and whitespace insensitive) and matches normal login shape
        before_login = get_users().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        self.assertIsNone(before_login.get("last_login_at"))

        login_resp = self._post_json(
            "/api/admin/login/",
            {
                "email": "  MEERA.LDRP.7@GMAIL.COM  ",
                "password": self.admin_password,
            },
        )
        self.assertEqual(login_resp.status_code, 200)
        body = login_resp.json()
        self.assertEqual(set(body.keys()), {"message", "token", "user"})
        self.assertEqual(body["message"], "Login successful")
        self.assertEqual(body["user"]["email"], AUTHORIZED_ADMIN_EMAIL)
        self.assertEqual(body["user"]["role"], "admin")

        decoded = jwt.decode(
            body["token"],
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )
        self.assertEqual(decoded["email"], AUTHORIZED_ADMIN_EMAIL)
        self.assertEqual(decoded["role"], "admin")

        after_login = get_users().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        self.assertIsNotNone(after_login.get("last_login_at"))

        success_logs = get_admin_audit_logs().count_documents({
            "user": AUTHORIZED_ADMIN_EMAIL,
            "action": "Admin Session Login",
            "status": "Success",
        })
        self.assertEqual(success_logs, 1)

        self.assertEqual(
            self._get("/api/admin/verify/", token=body["token"]).status_code,
            200,
        )
        self.assertEqual(
            self._get("/api/admin/dashboard/", token=body["token"]).status_code,
            200,
        )
        self.assertEqual(
            self._get("/api/admin/users/", token=body["token"]).status_code,
            200,
        )
        self.assertEqual(
            self._get(
                f"/api/admin/users/{self.standard_id}/", token=body["token"]
            ).status_code,
            200,
        )
        self.assertEqual(
            self._get("/api/admin/reports/", token=body["token"]).status_code,
            200,
        )

        # Deactivated, unverified, or non-admin DB role on admin email rejected with 403
        for tampered_fields in (
            {"is_active": False},
            {"is_active": True, "verified": False},
            {"is_active": True, "verified": True, "role": "user"},
        ):
            get_users().update_one(
                {"email": AUTHORIZED_ADMIN_EMAIL},
                {"$set": tampered_fields},
            )
            tampered_resp = self._post_json(
                "/api/admin/login/",
                {"email": AUTHORIZED_ADMIN_EMAIL, "password": self.admin_password},
            )
            self.assertEqual(tampered_resp.status_code, 403, tampered_fields)

        # Missing/empty password_hash returns a clear 401 configuration message
        get_users().update_one(
            {"email": AUTHORIZED_ADMIN_EMAIL},
            {"$set": {"is_active": True, "verified": True, "role": "admin", "password_hash": ""}},
        )
        unconfigured_resp = self._post_json(
            "/api/admin/login/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "password": self.admin_password},
        )
        self.assertEqual(unconfigured_resp.status_code, 401)
        self.assertIn("not configured", unconfigured_resp.json()["message"].lower())

    @patch("admin_panel.views.send_otp_email", return_value=True)
    @patch("admin_panel.views.generate_otp", return_value="654321")
    def test_admin_password_reset_flow_and_security(self, _mock_otp, mock_email):
        # 1. Normal/unauthorized emails are rejected with 403 and never receive OTPs
        for other_email in (
            "alice.standard@example.com",
            "bob.mod@example.com",
            "nobody@example.com",
        ):
            self.assertEqual(
                self._post_json(
                    "/api/admin/forgot-password/", {"email": other_email}
                ).status_code,
                403,
            )
            self.assertEqual(
                self._post_json(
                    "/api/admin/verify-reset-otp/",
                    {"email": other_email, "otp": "654321"},
                ).status_code,
                403,
            )
            self.assertEqual(
                self._post_json(
                    "/api/admin/reset-password/",
                    {
                        "email": other_email,
                        "password": "NewPassword!123",
                        "confirmPassword": "NewPassword!123",
                    },
                ).status_code,
                403,
            )
        mock_email.assert_not_called()

        # 2. Cannot bypass OTP verification
        self.assertEqual(
            self._post_json(
                "/api/admin/reset-password/",
                {
                    "email": AUTHORIZED_ADMIN_EMAIL,
                    "password": "BypassPassword!1",
                    "confirmPassword": "BypassPassword!1",
                },
            ).status_code,
            403,
        )

        # 3. Normal /api/auth/forgot-password/ token cannot be used on admin reset endpoints
        with patch("authentication.views.send_otp_email", return_value=True), patch(
            "authentication.views.generate_otp", return_value="111222"
        ):
            self.assertEqual(
                self._post_json(
                    "/api/auth/forgot-password/",
                    {"email": AUTHORIZED_ADMIN_EMAIL},
                ).status_code,
                200,
            )
            self.assertEqual(
                self._post_json(
                    "/api/admin/verify-reset-otp/",
                    {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "111222"},
                ).status_code,
                404,
            )

        # 4. Request OTP via /api/admin/forgot-password/ -> hashed OTP stored, email sent once
        fp_resp = self._post_json(
            "/api/admin/forgot-password/",
            {"email": "  MEERA.LDRP.7@GMAIL.COM  "},
        )
        self.assertEqual(fp_resp.status_code, 200)
        mock_email.assert_called_once_with(
            AUTHORIZED_ADMIN_EMAIL, "654321", "password_reset"
        )
        reset_doc = get_password_resets().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        self.assertIsNotNone(reset_doc)
        self.assertEqual(reset_doc.get("scope"), "admin")
        self.assertNotEqual(reset_doc.get("otp_hash"), "654321")
        self.assertFalse(reset_doc.get("verified"))

        # 5. Incorrect OTP rejected & password reset remains blocked (lockout after OTP_MAX_ATTEMPTS)
        for _ in range(settings.OTP_MAX_ATTEMPTS):
            self.assertEqual(
                self._post_json(
                    "/api/admin/verify-reset-otp/",
                    {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "000000"},
                ).status_code,
                400,
            )
            self.assertEqual(
                self._post_json(
                    "/api/admin/reset-password/",
                    {
                        "email": AUTHORIZED_ADMIN_EMAIL,
                        "password": "BlockedPassword!1",
                        "confirmPassword": "BlockedPassword!1",
                    },
                ).status_code,
                403,
            )
        self.assertEqual(
            self._post_json(
                "/api/admin/verify-reset-otp/",
                {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "654321"},
            ).status_code,
            429,
        )

        # 6. Expired OTP is rejected at both verify-reset-otp and reset-password
        self.assertEqual(
            self._post_json(
                "/api/admin/forgot-password/",
                {"email": AUTHORIZED_ADMIN_EMAIL},
            ).status_code,
            200,
        )
        get_password_resets().update_one(
            {"email": AUTHORIZED_ADMIN_EMAIL},
            {"$set": {"expires_at": datetime.now(timezone.utc) - timedelta(minutes=1)}},
        )
        self.assertEqual(
            self._post_json(
                "/api/admin/verify-reset-otp/",
                {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "654321"},
            ).status_code,
            400,
        )

        self.assertEqual(
            self._post_json(
                "/api/admin/forgot-password/",
                {"email": AUTHORIZED_ADMIN_EMAIL},
            ).status_code,
            200,
        )
        self.assertEqual(
            self._post_json(
                "/api/admin/verify-reset-otp/",
                {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "654321"},
            ).status_code,
            200,
        )
        get_password_resets().update_one(
            {"email": AUTHORIZED_ADMIN_EMAIL},
            {"$set": {"expires_at": datetime.now(timezone.utc) - timedelta(minutes=1)}},
        )
        self.assertEqual(
            self._post_json(
                "/api/admin/reset-password/",
                {
                    "email": AUTHORIZED_ADMIN_EMAIL,
                    "password": "ExpiredResetPass!1",
                    "confirmPassword": "ExpiredResetPass!1",
                },
            ).status_code,
            400,
        )

        # 7. Full happy path: send OTP -> verify OTP -> reset password -> login with new password
        self.assertEqual(
            self._post_json(
                "/api/admin/forgot-password/",
                {"email": AUTHORIZED_ADMIN_EMAIL},
            ).status_code,
            200,
        )
        self.assertEqual(
            self._post_json(
                "/api/admin/verify-reset-otp/",
                {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "654321"},
            ).status_code,
            200,
        )

        # Validation errors on reset-password
        self.assertEqual(
            self._post_json(
                "/api/admin/reset-password/",
                {
                    "email": AUTHORIZED_ADMIN_EMAIL,
                    "password": "short",
                    "confirmPassword": "short",
                },
            ).status_code,
            400,
        )
        self.assertEqual(
            self._post_json(
                "/api/admin/reset-password/",
                {
                    "email": AUTHORIZED_ADMIN_EMAIL,
                    "password": "NewAdminPass!999",
                    "confirmPassword": "DifferentPass!999",
                },
            ).status_code,
            400,
        )

        new_pw = "NewAdminPass!999"
        reset_resp = self._post_json(
            "/api/admin/reset-password/",
            {
                "email": AUTHORIZED_ADMIN_EMAIL,
                "password": new_pw,
                "confirmPassword": new_pw,
            },
        )
        self.assertEqual(reset_resp.status_code, 200)
        self.assertIsNone(
            get_password_resets().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        )

        # Stored password_hash is hashed (not plain text) and role remains admin
        admin_doc = get_users().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        self.assertNotEqual(admin_doc["password_hash"], new_pw)
        self.assertEqual(admin_doc["role"], "admin")

        # Old password rejected, new password succeeds and grants valid admin JWT
        self.assertEqual(
            self._post_json(
                "/api/admin/login/",
                {"email": AUTHORIZED_ADMIN_EMAIL, "password": self.admin_password},
            ).status_code,
            401,
        )
        new_login = self._post_json(
            "/api/admin/login/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "password": new_pw},
        )
        self.assertEqual(new_login.status_code, 200)
        self.assertEqual(
            self._get("/api/admin/verify/", token=new_login.json()["token"]).status_code,
            200,
        )
        self.assertEqual(
            self._get("/api/admin/dashboard/", token=new_login.json()["token"]).status_code,
            200,
        )
