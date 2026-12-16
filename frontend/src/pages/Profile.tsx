
import React, { useRef, useState } from "react";
import { useApp } from "../context/AppContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  UserCircle,
  Shield,
  Award,
  Calendar,
  Phone,
  Mail,
  User,
  Sparkles,
  Check,
  Camera,
  Trash2,
  Upload,
  Lock,
  FileText,
  Info,
  GraduationCap,
  FileCheck,
  AlertTriangle,
  LifeBuoy,
  ExternalLink,
} from "lucide-react";

export const ProfilePage: React.FC = () => {
  const { user, updateUserProfile, scanStats, showToast } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [dateOfBirth, setDateOfBirth] = useState(user?.dateOfBirth || "");
  const [avatar, setAvatar] = useState(user?.avatar || "");
  const [isSaving, setIsSaving] = useState(false);

  const [prevUser, setPrevUser] = useState(user);
  if (user && user !== prevUser) {
    setPrevUser(user);
    setName(user.name);
    setEmail(user.email);
    setPhone(user.phone || "");
    setDateOfBirth(user.dateOfBirth || "");
    setAvatar(user.avatar || "");
  }

  if (!user) return null;

  const calculateAge = (dob: string): number | null => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const birthDate = new Date(year, month - 1, day);

    if (
      birthDate.getFullYear() !== year ||
      birthDate.getMonth() !== month - 1 ||
      birthDate.getDate() !== day
    ) {
      return null;
    }

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (birthDate > today) return null;

    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDifference = today.getMonth() - birthDate.getMonth();

    if (
      monthDifference < 0 ||
      (monthDifference === 0 && today.getDate() < birthDate.getDate())
    ) {
      age -= 1;
    }

    return age;
  };

  const age = calculateAge(dateOfBirth);
  const localToday = new Date();
  const todayDate = `${localToday.getFullYear()}-${String(
    localToday.getMonth() + 1
  ).padStart(2, "0")}-${String(localToday.getDate()).padStart(2, "0")}`;

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/webp",
    ];
    if (!allowedTypes.includes(file.type)) {
      showToast("Please select a PNG, JPG, or WEBP image file.", "error");
      e.target.value = "";
      return;
    }

    // Keep image size small for the profile API and MongoDB document.
    if (file.size > 2 * 1024 * 1024) {
      showToast("Image size must be less than 2MB.", "error");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAvatar(reader.result);
        showToast("Profile photo preview updated. Save to apply changes.", "info");
      }
    };

    reader.onerror = () => {
      showToast("Unable to read this image. Please try again.", "error");
    };

    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemoveImage = () => {
    setAvatar("");
    showToast("Profile photo removed from preview. Save to apply changes.", "info");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (
      !name.trim() ||
      !email.trim() ||
      !phone.trim() ||
      !dateOfBirth ||
      !avatar
    ) {
      showToast(
        "Please complete every field and upload a profile photo before saving.",
        "error"
      );
      return;
    }

    if (name.trim().length > 100) {
      showToast("Name cannot exceed 100 characters.", "error");
      return;
    }

    if (phone.trim().length > 20) {
      showToast("Phone number cannot exceed 20 characters.", "error");
      return;
    }

    if (age === null || dateOfBirth > todayDate) {
      showToast("Please enter a valid date of birth.", "error");
      return;
    }

    setIsSaving(true);
    try {
      await updateUserProfile({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        avatar,
        dateOfBirth,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const achievementBadges = [
    {
      name: "Safety Guardian",
      desc: "Flagged first cyberbullying threat vector.",
      unlocked: user.achievements.includes("Safety Guardian"),
      icon: <Shield className="w-5 h-5" />,
    },
    {
      name: "Real-Time Watchdog",
      desc: "Completed 100+ active text or image scans.",
      unlocked: user.achievements.includes("Real-Time Watchdog"),
      icon: <Award className="w-5 h-5 text-accent" />,
    },
    {
      name: "Text Scholar",
      desc: "Analyzed code-mixed Hinglish or Hindi script comments.",
      unlocked: user.achievements.includes("Text Scholar"),
      icon: <Sparkles className="w-5 h-5 text-secondary" />,
    },
    {
      name: "Accuracy Champion",
      desc: "Maintained greater than 98% scan resolution accuracy.",
      unlocked: user.achievements.includes("Accuracy Champion"),
      icon: <Check className="w-5 h-5 text-success" />,
    },
  ];

  return (
    <div className="flex-1 p-8 overflow-y-auto max-h-screen">

      {/* HEADER */}
      <div className="text-left mb-8">
        <h1 className="heading-main font-extrabold text-text-main flex items-center gap-2.5">
          <UserCircle className="w-7 h-7 text-primary" />
          Profile Details
        </h1>

        <p className="text-body text-text-sub mt-1">
          Manage your personal information, profile photo, and security achievements.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

        {/* LEFT SIDE: PROFILE CARD */}
        <div className="lg:col-span-5 flex flex-col gap-6">

          <GlassCard className="p-6 flex flex-col items-center gap-4 text-center">

            {/* PROFILE IMAGE */}
            <div className="relative group">

              <div className="w-28 h-28 rounded-full border-2 border-primary overflow-hidden bg-primary/10 flex items-center justify-center shadow-lg">
                {avatar ? (
                  <img
                    src={avatar}
                    alt={name || "Profile"}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserCircle className="w-20 h-20 text-primary" />
                )}
              </div>

              {/* CAMERA BUTTON */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Change profile photo"
                className="absolute bottom-0 right-0 w-10 h-10 rounded-full bg-gradient-to-r from-primary to-secondary text-white border-2 border-background flex items-center justify-center shadow-lg hover:scale-110 transition-transform cursor-pointer"
              >
                <Camera className="w-5 h-5" />
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                onChange={handleImageChange}
                className="hidden"
              />
            </div>

            {/* IMAGE ACTIONS */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 text-sm font-bold text-primary hover:text-secondary transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Change Photo <span className="text-danger">*</span>
              </button>

              {avatar && (
                <>
                  <span className="text-text-sub">|</span>

                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    className="flex items-center gap-1.5 text-sm font-bold text-danger hover:opacity-75 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Remove
                  </button>
                </>
              )}
            </div>

            <span className="text-label text-text-sub">
              JPG, PNG or WEBP · Maximum 2MB
            </span>

            <div className="flex flex-col gap-1">
              <h2 className="heading-card font-bold text-text-main">
                {name || user.name}
              </h2>

              <span className="text-sm text-text-sub font-semibold inline-flex items-center justify-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                {user.role} Moderator
              </span>
            </div>

            <div className="h-[1px] bg-glass w-full my-2" />

            {/* STATISTICS */}
            <div className="w-full grid grid-cols-2 gap-4">

              <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/20 text-left">
                <span className="text-label text-text-sub font-bold block uppercase tracking-wider">
                  Quota Scans
                </span>

                <span className="text-2xl font-extrabold text-text-main font-mono mt-1">
                  {scanStats.totalScans}
                </span>
              </div>

              <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/20 text-left">
                <span className="text-label text-text-sub font-bold block uppercase tracking-wider">
                  Achievements
                </span>

                <span className="text-2xl font-extrabold text-text-main font-mono mt-1">
                  {user.achievements.length}
                </span>
              </div>

            </div>

            {/* USER DETAILS */}
            <div className="w-full flex flex-col gap-3 text-body text-left mt-2">

              <div className="flex justify-between items-center text-text-sub gap-2">
                <span className="font-semibold flex items-center gap-1.5 shrink-0">
                  <Mail className="w-4 h-4" /> Email:
                </span>

                <span className="text-text-main font-bold truncate max-w-[220px]">
                  {email}
                </span>
              </div>

              <div className="flex justify-between items-center text-text-sub gap-2">
                <span className="font-semibold flex items-center gap-1.5 shrink-0">
                  <Phone className="w-4 h-4" /> Contact:
                </span>

                <span className="text-text-main font-bold">
                  {phone || "Not added"}
                </span>
              </div>

              <div className="flex justify-between items-center text-text-sub gap-2">
                <span className="font-semibold flex items-center gap-1.5 shrink-0">
                  <Calendar className="w-4 h-4" /> Date of Birth:
                </span>

                <span className="text-text-main font-bold">
                  {dateOfBirth || "Not added"}
                </span>
              </div>

              <div className="flex justify-between items-center text-text-sub gap-2">
                <span className="font-semibold flex items-center gap-1.5 shrink-0">
                  <Calendar className="w-4 h-4" /> Age:
                </span>

                <span className="text-text-main font-bold">
                  {age === null ? "Not available" : `${age} years`}
                </span>
              </div>

              <div className="flex justify-between items-center text-text-sub gap-2">
                <span className="font-semibold flex items-center gap-1.5 shrink-0">
                  <Calendar className="w-4 h-4" /> Join Date:
                </span>

                <span className="text-text-main font-bold">
                  {user.joinedDate}
                </span>
              </div>

            </div>
          </GlassCard>
        </div>

        {/* RIGHT SIDE */}
        <div className="lg:col-span-7 flex flex-col gap-6">

          {/* PROFILE EDITOR */}
          <GlassCard className="p-6 text-left">

            <h3 className="heading-card font-bold text-text-main mb-5">
              Update User Details
            </h3>

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                {/* NAME */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-label font-bold text-text-sub uppercase tracking-wider">
                    Full Name <span className="text-danger">*</span>
                  </label>

                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />

                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter name"
                      required
                      className="w-full glass-input py-2.5 pl-11 pr-4 rounded-xl text-body"
                    />
                  </div>
                </div>

                {/* EMAIL */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-label font-bold text-text-sub uppercase tracking-wider">
                    Email Address <span className="text-danger">*</span>
                  </label>

                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />

                    <input
                      type="email"
                      value={email}
                      readOnly
                      required
                      aria-readonly="true"
                      className="w-full glass-input py-2.5 pl-11 pr-4 rounded-xl text-body opacity-70 cursor-not-allowed"
                    />
                  </div>
                </div>

              </div>

              {/* PHONE */}
              <div className="flex flex-col gap-1.5 max-w-xs">
                <label className="text-label font-bold text-text-sub uppercase tracking-wider">
                  Phone Number <span className="text-danger">*</span>
                </label>

                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />

                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Enter contact number"
                    required
                    className="w-full glass-input py-2.5 pl-11 pr-4 rounded-xl text-body"
                  />
                </div>
              </div>

              {/* DATE OF BIRTH */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-label font-bold text-text-sub uppercase tracking-wider">
                    Date of Birth <span className="text-danger">*</span>
                  </label>
                  <div className="relative">
                    <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/70" />
                    <input
                      type="date"
                      value={dateOfBirth}
                      max={todayDate}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      required
                      className="w-full glass-input py-2.5 pl-11 pr-4 rounded-xl text-body"
                    />
                  </div>
                </div>

                {/* AGE IS AUTOMATICALLY CALCULATED AND NOT EDITABLE */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-label font-bold text-text-sub uppercase tracking-wider">
                    Age
                  </label>
                  <input
                    type="text"
                    value={age === null ? "Enter date of birth" : `${age} years`}
                    readOnly
                    aria-readonly="true"
                    className="w-full glass-input py-2.5 px-4 rounded-xl text-body opacity-70 cursor-not-allowed"
                  />
                </div>
              </div>

              {/* SAVE BUTTON */}
              <button
                type="submit"
                disabled={isSaving}
                className="flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-primary to-secondary text-nav font-bold text-white hover:opacity-90 shadow-sm transition-all cursor-pointer self-start mt-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Check className="w-4 h-4" />
                {isSaving ? "Saving..." : "Save Profile Changes"}
              </button>

            </form>
          </GlassCard>

          {/* ACHIEVEMENTS */}
          <GlassCard className="p-6 text-left">

            <h3 className="heading-card font-bold text-text-main mb-5">
              Security Achievements
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              {achievementBadges.map((badge, i) => (
                <div
                  key={i}
                  className={`
                    p-4 rounded-xl border flex gap-3.5 items-start transition-all
                    ${
                      badge.unlocked
                        ? "border-primary/20 bg-primary/5 text-text-main"
                        : "border-glass bg-slate-900/10 light:bg-slate-50/10 opacity-55 text-text-sub"
                    }
                  `}
                >

                  <div
                    className={`
                      p-2.5 rounded-lg border flex-shrink-0
                      ${
                        badge.unlocked
                          ? "border-primary/20 bg-primary/10 text-primary"
                          : "border-glass bg-slate-900/40 text-text-sub/40"
                      }
                    `}
                  >
                    {badge.icon}
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-body font-bold text-text-main">
                      {badge.name}
                    </span>

                    <span className="text-sm text-text-sub leading-normal">
                      {badge.desc}
                    </span>
                  </div>

                </div>
              ))}

            </div>
          </GlassCard>
        </div>

        {/* ABOUT TOXICLENS AI */}
        <div className="lg:col-span-12">
          <GlassCard className="p-6 text-left flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="heading-card font-bold text-text-main flex items-center gap-2">
                <Info className="w-5 h-5 text-primary" />
                About ToxicLens AI
              </h3>
              <p className="text-body text-text-sub leading-relaxed">
                ToxicLens AI is an AI-powered platform designed to detect and analyze cyberbullying in digital content using intelligent text analysis and image-based text recognition.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  Core Purpose
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  Built to identify offensive, threatening, and abusive language patterns across text comments and extracted screenshot conversations in English, Hindi, and Hinglish.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-primary" />
                  Developer &amp; Academic Context
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  Developed by Meera Sachchade, a final-year Computer Engineering student, as an academic project focused on AI-powered cyberbullying detection.
                </p>
              </div>
            </div>
          </GlassCard>
        </div>

        {/* PRIVACY POLICY */}
        <div className="lg:col-span-12">
          <GlassCard className="p-6 text-left flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="heading-card font-bold text-text-main flex items-center gap-2">
                <Lock className="w-5 h-5 text-primary" />
                ToxicLens AI Privacy Policy
              </h3>
              <p className="text-body text-text-sub leading-relaxed">
                ToxicLens AI is an academic AI-powered cyberbullying detection project designed to help identify potentially harmful text and screenshot content. This policy explains how information is actually stored, processed, and managed in the application.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-primary" />
                  Account Information Storage &amp; Use
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  When you register and sign in, ToxicLens AI stores your name, email address, hashed password, verification status, role, and join date in MongoDB to authenticate your account. Short-lived hashed OTP records are stored temporarily in MongoDB and sent by email to verify registration and password resets. Signed JWT session tokens are kept in browser storage while you are logged in.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-primary" />
                  Submitted Text &amp; Uploaded Images
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  Text submitted in Text Detection is analyzed locally in your browser to classify toxicity indicators, severity, and categories, and scan history entries are saved in browser local storage. Screenshots selected in OCR Detection are previewed locally in the browser for text extraction workflows and are not permanently stored in MongoDB.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <UserCircle className="w-3.5 h-3.5 text-primary" />
                  Profile Information &amp; Isolation
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  Your saved profile details — full name, phone number, date of birth, and uploaded profile photo (PNG, JPG, or WEBP up to 2MB) — are stored on your own MongoDB user record. Age is calculated automatically from your date of birth in the interface and is not stored separately. Authenticated requests only access your own record, and your personal information must not be exposed to or altered by other users.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-primary" />
                  Managing Profile &amp; Deleting Your Account
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  You can update your name, phone number, date of birth, and profile photo anytime on this Profile page (your email address remains read-only as your account identifier), or change your password via OTP verification in Settings. You may permanently delete your account from Settings; confirming deletion removes your MongoDB user account, profile data, and any pending OTP or password-reset records, and clears local session data.
                </p>
              </div>
            </div>
          </GlassCard>
        </div>

        {/* TERMS & CONDITIONS */}
        <div className="lg:col-span-12">
          <GlassCard className="p-6 text-left flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="heading-card font-bold text-text-main flex items-center gap-2">
                  <FileCheck className="w-5 h-5 text-primary" />
                  ToxicLens AI Terms &amp; Conditions
                </h3>
                <span className="text-label font-bold text-primary bg-primary/10 border border-primary/20 px-3 py-1 rounded-full self-start sm:self-auto">
                  Terms Version 1.0
                </span>
              </div>
              <p className="text-body text-text-sub leading-relaxed">
                By creating an account or using ToxicLens AI, you agree to these terms governing the use of this academic cyberbullying detection platform.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-primary" />
                  Academic &amp; Educational Purpose
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  ToxicLens AI is built as an academic final-year Computer Engineering project to demonstrate AI-assisted cyberbullying detection. It is provided for educational and evaluation purposes rather than as a commercial moderation or legal enforcement service.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-primary" />
                  Acceptable Use &amp; Platform Misuse
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  You must use ToxicLens AI responsibly for legitimate content-safety analysis. You must not misuse the platform, attempt unauthorized access to other accounts, interfere with server operations, or submit abusive or harmful content intended to harass or exploit others.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-primary" />
                  Responsibility for Submitted Text &amp; Images
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  You are responsible for all text and screenshot images you submit or upload into ToxicLens AI, including ensuring that you have appropriate permission to analyze any conversation content you provide.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-primary" />
                  AI Detection Predictions Notice
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  Classification outputs, toxicity scores, severity ratings, emotion tags, and safe rewrite suggestions are automated predictions and may not always be accurate. False positives or false negatives can occur, so results should be reviewed with human judgment.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-primary" />
                  Account Security &amp; Responsibility
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  You are responsible for safeguarding your login password, email OTP verification codes, and active browser sessions, as well as any actions taken using your authenticated account.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider flex items-center gap-1.5">
                  <Trash2 className="w-3.5 h-3.5 text-primary" />
                  Permanent Account Deletion
                </span>
                <p className="text-sm text-text-sub leading-relaxed">
                  You may permanently delete your account at any time from Settings. Once confirmed, your user account, profile data, profile photo, and pending OTP or password-reset records are permanently removed from MongoDB, local session data is cleared, and the account cannot be restored.
                </p>
              </div>
            </div>
          </GlassCard>
        </div>

        {/* CONTACT SUPPORT */}
        <div className="lg:col-span-12">
          <GlassCard className="p-6 text-left flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="heading-card font-bold text-text-main flex items-center gap-2">
                <LifeBuoy className="w-5 h-5 text-primary" />
                Contact Support
              </h3>
              <p className="text-body text-text-sub leading-relaxed">
                Have questions, feedback, or support inquiries about ToxicLens AI? Reach out directly using any of the options below.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* EMAIL SUPPORT */}
              <a
                href="mailto:meera.ldrp.7@gmail.com"
                className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 hover:border-primary/40 hover:bg-primary/5 transition-all flex items-start gap-3.5 group"
              >
                <div className="p-2.5 rounded-lg border border-primary/20 bg-primary/10 text-primary flex-shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span className="text-body font-bold text-text-main flex items-center justify-between gap-2">
                    Email Support
                    <ExternalLink className="w-3.5 h-3.5 text-text-sub group-hover:text-primary transition-colors flex-shrink-0" />
                  </span>
                  <span className="text-sm font-semibold text-primary break-all">
                    meera.ldrp.7@gmail.com
                  </span>
                  <span className="text-xs text-text-sub mt-0.5">
                    Opens your default email app
                  </span>
                </div>
              </a>

              {/* LINKEDIN */}
              <a
                href="https://www.linkedin.com/in/meera-sachchade/"
                target="_blank"
                rel="noopener noreferrer"
                className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 hover:border-primary/40 hover:bg-primary/5 transition-all flex items-start gap-3.5 group"
              >
                <div className="p-2.5 rounded-lg border border-primary/20 bg-primary/10 text-primary flex-shrink-0">
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="w-5 h-5"
                    aria-hidden="true"
                  >
                    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                  </svg>
                </div>
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span className="text-body font-bold text-text-main flex items-center justify-between gap-2">
                    LinkedIn
                    <ExternalLink className="w-3.5 h-3.5 text-text-sub group-hover:text-primary transition-colors flex-shrink-0" />
                  </span>
                  <span className="text-sm font-semibold text-primary break-all">
                    linkedin.com/in/meera-sachchade
                  </span>
                  <span className="text-xs text-text-sub mt-0.5">
                    View LinkedIn profile
                  </span>
                </div>
              </a>

              {/* GITHUB */}
              <a
                href="https://github.com/meerasachchade14-spec"
                target="_blank"
                rel="noopener noreferrer"
                className="p-4 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 hover:border-primary/40 hover:bg-primary/5 transition-all flex items-start gap-3.5 group"
              >
                <div className="p-2.5 rounded-lg border border-primary/20 bg-primary/10 text-primary flex-shrink-0">
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="w-5 h-5"
                    aria-hidden="true"
                  >
                    <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z" />
                  </svg>
                </div>
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span className="text-body font-bold text-text-main flex items-center justify-between gap-2">
                    GitHub
                    <ExternalLink className="w-3.5 h-3.5 text-text-sub group-hover:text-primary transition-colors flex-shrink-0" />
                  </span>
                  <span className="text-sm font-semibold text-primary break-all">
                    github.com/meerasachchade14-spec
                  </span>
                  <span className="text-xs text-text-sub mt-0.5">
                    View GitHub profile
                  </span>
                </div>
              </a>
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
};
