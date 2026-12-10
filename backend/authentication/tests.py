from datetime import datetime, timedelta, timezone
import json
from unittest.mock import patch

import jwt
from django.conf import settings
from django.test import Client, SimpleTestCase, override_settings

from authentication.admin_provision import (
    provision_authorized_admin,
    revoke_unauthorized_admins,
)
from authentication.mongo import (
    close_connection,
    get_db,
    get_password_resets,
    get_pending_registrations,
    get_users,
)
from authentication.utils import AUTHORIZED_ADMIN_EMAIL, hash_password


@override_settings(MONGO_DATABASE="toxiclens_ai_test_suite")
class AdminSecurityAndAuthTests(SimpleTestCase):
    def setUp(self):
        close_connection()
        self.client = Client()
        db = get_db()
        for name in db.list_collection_names():
            db[name].delete_many({})

        self.admin_password = "TestAdminPass!123"
        self.user_password = "TestUserPass!123"

        provision_authorized_admin(
            password=self.admin_password,
            name="Meera Admin",
            reset_password=True,
        )

        self.standard_user_id = get_users().insert_one({
            "name": "Standard User",
            "email": "standard@example.com",
            "password_hash": hash_password(self.user_password),
            "role": "user",
            "phone": "",
            "dateOfBirth": "",
            "avatar": "",
            "verified": True,
            "created_at": datetime.now(timezone.utc),
        }).inserted_id

        self.rogue_admin_id = get_users().insert_one({
            "name": "Rogue Admin",
            "email": "rogue@example.com",
            "password_hash": hash_password(self.user_password),
            "role": "admin",
            "phone": "",
            "dateOfBirth": "",
            "avatar": "",
            "verified": True,
            "created_at": datetime.now(timezone.utc),
        }).inserted_id

    def tearDown(self):
        db = get_db()
        db.client.drop_database(settings.MONGO_DATABASE)
        close_connection()

    def _post_json(self, path, payload, token=None):
        headers = {}
        if token:
            headers["HTTP_AUTHORIZATION"] = f"Bearer {token}"
        return self.client.post(
            path,
            data=json.dumps(payload),
            content_type="application/json",
            **headers,
        )

    def _patch_json(self, path, payload, token=None):
        headers = {}
        if token:
            headers["HTTP_AUTHORIZATION"] = f"Bearer {token}"
        return self.client.patch(
            path,
            data=json.dumps(payload),
            content_type="application/json",
            **headers,
        )

    def _get(self, path, token=None):
        headers = {}
        if token:
            headers["HTTP_AUTHORIZATION"] = f"Bearer {token}"
        return self.client.get(path, **headers)

    def _delete(self, path, token=None):
        headers = {}
        if token:
            headers["HTTP_AUTHORIZATION"] = f"Bearer {token}"
        return self.client.delete(path, **headers)

    def test_authorized_admin_login_case_and_whitespace_insensitive(self):
        resp = self._post_json(
            "/api/auth/login/",
            {
                "email": "  MEERA.LDRP.7@GMAIL.COM  ",
                "password": self.admin_password,
            },
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["user"]["email"], AUTHORIZED_ADMIN_EMAIL)
        self.assertEqual(body["user"]["role"], "admin")

        token = body["token"]
        verify_resp = self._get("/api/admin/verify/", token=token)
        self.assertEqual(verify_resp.status_code, 200)
        self.assertEqual(verify_resp.json()["user"]["email"], AUTHORIZED_ADMIN_EMAIL)

        dash_resp = self._get("/api/admin/dashboard/", token=token)
        self.assertEqual(dash_resp.status_code, 200)
        dash_body = dash_resp.json()
        self.assertEqual(dash_body["stats"]["totalUsers"], 3)
        self.assertEqual(dash_body["stats"]["usersByRole"]["admin"], 1)
        self.assertEqual(dash_body["stats"]["usersByRole"]["user"], 2)
        self.assertEqual(dash_body["stats"]["totalTextAnalyses"], 0)
        self.assertEqual(dash_body["stats"]["totalOcrAnalyses"], 0)
        self.assertEqual(len(dash_body["recentRegistrations"]), 3)

        users_resp = self._get("/api/admin/users/", token=token)
        self.assertEqual(users_resp.status_code, 200)
        self.assertEqual(len(users_resp.json()["users"]), 3)

    def test_unauthenticated_admin_endpoints_rejected(self):
        for path in (
            "/api/admin/verify/",
            "/api/admin/dashboard/",
            "/api/admin/users/",
            f"/api/admin/users/{self.standard_user_id}/",
            "/api/admin/reports/",
        ):
            self.assertEqual(self._get(path).status_code, 401)

        self.assertEqual(
            self._patch_json(
                f"/api/admin/users/{self.standard_user_id}/status/",
                {"isActive": False},
            ).status_code,
            401,
        )

    def test_standard_user_denied_admin_access(self):
        login_resp = self._post_json(
            "/api/auth/login/",
            {"email": "standard@example.com", "password": self.user_password},
        )
        self.assertEqual(login_resp.status_code, 200)
        token = login_resp.json()["token"]
        self.assertEqual(login_resp.json()["user"]["role"], "user")

        self.assertEqual(self._get("/api/admin/verify/", token=token).status_code, 403)
        self.assertEqual(self._get("/api/admin/dashboard/", token=token).status_code, 403)
        self.assertEqual(self._get("/api/admin/users/", token=token).status_code, 403)
        self.assertEqual(
            self._get(f"/api/admin/users/{self.standard_user_id}/", token=token).status_code,
            403,
        )
        self.assertEqual(self._get("/api/admin/reports/", token=token).status_code, 403)
        self.assertEqual(
            self._patch_json(
                f"/api/admin/users/{self.standard_user_id}/status/",
                {"isActive": False},
                token=token,
            ).status_code,
            403,
        )

    def test_tampered_db_role_and_forged_jwt_denied_admin_access(self):
        # Rogue user has role='admin' in MongoDB, but email != meera.ldrp.7@gmail.com
        login_resp = self._post_json(
            "/api/auth/login/",
            {"email": "rogue@example.com", "password": self.user_password},
        )
        self.assertEqual(login_resp.status_code, 200)
        body = login_resp.json()
        self.assertEqual(body["user"]["role"], "user")
        token = body["token"]

        decoded = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )
        self.assertEqual(decoded["role"], "user")

        self.assertEqual(self._get("/api/admin/verify/", token=token).status_code, 403)
        self.assertEqual(self._get("/api/admin/dashboard/", token=token).status_code, 403)

        # Even a JWT signed with role='admin' for rogue_admin_id must be denied
        forged_token = jwt.encode(
            {
                "user_id": str(self.rogue_admin_id),
                "email": AUTHORIZED_ADMIN_EMAIL,
                "role": "admin",
                "iat": datetime.now(timezone.utc),
                "exp": datetime.now(timezone.utc) + timedelta(minutes=10),
            },
            settings.JWT_SECRET,
            algorithm=settings.JWT_ALGORITHM,
        )
        self.assertEqual(
            self._get("/api/admin/verify/", token=forged_token).status_code,
            403,
        )

    def test_registration_and_profile_cannot_grant_admin(self):
        reg_admin = self._post_json(
            "/api/auth/register/",
            {
                "name": "Fake Admin",
                "email": "  Meera.LDRP.7@gmail.com ",
                "password": "Password123",
                "agreeTerms": True,
            },
        )
        self.assertEqual(reg_admin.status_code, 403)

        reg_role = self._post_json(
            "/api/auth/register/",
            {
                "name": "Normal Person",
                "email": "newperson@example.com",
                "password": "Password123",
                "agreeTerms": True,
                "role": "admin",
            },
        )
        self.assertEqual(reg_role.status_code, 403)

        verify_admin_otp = self._post_json(
            "/api/auth/verify-register-otp/",
            {"email": "  MEERA.LDRP.7@GMAIL.COM ", "otp": "123456"},
        )
        self.assertEqual(verify_admin_otp.status_code, 403)

        user_login = self._post_json(
            "/api/auth/login/",
            {"email": "standard@example.com", "password": self.user_password},
        )
        user_token = user_login.json()["token"]

        patch_role = self._patch_json(
            "/api/auth/profile/",
            {
                "name": "Standard User",
                "phone": "1234567890",
                "dateOfBirth": "2000-01-01",
                "avatar": "",
                "role": "admin",
            },
            token=user_token,
        )
        self.assertEqual(patch_role.status_code, 403)

    def test_admin_profile_works_and_admin_cannot_be_deleted(self):
        admin_login = self._post_json(
            "/api/auth/login/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "password": self.admin_password},
        )
        admin_token = admin_login.json()["token"]

        patch_resp = self._patch_json(
            "/api/auth/profile/",
            {
                "name": "Meera Sachchade",
                "phone": "9999999999",
                "dateOfBirth": "2002-01-01",
                "avatar": "",
            },
            token=admin_token,
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.json()["user"]["role"], "admin")

        del_admin = self._delete("/api/auth/delete-account/", token=admin_token)
        self.assertEqual(del_admin.status_code, 403)

        user_login = self._post_json(
            "/api/auth/login/",
            {"email": "standard@example.com", "password": self.user_password},
        )
        user_token = user_login.json()["token"]
        del_user = self._delete("/api/auth/delete-account/", token=user_token)
        self.assertEqual(del_user.status_code, 200)

    def test_admin_role_endpoint_protections(self):
        admin_token = self._post_json(
            "/api/auth/login/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "password": self.admin_password},
        ).json()["token"]

        promote_admin = self._patch_json(
            f"/api/admin/users/{self.standard_user_id}/role/",
            {"role": "admin"},
            token=admin_token,
        )
        self.assertEqual(promote_admin.status_code, 403)

        admin_doc = get_users().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        demote_self = self._patch_json(
            f"/api/admin/users/{admin_doc['_id']}/role/",
            {"role": "user"},
            token=admin_token,
        )
        self.assertEqual(demote_self.status_code, 403)

        set_mod = self._patch_json(
            f"/api/admin/users/{self.standard_user_id}/role/",
            {"role": "moderator"},
            token=admin_token,
        )
        self.assertEqual(set_mod.status_code, 200)
        self.assertEqual(set_mod.json()["user"]["role"], "moderator")

    def test_revoke_unauthorized_admins_preserves_user_accounts(self):
        revoked = revoke_unauthorized_admins()
        self.assertEqual(revoked, ["rogue@example.com"])

        rogue_after = get_users().find_one({"_id": self.rogue_admin_id})
        self.assertIsNotNone(rogue_after)
        self.assertEqual(rogue_after["role"], "user")

        admin_after = get_users().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        self.assertEqual(admin_after["role"], "admin")

    @patch("authentication.views.send_otp_email", return_value=True)
    @patch("authentication.views.generate_otp", return_value="654321")
    def test_standard_registration_and_password_reset_otp_intact(
        self, _mock_otp, _mock_email
    ):
        reg_resp = self._post_json(
            "/api/auth/register/",
            {
                "name": "Fresh User",
                "email": "fresh@example.com",
                "password": "FreshPassword123",
                "agreeTerms": True,
            },
        )
        self.assertEqual(reg_resp.status_code, 200)

        verify_resp = self._post_json(
            "/api/auth/verify-register-otp/",
            {"email": "fresh@example.com", "otp": "654321"},
        )
        self.assertEqual(verify_resp.status_code, 201)

        # Admin password reset via existing OTP system works too
        fp_resp = self._post_json(
            "/api/auth/forgot-password/",
            {"email": "  Meera.Ldrp.7@gmail.com  "},
        )
        self.assertEqual(fp_resp.status_code, 200)
        self.assertIsNotNone(
            get_password_resets().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        )

        vr_resp = self._post_json(
            "/api/auth/verify-reset-otp/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "654321"},
        )
        self.assertEqual(vr_resp.status_code, 200)

        new_pw = "UpdatedAdminPass!456"
        rp_resp = self._post_json(
            "/api/auth/reset-password/",
            {
                "email": AUTHORIZED_ADMIN_EMAIL,
                "password": new_pw,
                "confirmPassword": new_pw,
            },
        )
        self.assertEqual(rp_resp.status_code, 200)

        new_login = self._post_json(
            "/api/auth/login/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "password": new_pw},
        )
        self.assertEqual(new_login.status_code, 200)
        self.assertEqual(new_login.json()["user"]["role"], "admin")
        self.assertEqual(
            self._get("/api/admin/verify/", token=new_login.json()["token"]).status_code,
            200,
        )

    @patch("authentication.views.send_otp_email", return_value=True)
    @patch("authentication.views.generate_otp", return_value="246810")
    def test_password_recovery_does_not_disclose_admin_status(
        self, _mock_otp, _mock_email
    ):
        admin_fp = self._post_json(
            "/api/auth/forgot-password/",
            {"email": "  MEERA.LDRP.7@GMAIL.COM  "},
        )
        user_fp = self._post_json(
            "/api/auth/forgot-password/",
            {"email": "  standard@example.com  "},
        )
        self.assertEqual(admin_fp.status_code, user_fp.status_code)
        self.assertEqual(admin_fp.json()["message"], user_fp.json()["message"])
        self.assertNotIn("admin", admin_fp.content.decode().lower())

        admin_vr = self._post_json(
            "/api/auth/verify-reset-otp/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "246810"},
        )
        user_vr = self._post_json(
            "/api/auth/verify-reset-otp/",
            {"email": "standard@example.com", "otp": "246810"},
        )
        self.assertEqual(admin_vr.status_code, user_vr.status_code)
        self.assertEqual(admin_vr.json(), user_vr.json())

        admin_rp = self._post_json(
            "/api/auth/reset-password/",
            {
                "email": AUTHORIZED_ADMIN_EMAIL,
                "password": "AdminRecovered!1",
                "confirmPassword": "AdminRecovered!1",
            },
        )
        user_rp = self._post_json(
            "/api/auth/reset-password/",
            {
                "email": "standard@example.com",
                "password": "UserRecovered!1",
                "confirmPassword": "UserRecovered!1",
            },
        )
        self.assertEqual(admin_rp.status_code, user_rp.status_code)
        self.assertEqual(admin_rp.json(), user_rp.json())

        # Password recovery must not alter roles.
        self.assertEqual(
            get_users().find_one({"email": AUTHORIZED_ADMIN_EMAIL})["role"],
            "admin",
        )
        self.assertEqual(
            get_users().find_one({"email": "standard@example.com"})["role"],
            "user",
        )

    @patch("authentication.views.send_otp_email", return_value=True)
    @patch("authentication.views.generate_otp", return_value="777888")
    def test_admin_password_recovery_enforces_otp_security_checks(
        self, _mock_otp, _mock_email
    ):
        # Cannot reset password without initiating/verifying OTP.
        bypass = self._post_json(
            "/api/auth/reset-password/",
            {
                "email": AUTHORIZED_ADMIN_EMAIL,
                "password": "BypassPassword!1",
                "confirmPassword": "BypassPassword!1",
            },
        )
        self.assertEqual(bypass.status_code, 403)

        self.assertEqual(
            self._post_json(
                "/api/auth/forgot-password/",
                {"email": AUTHORIZED_ADMIN_EMAIL},
            ).status_code,
            200,
        )

        # Cannot reset password before verify-reset-otp succeeds.
        unverified_reset = self._post_json(
            "/api/auth/reset-password/",
            {
                "email": AUTHORIZED_ADMIN_EMAIL,
                "password": "BypassPassword!1",
                "confirmPassword": "BypassPassword!1",
            },
        )
        self.assertEqual(unverified_reset.status_code, 403)

        # Wrong OTP attempts trigger lockout at OTP_MAX_ATTEMPTS.
        for _ in range(settings.OTP_MAX_ATTEMPTS):
            wrong = self._post_json(
                "/api/auth/verify-reset-otp/",
                {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "000000"},
            )
            self.assertEqual(wrong.status_code, 400)

        locked = self._post_json(
            "/api/auth/verify-reset-otp/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "777888"},
        )
        self.assertEqual(locked.status_code, 429)

        # Expired OTP is rejected.
        self.assertEqual(
            self._post_json(
                "/api/auth/forgot-password/",
                {"email": AUTHORIZED_ADMIN_EMAIL},
            ).status_code,
            200,
        )
        get_password_resets().update_one(
            {"email": AUTHORIZED_ADMIN_EMAIL},
            {"$set": {"expires_at": datetime.now(timezone.utc) - timedelta(minutes=1)}},
        )
        expired = self._post_json(
            "/api/auth/verify-reset-otp/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "otp": "777888"},
        )
        self.assertEqual(expired.status_code, 400)

    @patch("authentication.views.send_otp_email", return_value=True)
    @patch("authentication.views.generate_otp", return_value="135790")
    def test_normal_user_forgot_password_workflow_intact(
        self, _mock_otp, _mock_email
    ):
        self.assertEqual(
            self._post_json(
                "/api/auth/forgot-password/",
                {"email": "standard@example.com"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self._post_json(
                "/api/auth/verify-reset-otp/",
                {"email": "standard@example.com", "otp": "135790"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self._post_json(
                "/api/auth/reset-password/",
                {
                    "email": "standard@example.com",
                    "password": "NewStandardPass!1",
                    "confirmPassword": "NewStandardPass!1",
                },
            ).status_code,
            200,
        )

        login_resp = self._post_json(
            "/api/auth/login/",
            {"email": "standard@example.com", "password": "NewStandardPass!1"},
        )
        self.assertEqual(login_resp.status_code, 200)
        self.assertEqual(login_resp.json()["user"]["role"], "user")
        self.assertEqual(
            self._get("/api/admin/verify/", token=login_resp.json()["token"]).status_code,
            403,
        )

    def test_admin_user_management_pagination_search_filter_detail_and_status(self):
        admin_token = self._post_json(
            "/api/auth/login/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "password": self.admin_password},
        ).json()["token"]

        # Pagination
        p1 = self._get("/api/admin/users/?page=1&pageSize=2", token=admin_token)
        self.assertEqual(p1.status_code, 200)
        p1_body = p1.json()
        self.assertEqual(len(p1_body["users"]), 2)
        self.assertEqual(p1_body["pagination"]["totalItems"], 3)
        self.assertEqual(p1_body["pagination"]["totalPages"], 2)
        self.assertTrue(p1_body["pagination"]["hasNext"])
        self.assertFalse(p1_body["pagination"]["hasPrev"])

        p2 = self._get("/api/admin/users/?page=2&pageSize=2", token=admin_token)
        self.assertEqual(p2.status_code, 200)
        self.assertEqual(len(p2.json()["users"]), 1)
        self.assertFalse(p2.json()["pagination"]["hasNext"])
        self.assertTrue(p2.json()["pagination"]["hasPrev"])

        # Search by name/email
        search_resp = self._get("/api/admin/users/?search=standard", token=admin_token)
        self.assertEqual(search_resp.status_code, 200)
        self.assertEqual(len(search_resp.json()["users"]), 1)
        self.assertEqual(search_resp.json()["users"][0]["email"], "standard@example.com")

        # Role filter ensures tampered rogue user is NOT returned as admin
        admin_filter = self._get("/api/admin/users/?role=admin", token=admin_token)
        self.assertEqual(admin_filter.status_code, 200)
        self.assertEqual(len(admin_filter.json()["users"]), 1)
        self.assertEqual(
            admin_filter.json()["users"][0]["email"], AUTHORIZED_ADMIN_EMAIL
        )

        # User detail excludes password_hash and returns activity summary
        detail_resp = self._get(
            f"/api/admin/users/{self.standard_user_id}/",
            token=admin_token,
        )
        self.assertEqual(detail_resp.status_code, 200)
        detail_body = detail_resp.json()
        self.assertEqual(detail_body["user"]["email"], "standard@example.com")
        self.assertNotIn("password_hash", detail_body["user"])
        self.assertIn("totalLogins", detail_body["activity"])

        # Deactivate standard user -> login and existing JWT rejected (403)
        user_token = self._post_json(
            "/api/auth/login/",
            {"email": "standard@example.com", "password": self.user_password},
        ).json()["token"]

        deact = self._patch_json(
            f"/api/admin/users/{self.standard_user_id}/status/",
            {"isActive": False},
            token=admin_token,
        )
        self.assertEqual(deact.status_code, 200)
        self.assertFalse(deact.json()["user"]["isActive"])

        self.assertEqual(
            self._post_json(
                "/api/auth/login/",
                {"email": "standard@example.com", "password": self.user_password},
            ).status_code,
            403,
        )
        self.assertEqual(self._get("/api/auth/profile/", token=user_token).status_code, 403)

        # Reactivate standard user -> login restored
        react = self._patch_json(
            f"/api/admin/users/{self.standard_user_id}/status/",
            {"isActive": True},
            token=admin_token,
        )
        self.assertEqual(react.status_code, 200)
        self.assertTrue(react.json()["user"]["isActive"])
        self.assertEqual(
            self._post_json(
                "/api/auth/login/",
                {"email": "standard@example.com", "password": self.user_password},
            ).status_code,
            200,
        )

        # Cannot deactivate the authorized admin
        admin_doc = get_users().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        self.assertEqual(
            self._patch_json(
                f"/api/admin/users/{admin_doc['_id']}/status/",
                {"isActive": False},
                token=admin_token,
            ).status_code,
            403,
        )

    def test_admin_dashboard_and_reports_real_mongodb_stats_and_date_filters(self):
        # Insert real MongoDB analysis records spanning two different dates
        now = datetime.now(timezone.utc)
        old_date = now - timedelta(days=45)
        get_db()["analyses"].insert_many([
            {
                "type": "text",
                "isBullying": True,
                "severity": "High",
                "category": "Harassment",
                "language": "English",
                "created_at": now,
            },
            {
                "type": "ocr",
                "isBullying": False,
                "severity": "Low",
                "category": "Safe",
                "language": "Hinglish",
                "created_at": now,
            },
            {
                "type": "text",
                "isBullying": True,
                "severity": "Extreme",
                "category": "Threat",
                "language": "Hindi",
                "created_at": old_date,
            },
        ])

        admin_token = self._post_json(
            "/api/auth/login/",
            {"email": AUTHORIZED_ADMIN_EMAIL, "password": self.admin_password},
        ).json()["token"]

        # Dashboard counts all real MongoDB records
        dash = self._get("/api/admin/dashboard/", token=admin_token).json()
        self.assertEqual(dash["stats"]["totalTextAnalyses"], 2)
        self.assertEqual(dash["stats"]["totalOcrAnalyses"], 1)
        self.assertEqual(dash["stats"]["totalAnalyses"], 3)

        # Reports filtered to last 7d only include the 2 recent records
        rep_7d = self._get("/api/admin/reports/?range=7d", token=admin_token)
        self.assertEqual(rep_7d.status_code, 200)
        rep_7d_body = rep_7d.json()
        self.assertEqual(rep_7d_body["analysisStats"]["totalAnalyses"], 2)
        self.assertEqual(rep_7d_body["analysisStats"]["textAnalyses"], 1)
        self.assertEqual(rep_7d_body["analysisStats"]["ocrAnalyses"], 1)
        self.assertEqual(rep_7d_body["analysisStats"]["bullyingCount"], 1)
        self.assertEqual(rep_7d_body["analysisStats"]["safeCount"], 1)
        self.assertGreaterEqual(
            rep_7d_body["userActivitySummary"]["adminLoginsInPeriod"], 1
        )

        # Reports with range=all include all 3 records
        rep_all = self._get("/api/admin/reports/?range=all", token=admin_token).json()
        self.assertEqual(rep_all["analysisStats"]["totalAnalyses"], 3)
        self.assertEqual(rep_all["analysisStats"]["textAnalyses"], 2)

        # Custom date validation
        bad_date = self._get(
            "/api/admin/reports/?startDate=not-a-date", token=admin_token
        )
        self.assertEqual(bad_date.status_code, 400)
        inverted = self._get(
            "/api/admin/reports/?startDate=2026-12-10&endDate=2026-12-01",
            token=admin_token,
        )
        self.assertEqual(inverted.status_code, 400)
