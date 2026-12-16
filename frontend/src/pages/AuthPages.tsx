
import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  Shield,
  ShieldCheck,
  Mail,
  Lock,
  User,
  ArrowLeft,
  ArrowRight,
  ShieldAlert,
  KeyRound,
  Eye,
  EyeOff,
  Loader2,
} from "lucide-react";

export const AuthPages: React.FC = () => {
  const {
    user,
    currentView,
    setView,
    loginUser,
    loginAdminUser,
    adminForgotPassword,
    adminVerifyResetOtp,
    adminResetPassword,
    registerUser,
    verifyRegisterOtp,
    forgotPassword,
    verifyResetOtp,
    resetUserPassword,
    showToast,
  } = useApp();

  // Form states
  const [email, setEmail] = useState(() => user?.email || "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [otp, setOtp] = useState("");
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [otpPurpose, setOtpPurpose] = useState<"register" | "forgot-password">(
    "register"
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminError, setAdminError] = useState("");

  const isAdminAuthView =
    currentView === "admin-login" ||
    currentView === "admin-forgot-password" ||
    currentView === "admin-otp" ||
    currentView === "admin-reset-password";

  const [prevView, setPrevView] = useState(currentView);
  if (currentView !== prevView) {
    setPrevView(currentView);
    setAdminError("");
    setShowAdminPassword(false);
    if (currentView === "admin-login") {
      setEmail("");
      setPassword("");
      setConfirmPassword("");
      setOtp("");
    } else if (currentView === "admin-forgot-password") {
      setPassword("");
      setConfirmPassword("");
      setOtp("");
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (currentView === "login") {
      if (!email.trim() || !password) {
        showToast("Please fill out all fields", "error");
        return;
      }
      setIsSubmitting(true);
      try {
        await loginUser(email, password);
      } finally {
        setIsSubmitting(false);
      }
    } else if (currentView === "admin-login") {
      const trimmedEmail = email.trim();
      if (!trimmedEmail || !password) {
        const msg = "Please enter both admin email and password";
        setAdminError(msg);
        showToast(msg, "error");
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        const msg = "Please enter a valid email address";
        setAdminError(msg);
        showToast(msg, "error");
        return;
      }

      setAdminError("");
      setIsSubmitting(true);
      try {
        await loginAdminUser(trimmedEmail, password, (errorMessage) => {
          setAdminError(errorMessage);
        });
      } finally {
        setIsSubmitting(false);
      }
    } else if (currentView === "admin-forgot-password") {
      const trimmedEmail = email.trim();
      if (!trimmedEmail) {
        const msg = "Please enter the authorized admin email";
        setAdminError(msg);
        showToast(msg, "error");
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        const msg = "Please enter a valid email address";
        setAdminError(msg);
        showToast(msg, "error");
        return;
      }

      setAdminError("");
      setIsSubmitting(true);
      try {
        const ok = await adminForgotPassword(trimmedEmail, (errorMessage) => {
          setAdminError(errorMessage);
        });
        if (ok) {
          setOtp("");
          setView("admin-otp");
        }
      } finally {
        setIsSubmitting(false);
      }
    } else if (currentView === "admin-otp") {
      if (otp.length !== 6) {
        const msg = "OTP must be 6 digits";
        setAdminError(msg);
        showToast(msg, "error");
        return;
      }

      setAdminError("");
      setIsSubmitting(true);
      try {
        const ok = await adminVerifyResetOtp(
          email.trim(),
          otp,
          (errorMessage) => {
            setAdminError(errorMessage);
          }
        );
        if (ok) {
          setOtp("");
          setPassword("");
          setConfirmPassword("");
          setView("admin-reset-password");
        }
      } finally {
        setIsSubmitting(false);
      }
    } else if (currentView === "admin-reset-password") {
      if (!password || !confirmPassword) {
        const msg = "Please fill out all fields";
        setAdminError(msg);
        showToast(msg, "error");
        return;
      }

      if (password.length < 6) {
        const msg = "Password must be at least 6 characters";
        setAdminError(msg);
        showToast(msg, "error");
        return;
      }

      if (password !== confirmPassword) {
        const msg = "Passwords do not match";
        setAdminError(msg);
        showToast(msg, "error");
        return;
      }

      setAdminError("");
      setIsSubmitting(true);
      try {
        const ok = await adminResetPassword(
          email.trim(),
          password,
          confirmPassword,
          (errorMessage) => {
            setAdminError(errorMessage);
          }
        );
        if (ok) {
          setPassword("");
          setConfirmPassword("");
        }
      } finally {
        setIsSubmitting(false);
      }
    } else if (currentView === "register") {
      if (!name.trim() || !email.trim() || !password || !agreeTerms) {
        showToast("Please fill out all fields", "error");
        return;
      }

      if (password.length < 6) {
        showToast("Password must be at least 6 characters", "error");
        return;
      }

      setIsSubmitting(true);
      try {
        const ok = await registerUser(name, email, password, agreeTerms);
        if (ok) {
          setOtpPurpose("register");
          setOtp("");
          setView("otp");
        }
      } finally {
        setIsSubmitting(false);
      }
    } else if (currentView === "forgot-password") {
      if (!email.trim()) {
        showToast("Please fill out all fields", "error");
        return;
      }

      if (
        user &&
        email.trim().toLowerCase() !== user.email.trim().toLowerCase()
      ) {
        showToast(
          "Please enter your registered account email address.",
          "error"
        );
        return;
      }

      setIsSubmitting(true);
      try {
        const ok = await forgotPassword(email);
        if (ok) {
          setOtpPurpose("forgot-password");
          setOtp("");
          setView("otp");
        }
      } finally {
        setIsSubmitting(false);
      }
    } else if (currentView === "otp") {
      if (otp.length !== 6) {
        showToast("OTP must be 6 digits", "error");
        return;
      }

      setIsSubmitting(true);
      try {
        if (otpPurpose === "register") {
          const ok = await verifyRegisterOtp(email, otp);
          if (ok) {
            setOtp("");
            setView("email-verify");
          }
        } else {
          const ok = await verifyResetOtp(email, otp);
          if (ok) {
            setOtp("");
            setPassword("");
            setConfirmPassword("");
            setView("reset-password");
          }
        }
      } finally {
        setIsSubmitting(false);
      }
    } else if (currentView === "email-verify") {
      if (email.trim() && password) {
        setIsSubmitting(true);
        try {
          await loginUser(email, password);
        } finally {
          setIsSubmitting(false);
        }
      } else {
        setView("login");
      }
    } else if (currentView === "reset-password") {
      if (!password || !confirmPassword) {
        showToast("Please fill out all fields", "error");
        return;
      }

      if (password.length < 6) {
        showToast("Password must be at least 6 characters", "error");
        return;
      }

      if (password !== confirmPassword) {
        showToast("Passwords do not match", "error");
        return;
      }

      setIsSubmitting(true);
      try {
        const ok = await resetUserPassword(email, password, confirmPassword);
        if (ok) {
          setPassword("");
          setConfirmPassword("");
        }
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleResendOtp = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (currentView === "admin-otp") {
        setAdminError("");
        await adminForgotPassword(email.trim(), (errorMessage) => {
          setAdminError(errorMessage);
        });
      } else if (otpPurpose === "register") {
        await registerUser(name, email, password, agreeTerms);
      } else {
        await forgotPassword(email);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-base relative flex items-center justify-center p-6 overflow-hidden dot-grid">
      {/* Animated Glowing blobs */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 glow-blob-1 animate-pulse-slow -z-10" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 glow-blob-2 animate-pulse-slow -z-10" />

      {/* Back Button */}
      <button
        type="button"
        onClick={() =>
          setView(
            currentView === "admin-login"
              ? "admin-portal"
              : isAdminAuthView
              ? "admin-login"
              : user && currentView !== "login"
              ? "settings"
              : "landing"
          )
        }
        className="absolute top-6 left-6 flex items-center gap-2 text-nav font-semibold text-text-sub hover:text-primary transition-colors border border-glass bg-surface-glass py-2 px-3.5 rounded-xl cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />{" "}
        {currentView === "admin-login"
          ? "Back to Admin Portal"
          : isAdminAuthView
          ? "Back to Admin Login"
          : user && currentView !== "login"
          ? "Back to Settings"
          : "Back to Home"}
      </button>

      <div className="w-full max-w-md">
        <GlassCard glow glowColor="primary" className="p-8">
          <div className="flex flex-col items-center gap-2 text-center mb-8">
            <div
              onClick={() =>
                setView(isAdminAuthView ? "admin-portal" : "landing")
              }
              className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-primary to-secondary flex items-center justify-center shadow-lg shadow-primary/20 cursor-pointer"
            >
              {isAdminAuthView ? (
                <ShieldCheck className="w-6 h-6 text-white" />
              ) : (
                <ShieldAlert className="w-6 h-6 text-white" />
              )}
            </div>

            {currentView === "login" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  Welcome Back
                </h2>
                <p className="text-body text-text-sub">
                  Enter credentials to log in to ToxicLens console
                </p>
              </>
            )}

            {currentView === "admin-login" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  Admin Login
                </h2>
                <p className="text-body text-text-sub">
                  Authorized administrator access only
                </p>
              </>
            )}

            {currentView === "admin-forgot-password" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  Admin Forgot Password
                </h2>
                <p className="text-body text-text-sub">
                  Request a 6-digit reset OTP for the authorized administrator
                </p>
              </>
            )}

            {currentView === "admin-otp" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  Admin OTP Verification
                </h2>
                <p className="text-body text-text-sub">
                  Enter the 6-digit security code sent to the admin email
                </p>
              </>
            )}

            {currentView === "admin-reset-password" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  Reset Admin Password
                </h2>
                <p className="text-body text-text-sub">
                  Set a new password for the authorized administrator account
                </p>
              </>
            )}

            {currentView === "register" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  Create Account
                </h2>
                <p className="text-body text-text-sub">
                  Deploy your threat moderation dashboard instantly
                </p>
              </>
            )}

            {currentView === "forgot-password" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  Forgot Password?
                </h2>
                <p className="text-body text-text-sub">
                  We will send a 6-digit OTP code to verify identity
                </p>
              </>
            )}

            {currentView === "otp" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  OTP Verification
                </h2>
                <p className="text-body text-text-sub">
                  A security code has been dispatched to your email
                </p>
              </>
            )}

            {currentView === "email-verify" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  Email Verified
                </h2>
                <p className="text-body text-text-sub">
                  Secure credentials established. Proceed to dashboard.
                </p>
              </>
            )}

            {currentView === "reset-password" && (
              <>
                <h2 className="heading-section font-bold text-text-main">
                  Reset Password
                </h2>
                <p className="text-body text-text-sub">
                  Create a new secure passphrase for account recovery
                </p>
              </>
            )}
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            {isAdminAuthView && adminError && (
              <div
                role="alert"
                className="rounded-xl border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-danger"
              >
                {adminError}
              </div>
            )}

            {currentView === "register" && (
              <div className="flex flex-col gap-1.5">
                <label className="text-label font-bold uppercase tracking-wider text-text-sub">
                  Full Name
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full glass-input py-3 pl-11 pr-4 rounded-xl text-body"
                  />
                </div>
              </div>
            )}

            {(currentView === "login" ||
              currentView === "admin-login" ||
              currentView === "admin-forgot-password" ||
              currentView === "register" ||
              currentView === "forgot-password") && (
              <div className="flex flex-col gap-1.5">
                <label className="text-label font-bold uppercase tracking-wider text-text-sub">
                  {currentView === "admin-login" ||
                  currentView === "admin-forgot-password"
                    ? "Admin Email"
                    : "Email Address"}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (adminError) setAdminError("");
                    }}
                    placeholder={
                      currentView === "admin-login" ||
                      currentView === "admin-forgot-password"
                        ? "Enter authorized admin email"
                        : "you@example.com"
                    }
                    className="w-full glass-input py-3 pl-11 pr-4 rounded-xl text-body"
                  />
                </div>
              </div>
            )}

            {(currentView === "login" ||
              currentView === "admin-login" ||
              currentView === "register") && (
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-label font-bold uppercase tracking-wider text-text-sub">
                    Password
                  </label>

                  {currentView === "login" && (
                    <button
                      type="button"
                      onClick={() => setView("forgot-password")}
                      className="text-sm font-semibold text-primary hover:underline"
                    >
                      Forgot?
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />
                  <input
                    type={
                      currentView === "admin-login" && showAdminPassword
                        ? "text"
                        : "password"
                    }
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (adminError) setAdminError("");
                    }}
                    placeholder="••••••••"
                    className={`w-full glass-input py-3 pl-11 ${
                      currentView === "admin-login" ? "pr-11" : "pr-4"
                    } rounded-xl text-body`}
                  />
                  {currentView === "admin-login" && (
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      aria-label={
                        showAdminPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-sub/70 hover:text-text-main transition-colors cursor-pointer"
                    >
                      {showAdminPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>

                {currentView === "admin-login" && (
                  <div className="flex justify-end mt-1">
                    <button
                      type="button"
                      onClick={() => setView("admin-forgot-password")}
                      className="text-sm font-semibold text-primary hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                )}
              </div>
            )}

            {(currentView === "otp" || currentView === "admin-otp") && (
              <div className="flex flex-col gap-1.5">
                <label className="text-label font-bold uppercase tracking-wider text-text-sub">
                  Verification Code
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />
                  <input
                    type="text"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => {
                      setOtp(e.target.value.replace(/\D/g, ""));
                      if (adminError) setAdminError("");
                    }}
                    placeholder="123456"
                    className="w-full glass-input py-3 pl-11 pr-4 rounded-xl text-body tracking-[0.5em] text-center font-mono font-bold"
                  />
                </div>

                <span className="text-label text-text-sub text-right">
                  Didn't receive code?{" "}
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleResendOtp}
                    className="text-primary hover:underline disabled:opacity-50"
                  >
                    Resend OTP
                  </button>
                </span>
              </div>
            )}

            {(currentView === "reset-password" ||
              currentView === "admin-reset-password") && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-label font-bold uppercase tracking-wider text-text-sub">
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />
                    <input
                      type={
                        currentView === "admin-reset-password" &&
                        showAdminPassword
                          ? "text"
                          : "password"
                      }
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (adminError) setAdminError("");
                      }}
                      placeholder="Enter new password"
                      className={`w-full glass-input py-3 pl-11 ${
                        currentView === "admin-reset-password"
                          ? "pr-11"
                          : "pr-4"
                      } rounded-xl text-body`}
                    />
                    {currentView === "admin-reset-password" && (
                      <button
                        type="button"
                        onClick={() => setShowAdminPassword((prev) => !prev)}
                        aria-label={
                          showAdminPassword ? "Hide password" : "Show password"
                        }
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-sub/70 hover:text-text-main transition-colors cursor-pointer"
                      >
                        {showAdminPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-label font-bold uppercase tracking-wider text-text-sub">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />
                    <input
                      type={
                        currentView === "admin-reset-password" &&
                        showAdminPassword
                          ? "text"
                          : "password"
                      }
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (adminError) setAdminError("");
                      }}
                      placeholder="Confirm new password"
                      className="w-full glass-input py-3 pl-11 pr-4 rounded-xl text-body"
                    />
                  </div>
                </div>
              </>
            )}

            {currentView === "register" && (
              <label className="flex items-start gap-2.5 text-sm text-text-sub cursor-pointer mt-1">
                <input
                  type="checkbox"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  className="mt-1 rounded border-glass accent-primary"
                />
                <span>
                  I agree to the{" "}
                  <a href="#terms" className="text-primary hover:underline">
                    Terms of Service
                  </a>{" "}
                  and{" "}
                  <a href="#privacy" className="text-primary hover:underline">
                    Privacy Policy
                  </a>
                </span>
              </label>
            )}

            {currentView === "email-verify" && (
              <div className="flex flex-col items-center gap-4 py-4">
                <div className="w-16 h-16 rounded-full bg-success/15 border border-success/35 flex items-center justify-center">
                  <Shield className="w-8 h-8 text-success" />
                </div>
                <p className="text-body text-text-sub max-w-sm">
                  Your email has been securely verified by the ToxicLens
                  network keys.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-primary to-secondary text-body font-semibold text-white hover:opacity-90 shadow-md shadow-primary/20 hover:scale-[1.01] active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer mt-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {currentView === "login" && (
                <>
                  Log In <ArrowRight className="w-4 h-4" />
                </>
              )}
              {currentView === "admin-login" &&
                (isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying Admin...
                  </>
                ) : (
                  <>
                    Admin Login <ArrowRight className="w-4 h-4" />
                  </>
                ))}
              {currentView === "admin-forgot-password" &&
                (isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Sending Admin OTP...
                  </>
                ) : (
                  <>
                    Send Admin OTP <ArrowRight className="w-4 h-4" />
                  </>
                ))}
              {currentView === "admin-otp" &&
                (isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying OTP...
                  </>
                ) : (
                  <>
                    Verify Admin OTP <ArrowRight className="w-4 h-4" />
                  </>
                ))}
              {currentView === "admin-reset-password" &&
                (isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Updating Password...
                  </>
                ) : (
                  <>
                    Save Admin Password <ArrowRight className="w-4 h-4" />
                  </>
                ))}
              {currentView === "register" && (
                <>
                  Register Account <ArrowRight className="w-4 h-4" />
                </>
              )}
              {currentView === "forgot-password" && (
                <>
                  Send OTP Code <ArrowRight className="w-4 h-4" />
                </>
              )}
              {currentView === "otp" && (
                <>
                  Verify Code <ArrowRight className="w-4 h-4" />
                </>
              )}
              {currentView === "email-verify" && (
                <>
                  Enter Dashboard <ArrowRight className="w-4 h-4" />
                </>
              )}
              {currentView === "reset-password" && (
                <>
                  Save Password <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Bottom redirection links */}
          <div className="mt-6 pt-6 border-t border-glass text-center text-nav flex justify-between items-center text-text-sub">
            {currentView === "login" && (
              <>
                <span>New to ToxicLens?</span>
                <button
                  onClick={() => setView("register")}
                  className="font-bold text-primary hover:underline"
                >
                  Create Account
                </button>
              </>
            )}

            {currentView === "register" && (
              <>
                <span>Already have account?</span>
                <button
                  onClick={() => setView("login")}
                  className="font-bold text-primary hover:underline"
                >
                  Log In
                </button>
              </>
            )}

            {currentView === "admin-login" && (
              <button
                type="button"
                onClick={() => setView("admin-portal")}
                className="flex items-center gap-1.5 font-bold text-primary hover:underline mx-auto cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Admin Portal
              </button>
            )}

            {(currentView === "admin-forgot-password" ||
              currentView === "admin-otp" ||
              currentView === "admin-reset-password") && (
              <button
                type="button"
                onClick={() => setView("admin-login")}
                className="flex items-center gap-1.5 font-bold text-primary hover:underline mx-auto cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Admin Login
              </button>
            )}

            {(currentView === "forgot-password" ||
              currentView === "otp" ||
              currentView === "reset-password") && (
              <button
                type="button"
                onClick={() => setView(user ? "settings" : "login")}
                className="flex items-center gap-1 font-bold text-primary hover:underline mx-auto cursor-pointer"
              >
                {user ? "Return to Settings" : "Return to Login"}
              </button>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
};