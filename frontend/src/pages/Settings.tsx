import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  Settings,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Plus,
  Trash2,
  Bell,
  Globe,
  Shield,
  Lock,
  AlertTriangle,
  X,
  LogOut,
  Bug,
  Mail,
  ExternalLink,
  LifeBuoy,
  Info,
  Sparkles,
  GraduationCap,
  FileText,
  User,
  UserCircle,
  FileCheck,
} from "lucide-react";

interface ApiKey {
  id: string;
  name: string;
  key: string;
  created: string;
  revealed: boolean;
}

export const SettingsPage: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const { showToast, setView, deleteUserAccount, logoutUser } = useApp();

  const [apiKeys, setApiKeys] = useState<ApiKey[]>([
    { id: "key-1", name: "Instagram Production Bot", key: "tl_live_d8a4f9011ba2cf99a1", created: "2026-05-14", revealed: false },
    { id: "key-2", name: "Chrome Safety Extension", key: "tl_live_71bb248efcc765e90a", created: "2026-07-02", revealed: false },
  ]);

  const [notifScan, setNotifScan] = useState(true);
  const [notifRisk, setNotifRisk] = useState(true);
  const [notifDigest, setNotifDigest] = useState(false);
  const [defaultLang, setDefaultLang] = useState("English");
  const [newKeyName, setNewKeyName] = useState("");
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirmDeleteAccount = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      const deleted = await deleteUserAccount();
      if (deleted) {
        setShowDeleteModal(false);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleGenerateKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) {
      showToast("Please enter an API key label", "error");
      return;
    }

    const randomHash = Math.random().toString(36).substring(2, 12) + Math.random().toString(36).substring(2, 10);
    const newKey: ApiKey = {
      id: "key-" + (apiKeys.length + 1),
      name: newKeyName,
      key: "tl_live_" + randomHash,
      created: new Date().toISOString().split("T")[0],
      revealed: false,
    };

    setApiKeys([...apiKeys, newKey]);
    setNewKeyName("");
    showToast("Developer API Key provisioned!", "success");
  };

  const handleToggleReveal = (id: string) => {
    setApiKeys(apiKeys.map((k) => (k.id === id ? { ...k, revealed: !k.revealed } : k)));
  };

  const handleCopyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    showToast("API Key copied to clipboard", "success");
  };

  const handleDeleteKey = (id: string) => {
    setApiKeys(apiKeys.filter((k) => k.id !== id));
    showToast("API Key revoked successfully.", "info");
  };

  return (
    <div className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto max-h-screen">
      {/* Header */}
      <div className="text-left mb-8">
        <h1 className="heading-main font-extrabold text-text-main flex items-center gap-2.5">
          <Settings className="w-7 h-7 text-primary" /> Settings Panel
        </h1>
        <p className="text-body text-text-sub mt-1">Manage appearance, notifications, security settings, support, and ToxicLens AI policies.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left Side: General & Notification Settings */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {/* Theme card */}
          <GlassCard className="p-6 text-left flex flex-col gap-4">
            <h3 className="heading-card font-bold text-text-main">Appearance Mode</h3>
            <div className="flex gap-4">
              <button
                onClick={() => {
                  if (theme === "light") toggleTheme();
                }}
                className={`
                  flex-1 py-3.5 px-4 rounded-xl border flex items-center justify-center gap-2 text-nav font-bold transition-all cursor-pointer
                  ${theme === "dark"
                    ? "bg-primary/10 border-primary/20 text-primary"
                    : "border-glass text-text-sub hover:bg-slate-900/10"
                  }
                `}
              >
                Dark Mode (Default)
              </button>
              
              <button
                onClick={() => {
                  if (theme === "dark") toggleTheme();
                }}
                className={`
                  flex-1 py-3.5 px-4 rounded-xl border flex items-center justify-center gap-2 text-nav font-bold transition-all cursor-pointer
                  ${theme === "light"
                    ? "bg-primary/10 border-primary/20 text-primary"
                    : "border-glass text-text-sub hover:bg-slate-900/10"
                  }
                `}
              >
                Light Mode
              </button>
            </div>
          </GlassCard>

          {/* Notifications Card */}
          <GlassCard className="p-6 text-left flex flex-col gap-5">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-primary" />
              <h3 className="heading-card font-bold text-text-main">Moderator Notifications</h3>
            </div>
            
            <div className="flex flex-col gap-4">
              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body font-bold text-text-main">Toxicity Scan Alerts</span>
                  <span className="text-sm text-text-sub leading-normal">Notify when scan indices exceed 80% threat scores.</span>
                </div>
                <input
                  type="checkbox"
                  checked={notifScan}
                  onChange={(e) => setNotifScan(e.target.checked)}
                  className="mt-1.5 accent-primary"
                />
              </label>

              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body font-bold text-text-main">High Risk Threats</span>
                  <span className="text-sm text-text-sub leading-normal">Trigger immediate sound alerts on severe threat vectors.</span>
                </div>
                <input
                  type="checkbox"
                  checked={notifRisk}
                  onChange={(e) => setNotifRisk(e.target.checked)}
                  className="mt-1.5 accent-primary"
                />
              </label>

              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body font-bold text-text-main">Weekly digest dispatches</span>
                  <span className="text-sm text-text-sub leading-normal">Email weekly PDF summaries to team managers.</span>
                </div>
                <input
                  type="checkbox"
                  checked={notifDigest}
                  onChange={(e) => setNotifDigest(e.target.checked)}
                  className="mt-1.5 accent-primary"
                />
              </label>
            </div>
          </GlassCard>

          {/* Language Selection */}
          <GlassCard className="p-6 text-left flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-primary" />
              <h3 className="heading-card font-bold text-text-main">Default Parser Language</h3>
            </div>
            
            <div className="flex flex-col gap-1.5">
              <span className="text-sm text-text-sub font-semibold">Select default pipeline language when entering scans:</span>
              <select
                value={defaultLang}
                onChange={(e) => setDefaultLang(e.target.value)}
                className="glass-input p-2.5 rounded-xl text-body focus:outline-none"
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi (Devanagari)</option>
                <option value="Hinglish">Hinglish (Code-Mixed)</option>
              </select>
            </div>
          </GlassCard>
        </div>

        {/* Right Side: API Key Manager */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <GlassCard className="p-6 text-left flex flex-col gap-5">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-primary" />
              <h3 className="heading-card font-bold text-text-main">Developer API Credentials</h3>
            </div>
            
            <p className="text-body text-text-sub leading-relaxed">
              Integrate ToxicLens AI cyberbullying models into external forums, Discord integrations, or company APIs using JWT key headers.
            </p>

            {/* List keys */}
            <div className="flex flex-col gap-3">
              {apiKeys.map((k) => (
                <div key={k.id} className="p-4 rounded-xl border border-glass bg-slate-900/25 light:bg-slate-50/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex flex-col gap-1 min-w-0">
                    <span className="text-body font-bold text-text-main truncate">{k.name}</span>
                    <span className="text-label text-text-sub font-mono font-medium">Created: {k.created}</span>
                    
                    {/* Key String Display */}
                    <div className="mt-1 font-mono text-sm text-accent truncate max-w-full sm:max-w-sm bg-slate-900/50 p-2 rounded-md border border-glass">
                      {k.revealed ? k.key : "••••••••••••••••••••••••••••••••"}
                    </div>
                  </div>

                  <div className="flex gap-1.5 flex-shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => handleToggleReveal(k.id)}
                      className="p-2 rounded-lg border border-glass bg-surface-glass text-text-sub hover:text-text-main transition-colors cursor-pointer"
                      title={k.revealed ? "Hide API key" : "Reveal API key"}
                    >
                      {k.revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyKey(k.key)}
                      className="p-2 rounded-lg border border-glass bg-surface-glass text-text-sub hover:text-text-main transition-colors cursor-pointer"
                      title="Copy key string"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteKey(k.id)}
                      className="p-2 rounded-lg border border-danger/20 hover:border-danger bg-danger/5 hover:bg-danger/15 text-danger transition-colors cursor-pointer"
                      title="Revoke key credentials"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}

              {apiKeys.length === 0 && (
                <div className="text-center text-body text-text-sub py-6">
                  No active developer API credentials found.
                </div>
              )}
            </div>

            {/* Create new Key form */}
            <form onSubmit={handleGenerateKey} className="flex flex-col sm:flex-row gap-2 sm:items-end border-t border-glass pt-4 mt-2">
              <div className="flex flex-col gap-1.5 flex-1 text-left">
                <label className="text-label font-bold text-text-sub uppercase tracking-wider">Generate New API Key</label>
                <input
                  type="text"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder="e.g. Slack Moderation Bot"
                  className="glass-input p-2.5 rounded-xl text-body w-full"
                />
              </div>
              <button
                type="submit"
                className="flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-gradient-to-r from-primary to-secondary text-nav font-bold text-white hover:opacity-90 shadow-sm transition-all cursor-pointer flex-shrink-0"
              >
                <Plus className="w-4 h-4" /> Provision
              </button>
            </form>
          </GlassCard>

          {/* Security Settings */}
          <GlassCard className="p-6 text-left flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-primary" />
              <h3 className="heading-card font-bold text-text-main">Security Settings</h3>
            </div>
            <p className="text-body text-text-sub">Manage your account password, report bugs, sign out of your active session, or permanently delete your account.</p>

            {/* Change Password Row */}
            <div className="p-4 rounded-xl border border-glass bg-slate-900/25 light:bg-slate-50/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-body font-bold text-text-main flex items-center gap-2">
                  <Lock className="w-4 h-4 text-primary" />
                  Change Password
                </span>
                <span className="text-sm text-text-sub leading-normal">
                  Verify your registered email with a 6-digit OTP to update your account password.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setView("forgot-password")}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary to-secondary text-nav font-bold text-white hover:opacity-90 shadow-sm transition-all cursor-pointer flex-shrink-0"
              >
                <KeyRound className="w-4 h-4" />
                Change Password
              </button>
            </div>

            {/* Report a Bug Row */}
            <div className="p-4 rounded-xl border border-glass bg-slate-900/25 light:bg-slate-50/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-body font-bold text-text-main flex items-center gap-2">
                  <Bug className="w-4 h-4 text-primary" />
                  Report a Bug
                </span>
                <span className="text-sm text-text-sub leading-normal">
                  Found an issue in ToxicLens AI? Send a bug report directly to the project developer via email.
                </span>
              </div>
              <a
                href="mailto:meera.ldrp.7@gmail.com?subject=ToxicLens%20AI%20-%20Bug%20Report&body=Describe%20the%20issue%20you%20encountered%3A%0A%0ASteps%20to%20reproduce%3A%0A1.%20%0A2.%20"
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-glass bg-surface-glass text-nav font-bold text-text-main hover:border-primary/40 hover:text-primary transition-all cursor-pointer flex-shrink-0"
              >
                <Mail className="w-4 h-4" />
                Report a Bug
              </a>
            </div>

            {/* Logout Session Row */}
            <div className="p-4 rounded-xl border border-glass bg-slate-900/25 light:bg-slate-50/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-body font-bold text-text-main flex items-center gap-2">
                  <LogOut className="w-4 h-4 text-primary" />
                  Logout Session
                </span>
                <span className="text-sm text-text-sub leading-normal">
                  End your current authenticated session and clear local session credentials.
                </span>
              </div>
              <button
                type="button"
                onClick={logoutUser}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-glass bg-surface-glass text-nav font-bold text-text-main hover:border-primary/40 hover:text-primary transition-all cursor-pointer flex-shrink-0"
              >
                <LogOut className="w-4 h-4" />
                Logout Session
              </button>
            </div>

            {/* Delete Account Row */}
            <div className="p-4 rounded-xl border border-danger/25 bg-danger/[0.04] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-body font-bold text-danger flex items-center gap-2">
                  <Trash2 className="w-4 h-4" />
                  Delete Account
                </span>
                <span className="text-sm text-text-sub leading-normal">
                  Permanently remove your account, profile data, and verification records. This action cannot be undone.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-danger/35 bg-danger/15 text-nav font-bold text-danger hover:bg-danger/25 transition-all cursor-pointer flex-shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                Delete Account
              </button>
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
                Privacy Policy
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
                  You can update your name, phone number, date of birth, and profile photo anytime on the Profile page (your email address remains read-only as your account identifier), or change your password via OTP verification in Settings. You may permanently delete your account from Settings; confirming deletion removes your MongoDB user account, profile data, and any pending OTP or password-reset records, and clears local session data.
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
                  Terms &amp; Conditions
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

      {/* Permanent Account Deletion Confirmation Modal */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-slate-950/80 backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]"
          onClick={() => {
            if (!isDeleting) setShowDeleteModal(false);
          }}
        >
          <div
            className="w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <GlassCard glow glowColor="danger" className="p-6 text-left relative flex flex-col gap-5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setShowDeleteModal(false)}
                aria-label="Close confirmation dialog"
                className="absolute top-5 right-5 p-1 rounded-lg border border-glass bg-surface-glass text-text-sub hover:text-text-main transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-danger/15 border border-danger/30 flex items-center justify-center text-danger flex-shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="flex flex-col">
                  <h3 className="heading-card font-bold text-text-main">
                    Delete Account Permanently?
                  </h3>
                  <span className="text-label text-danger font-bold uppercase tracking-wider">
                    Permanent Action
                  </span>
                </div>
              </div>

              <p className="text-body text-text-sub leading-relaxed">
                This action is permanent and cannot be undone. Deleting your account will permanently erase your user account, profile details, profile photo, and any pending OTP or password-reset records.
              </p>

              <div className="flex justify-end gap-3 border-t border-glass pt-4">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setShowDeleteModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-glass bg-surface-glass text-nav font-bold text-text-main hover:border-primary/25 transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDeleteAccount}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-danger text-nav font-bold text-white hover:opacity-90 shadow-sm transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4" />
                  {isDeleting ? "Deleting..." : "Confirm Delete"}
                </button>
              </div>
            </GlassCard>
          </div>
        </div>
      )}
    </div>
  );
};
