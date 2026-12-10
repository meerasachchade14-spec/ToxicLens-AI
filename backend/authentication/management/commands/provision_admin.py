import getpass
import os

from django.core.management.base import BaseCommand, CommandError

from authentication.admin_provision import provision_authorized_admin
from authentication.mongo import get_users
from authentication.utils import AUTHORIZED_ADMIN_EMAIL


class Command(BaseCommand):
    help = (
        "Provision the sole authorized Admin account in MongoDB and revoke "
        "any unauthorized Admin roles."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--name",
            default="ToxicLens Admin",
            help="Display name if creating the admin user.",
        )
        parser.add_argument(
            "--reset-password",
            action="store_true",
            help="Reset the admin password even if one is already set.",
        )
        parser.add_argument(
            "--allow-otp-setup",
            action="store_true",
            help=(
                "Allow provisioning without an initial password so the owner "
                "can set it via Forgot Password OTP."
            ),
        )

    def handle(self, *args, **options):
        existing = get_users().find_one({"email": AUTHORIZED_ADMIN_EMAIL})
        needs_password = (
            options["reset_password"]
            or not existing
            or not existing.get("password_hash")
        )

        password = os.getenv("ADMIN_PASSWORD") or None

        if needs_password and not password and not options["allow_otp_setup"]:
            pw1 = getpass.getpass(
                f"Enter password for {AUTHORIZED_ADMIN_EMAIL}: "
            )
            pw2 = getpass.getpass("Confirm password: ")
            if pw1 != pw2:
                raise CommandError("Passwords do not match.")
            if len(pw1) < 6:
                raise CommandError("Password must be at least 6 characters.")
            password = pw1

        try:
            result = provision_authorized_admin(
                password=password,
                name=options["name"],
                reset_password=options["reset_password"],
            )
        except ValueError as exc:
            raise CommandError(str(exc)) from exc

        if result["revoked_unauthorized_admins"]:
            self.stdout.write(
                self.style.WARNING(
                    "Revoked unauthorized admin privileges from: "
                    + ", ".join(result["revoked_unauthorized_admins"])
                )
            )
        else:
            self.stdout.write("No unauthorized admin privileges found.")

        self.stdout.write(
            self.style.SUCCESS(
                f"Admin account {result['email']} {result['action']} "
                f"(has_password={result['has_password']})."
            )
        )
