
import React, { createContext, useContext, useState, useEffect } from "react";

export type ViewType =
  | "landing"
  | "admin-portal"
  | "admin-login"
  | "admin-forgot-password"
  | "admin-otp"
  | "admin-reset-password"
  | "dashboard"
  | "detection"
  | "ocr"
  | "history"
  | "reports"
  | "profile"
  | "settings"
  | "admin"
  | "login"
  | "register"
  | "forgot-password"
  | "otp"
  | "email-verify"
  | "reset-password";

export interface ScanRecord {
  id: string;
  timestamp: string;
  content: string;
  type: "text" | "ocr";
  isBullying: boolean;
  confidence: number;
  toxicityScore: number;
  severity: "Low" | "Medium" | "High" | "Extreme";
  category: string;
  categories?: string[];
  labelScores?: Record<string, number>;
  modelName?: string;
  emotion?: "Anger" | "Fear" | "Sadness" | "Neutral" | "Surprise";
  language: "English" | "Hindi" | "Hinglish";
  flaggedWords: string[];
  explanation: string;
  safeRewrite: string;
  ocrImageName?: string;
  ocrConfidence?: number;
}

export interface ToxicityPredictionPayload {
  isToxic: boolean;
  isBullying: boolean;
  toxicityScore: number;
  confidence: number;
  severity: ScanRecord["severity"];
  category: string;
  categories: string[];
  labelScores?: Record<string, number>;
  explanation: string;
  modelName?: string;
}

export interface OcrExtractionResult {
  imageName: string;
  imageFormat: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  hasText: boolean;
  extractedText: string;
  cleanedText?: string;
  lines: { text: string; confidence: number }[];
  lineCount: number;
  ocrConfidence: number | null;
  ocrEngine: string;
  language?: "English" | "Hindi" | "Hinglish" | null;
  detectedLanguageHint?: string | null;
  prediction?: ToxicityPredictionPayload | null;
  scanRecord?: ScanRecord | null;
  message: string;
}

export interface UserProfile {
  name: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  role: "Admin" | "Moderator" | "Standard";
  scanCount: number;
  avatar: string;
  joinedDate: string;
  achievements: string[];
}

export interface SystemNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  severity: "info" | "warning" | "error";
}

export interface AdminLog {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  ip: string;
  status: "Success" | "Failed";
}

interface AppContextType {
  user: UserProfile | null;
  authToken: string | null;
  currentView: ViewType;
  history: ScanRecord[];
  notifications: SystemNotification[];
  adminLogs: AdminLog[];
  scanStats: {
    totalScans: number;
    safeCount: number;
    bullyingCount: number;
    accuracy: number;
  };
  toasts: { id: string; message: string; type: "success" | "error" | "info" }[];
  setView: (view: ViewType) => void;
  showToast: (message: string, type?: "success" | "error" | "info") => void;
  removeToast: (id: string) => void;
  loginUser: (email: string, password: string) => Promise<boolean>;
  loginAdminUser: (
    email: string,
    password: string,
    onError?: (message: string) => void
  ) => Promise<boolean>;
  adminForgotPassword: (
    email: string,
    onError?: (message: string) => void
  ) => Promise<boolean>;
  adminVerifyResetOtp: (
    email: string,
    otp: string,
    onError?: (message: string) => void
  ) => Promise<boolean>;
  adminResetPassword: (
    email: string,
    password: string,
    confirmPassword: string,
    onError?: (message: string) => void
  ) => Promise<boolean>;
  logoutUser: () => void;
  registerUser: (
    name: string,
    email: string,
    password: string,
    agreeTerms: boolean
  ) => Promise<boolean>;
  verifyRegisterOtp: (email: string, otp: string) => Promise<boolean>;
  forgotPassword: (email: string) => Promise<boolean>;
  verifyResetOtp: (email: string, otp: string) => Promise<boolean>;
  resetUserPassword: (
    email: string,
    password: string,
    confirmPassword: string
  ) => Promise<boolean>;
  analyzeText: (
    text: string,
    language: "English" | "Hindi" | "Hinglish"
  ) => Promise<ScanRecord | null>;
  extractOcrText: (
    file: File,
    language?: "Auto" | "English" | "Hindi" | "Hinglish"
  ) => Promise<OcrExtractionResult | null>;
  deleteHistoryRecord: (id: string) => void;
  clearHistory: () => void;
  markNotificationRead: (id: string) => void;
  addAdminLog: (action: string) => void;
  fetchAdminDashboard: () => Promise<AdminDashboardData | null>;
  fetchAdminUsers: (params?: {
    page?: number;
    pageSize?: number;
    search?: string;
    role?: string;
    status?: string;
  }) => Promise<AdminUsersPageData | null>;
  fetchAdminUserDetail: (userId: string) => Promise<AdminUserDetailData | null>;
  updateAdminUserRole: (
    userId: string,
    role: "user" | "moderator"
  ) => Promise<AdminUserSummary | null>;
  updateAdminUserStatus: (
    userId: string,
    isActive: boolean
  ) => Promise<AdminUserSummary | null>;
  fetchAdminReports: (params?: {
    range?: string;
    startDate?: string;
    endDate?: string;
  }) => Promise<AdminReportsData | null>;
  updateUserProfile: (profileData: Partial<UserProfile>) => Promise<boolean>;
  deleteUserAccount: () => Promise<boolean>;
}

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  role: string;
  verified: boolean;
  isActive: boolean;
  joinedDate: string;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface AdminDashboardData {
  user: BackendUser;
  stats: {
    totalUsers: number;
    verifiedUsers: number;
    activeUsers: number;
    inactiveUsers: number;
    totalTextAnalyses: number;
    totalOcrAnalyses: number;
    totalAnalyses: number;
    hasServerAnalysisRecords: boolean;
    usersByRole: {
      admin: number;
      moderator: number;
      user: number;
    };
    pendingRegistrations: number;
    activePasswordResets: number;
  };
  recentRegistrations: AdminUserSummary[];
  auditLogs: AdminLog[];
}

export interface AdminUsersPageData {
  users: AdminUserSummary[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export interface AdminUserDetailData {
  user: AdminUserSummary & {
    phone: string;
    dateOfBirth: string;
    hasAvatar: boolean;
  };
  activity: {
    totalLogins: number;
    failedAdminAttempts: number;
    hasPendingPasswordReset: boolean;
    textAnalysesCount: number;
    ocrAnalysesCount: number;
  };
  recentLogs: AdminLog[];
}

export interface AdminReportsData {
  filters: {
    range: string;
    startDate: string | null;
    endDate: string | null;
  };
  analysisStats: {
    totalAnalyses: number;
    textAnalyses: number;
    ocrAnalyses: number;
    bullyingCount: number;
    safeCount: number;
    bySeverity: Record<string, number>;
    byCategory: Record<string, number>;
    byLanguage: Record<string, number>;
    dailyTrend: {
      date: string;
      text: number;
      ocr: number;
      bullying: number;
      safe: number;
    }[];
    hasServerRecords: boolean;
  };
  userActivitySummary: {
    totalRegisteredUsers: number;
    newRegistrationsInPeriod: number;
    verifiedUsers: number;
    activeUsers: number;
    inactiveUsers: number;
    usersByRole: {
      admin: number;
      moderator: number;
      user: number;
    };
    activeUsersInPeriod: number;
    loginsInPeriod: number;
    adminLoginsInPeriod: number;
    failedAdminAttemptsInPeriod: number;
    roleChangesInPeriod: number;
    statusChangesInPeriod: number;
    registrationTrend: { date: string; count: number }[];
  };
  auditLogs: AdminLog[];
}

export const AUTHORIZED_ADMIN_EMAIL = "meera.ldrp.7@gmail.com";

export const isAuthorizedAdminUser = (
  user: Pick<UserProfile, "email" | "role"> | null | undefined
): boolean =>
  Boolean(
    user &&
      user.role === "Admin" &&
      user.email.trim().toLowerCase() === AUTHORIZED_ADMIN_EMAIL
  );

const BACKEND_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

const API_BASE_URL = `${BACKEND_BASE_URL}/api/auth`;
const ADMIN_API_BASE_URL = `${BACKEND_BASE_URL}/api/admin`;
const DETECTION_API_BASE_URL = `${BACKEND_BASE_URL}/api/detection`;

const DASHBOARD_VIEWS: ViewType[] = [
  "dashboard",
  "detection",
  "ocr",
  "history",
  "reports",
  "profile",
  "settings",
  "admin",
];

interface BackendUser {
  id?: string;
  name: string;
  email: string;
  phone?: string;
  dateOfBirth?: string;
  role?: string;
  avatar?: string;
  joinedDate?: string;
}

const mapBackendUserToProfile = (
  backendUser: BackendUser,
  prev?: UserProfile | null
): UserProfile => {
  const email = backendUser.email || prev?.email || "";
  const normalizedEmail = email.trim().toLowerCase();
  const rawRole = backendUser.role?.trim().toLowerCase();

  let mappedRole: UserProfile["role"] = "Standard";
  if (rawRole === "admin" && normalizedEmail === AUTHORIZED_ADMIN_EMAIL) {
    mappedRole = "Admin";
  } else if (rawRole === "moderator") {
    mappedRole = "Moderator";
  }

  return {
    name: backendUser.name || prev?.name || "",
    email,
    phone: backendUser.phone ?? "",
    dateOfBirth: backendUser.dateOfBirth ?? "",
    role: mappedRole,
    scanCount: prev?.scanCount ?? 0,
    avatar: backendUser.avatar ?? "",
    joinedDate:
      backendUser.joinedDate ||
      prev?.joinedDate ||
      new Date().toISOString().split("T")[0],
    achievements: prev?.achievements ?? [],
  };
};

const AppContext = createContext<AppContextType | undefined>(undefined);

const initialHistory: ScanRecord[] = [
  {
    id: "SCN-101",
    timestamp: "2026-07-17 14:32",
    content: "Hey, you are incredibly fat and ugly, you should delete your account.",
    type: "text",
    isBullying: true,
    confidence: 96,
    toxicityScore: 92,
    severity: "High",
    category: "Harassment",
    emotion: "Sadness",
    language: "English",
    flaggedWords: ["fat", "ugly", "delete your account"],
    explanation: "The content contains body-shaming terminology and encourages account self-deletion, violating platform guidelines on direct harassment.",
    safeRewrite: "I strongly disagree with your style and think you should post different content.",
  },
  {
    id: "SCN-102",
    timestamp: "2026-07-17 12:15",
    content: "This is a great product representation, can't wait for the production release!",
    type: "text",
    isBullying: false,
    confidence: 99,
    toxicityScore: 2,
    severity: "Low",
    category: "Safe",
    emotion: "Neutral",
    language: "English",
    flaggedWords: [],
    explanation: "This comment is safe and constructive with positive sentiment.",
    safeRewrite: "",
  },
  {
    id: "SCN-103",
    timestamp: "2026-07-16 18:44",
    content: "Screen shot from chat: Tu bahut bada bewakoof hai, tujhe kuch nahi pata.",
    type: "ocr",
    ocrImageName: "discord_flame_war.png",
    ocrConfidence: 94,
    isBullying: true,
    confidence: 89,
    toxicityScore: 81,
    severity: "Medium",
    category: "Insult",
    emotion: "Anger",
    language: "Hinglish",
    flaggedWords: ["bewakoof", "kuch nahi pata"],
    explanation: "The OCR text contains Hinglish insults ('bewakoof' translating to idiot) directed at another user's capabilities.",
    safeRewrite: "Mujhe lagta hai aap is vishay ke baare me thoda kam jaante hain.",
  },
  {
    id: "SCN-104",
    timestamp: "2026-07-16 11:20",
    content: "Agar tumne firse mere posts par comment kiya, to tumhare liye achha nahi hoga. Mai tumhara address jaanta hu.",
    type: "text",
    isBullying: true,
    confidence: 97,
    toxicityScore: 95,
    severity: "Extreme",
    category: "Threat",
    emotion: "Fear",
    language: "Hindi",
    flaggedWords: ["achha nahi hoga", "address jaanta hu"],
    explanation: "The text contains a direct personal threat ('achha nahi hoga') and claims knowledge of physical location ('address jaanta hu') to intimidate.",
    safeRewrite: "Kripya mere posts par aage se comment na karein.",
  },
  {
    id: "SCN-105",
    timestamp: "2026-07-15 15:10",
    content: "Oh brilliant! Another delay. You guys are absolute geniuses. 🙄",
    type: "text",
    isBullying: true,
    confidence: 76,
    toxicityScore: 68,
    severity: "Low",
    category: "Insult",
    emotion: "Anger",
    language: "English",
    flaggedWords: ["absolute geniuses"],
    explanation: "The comment contains sarcasm (detected from tone, emoji, and semantic structure) meant to insult the developers' competency.",
    safeRewrite: "I am disappointed with the delay and hope for updates soon.",
  },
  {
    id: "SCN-106",
    timestamp: "2026-07-15 09:30",
    content: "Shut up, you brainless cow. Nobody wants to hear your opinion on this forum.",
    type: "text",
    isBullying: true,
    confidence: 95,
    toxicityScore: 89,
    severity: "High",
    category: "Harassment",
    emotion: "Anger",
    language: "English",
    flaggedWords: ["Shut up", "brainless cow", "Nobody wants to hear"],
    explanation: "Direct aggressive harassment featuring animal comparisons and verbal abuse.",
    safeRewrite: "I disagree with your opinion on this forum.",
  }
];

const initialNotifications: SystemNotification[] = [
  {
    id: "notif-1",
    title: "High Risk Alert",
    message: "A threat detection with 97% confidence was logged on IP 192.168.1.45.",
    time: "10 mins ago",
    read: false,
    severity: "error",
  },
  {
    id: "notif-2",
    title: "API Limit Reached",
    message: "Your developer API sandbox has reached 80% of its monthly free tier scans.",
    time: "2 hours ago",
    read: false,
    severity: "warning",
  },
  {
    id: "notif-3",
    title: "Model Update",
    message: "ToxicLens BERT-v4 NLP engine was successfully updated to active production.",
    time: "1 day ago",
    read: true,
    severity: "info",
  }
];

const initialAdminLogs: AdminLog[] = [
  { id: "LOG-01", timestamp: "2026-07-18 01:45", user: "alex@toxiclens.ai", action: "User Session Login", ip: "192.168.1.12", status: "Success" },
  { id: "LOG-02", timestamp: "2026-07-17 23:10", user: "system@toxiclens.ai", action: "Active Weights Reloaded", ip: "127.0.0.1", status: "Success" },
  { id: "LOG-03", timestamp: "2026-07-17 19:40", user: "dev_api@instagram.com", action: "API Query Outflow", ip: "34.205.18.99", status: "Success" },
  { id: "LOG-04", timestamp: "2026-07-17 15:30", user: "attacker@proxy.net", action: "Admin Panel Injection Attempt", ip: "185.190.140.2", status: "Failed" }
];

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {

  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem("user");
    const savedToken = localStorage.getItem("authToken");
    if (!saved || !savedToken) return null;
    try {
      return JSON.parse(saved) as UserProfile;
    } catch {
      localStorage.removeItem("user");
      return null;
    }
  });

  const [authToken, setAuthToken] = useState<string | null>(() =>
    localStorage.getItem("authToken")
  );

  // Restore dashboard view when authenticated, otherwise start from Landing Page.
  const [currentView, setView] = useState<ViewType>(() => {
    const savedToken = localStorage.getItem("authToken");
    const savedUser = localStorage.getItem("user");
    const savedView = localStorage.getItem("currentView") as ViewType | null;
    if (
      savedToken &&
      savedUser &&
      savedView &&
      DASHBOARD_VIEWS.includes(savedView)
    ) {
      if (savedView === "admin") {
        try {
          const parsed = JSON.parse(savedUser) as UserProfile;
          return isAuthorizedAdminUser(parsed) ? "admin" : "dashboard";
        } catch {
          return "landing";
        }
      }
      return savedView;
    }
    return "landing";
  });

  const [history, setHistory] = useState<ScanRecord[]>(() => {
    const saved = localStorage.getItem("history");
    return saved ? JSON.parse(saved) : initialHistory;
  });

  const [notifications, setNotifications] = useState<SystemNotification[]>(initialNotifications);
  const [adminLogs, setAdminLogs] = useState<AdminLog[]>(initialAdminLogs);
  const [toasts, setToasts] = useState<{ id: string; message: string; type: "success" | "error" | "info" }[]>([]);

  useEffect(() => {
    localStorage.setItem("currentView", currentView);
  }, [currentView]);

  // Keep profile text locally, but do not duplicate the Base64 avatar in localStorage.
  // The avatar is fetched from MongoDB whenever the authenticated session starts.
  useEffect(() => {
    if (user) {
      const { avatar: _avatar, ...userWithoutAvatar } = user;
      localStorage.setItem(
        "user",
        JSON.stringify({ ...userWithoutAvatar, avatar: "" })
      );
    } else {
      localStorage.removeItem("user");
    }
  }, [user]);

  useEffect(() => {
    localStorage.setItem("history", JSON.stringify(history));
  }, [history]);

  const totalScans = history.length;
  const accuracy = totalScans > 0 ? Math.round(((totalScans - 1) / totalScans) * 100) : 98;

  const scanStats = {
    totalScans: (user?.scanCount || 0) + totalScans - initialHistory.length,
    safeCount: Math.round(((user?.scanCount || 0) + totalScans) * 0.82),
    bullyingCount: Math.round(((user?.scanCount || 0) + totalScans) * 0.18),
    accuracy: accuracy
  };

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => removeToast(id), 4000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const authRequest = async (
    endpoint: string,
    payload: Record<string, unknown>
  ): Promise<{ ok: boolean; data: Record<string, unknown> }> => {
    try {
      const res = await fetch(`${API_BASE_URL}/${endpoint}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      return { ok: res.ok, data };
    } catch {
      return {
        ok: false,
        data: { message: "Unable to reach authentication server" },
      };
    }
  };

  const loginUser = async (
    email: string,
    password: string
  ): Promise<boolean> => {
    const { ok, data } = await authRequest("login", { email, password });

    if (!ok || !data.token || !data.user) {
      showToast(
        (data.message as string) || "Login failed",
        "error"
      );
      return false;
    }

    const backendUser = data.user as BackendUser;
    const token = String(data.token);
    let mappedUser = mapBackendUserToProfile(backendUser);
    let targetView: ViewType = "dashboard";

    // After authentication, verify authorized Admin email and role with the backend.
    if (isAuthorizedAdminUser(mappedUser)) {
      try {
        const verifyRes = await fetch(`${ADMIN_API_BASE_URL}/verify/`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        const verifyData = (await verifyRes.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (verifyRes.ok && verifyData.user) {
          const verifiedProfile = mapBackendUserToProfile(
            verifyData.user as BackendUser
          );
          if (isAuthorizedAdminUser(verifiedProfile)) {
            mappedUser = verifiedProfile;
            targetView = "admin";
          } else {
            mappedUser = { ...mappedUser, role: "Standard" };
          }
        } else {
          mappedUser = { ...mappedUser, role: "Standard" };
        }
      } catch {
        mappedUser = { ...mappedUser, role: "Standard" };
      }
    }

    localStorage.setItem("authToken", token);
    setAuthToken(token);
    setUser(mappedUser);
    setView(targetView);
    showToast((data.message as string) || "Login successful", "success");
    addAdminLog("User Session Login");
    return true;
  };

  const loginAdminUser = async (
    email: string,
    password: string,
    onError?: (message: string) => void
  ): Promise<boolean> => {
    const normalizedEmail = email.trim().toLowerCase();
    const reportError = (msg: string) => {
      showToast(msg, "error");
      onError?.(msg);
    };

    let loginRes: Response;
    let loginData: Record<string, unknown> = {};
    try {
      loginRes = await fetch(`${ADMIN_API_BASE_URL}/login/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      loginData = (await loginRes.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
    } catch {
      reportError("Unable to reach authentication server");
      return false;
    }

    if (!loginRes.ok || !loginData.token || !loginData.user) {
      reportError((loginData.message as string) || "Admin login failed");
      return false;
    }

    const backendUser = loginData.user as BackendUser;
    const token = String(loginData.token);
    const returnedEmail = (backendUser.email || "").trim().toLowerCase();
    const returnedRole = (backendUser.role || "").trim().toLowerCase();
    const mappedUser = mapBackendUserToProfile(backendUser);

    if (
      normalizedEmail !== AUTHORIZED_ADMIN_EMAIL ||
      returnedEmail !== AUTHORIZED_ADMIN_EMAIL ||
      returnedRole !== "admin" ||
      !isAuthorizedAdminUser(mappedUser)
    ) {
      reportError(
        "Admin access denied. Only the authorized administrator can log in."
      );
      return false;
    }

    let verifyRes: Response;
    let verifyData: Record<string, unknown> = {};
    try {
      verifyRes = await fetch(`${ADMIN_API_BASE_URL}/verify/`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      verifyData = (await verifyRes.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
    } catch {
      reportError("Unable to reach authentication server");
      return false;
    }

    if (!verifyRes.ok || !verifyData.user) {
      reportError(
        (verifyData.message as string) || "Admin verification failed"
      );
      return false;
    }

    const verifiedBackendUser = verifyData.user as BackendUser;
    const verifiedEmail = (verifiedBackendUser.email || "").trim().toLowerCase();
    const verifiedRole = (verifiedBackendUser.role || "").trim().toLowerCase();
    const verifiedProfile = mapBackendUserToProfile(verifiedBackendUser);

    if (
      verifiedEmail !== AUTHORIZED_ADMIN_EMAIL ||
      verifiedRole !== "admin" ||
      !isAuthorizedAdminUser(verifiedProfile)
    ) {
      reportError(
        "Admin access denied. Only the authorized administrator can access the dashboard."
      );
      return false;
    }

    localStorage.setItem("authToken", token);
    setAuthToken(token);
    setUser(verifiedProfile);
    setView("admin");
    showToast((loginData.message as string) || "Login successful", "success");
    addAdminLog("Admin Session Login");
    return true;
  };

  const adminPostRequest = async (
    endpoint: string,
    payload: Record<string, unknown>
  ): Promise<{ ok: boolean; data: Record<string, unknown> }> => {
    try {
      const res = await fetch(`${ADMIN_API_BASE_URL}/${endpoint}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      return { ok: res.ok, data };
    } catch {
      return {
        ok: false,
        data: { message: "Unable to reach authentication server" },
      };
    }
  };

  const adminForgotPassword = async (
    email: string,
    onError?: (message: string) => void
  ): Promise<boolean> => {
    const normalizedEmail = email.trim().toLowerCase();
    const { ok, data } = await adminPostRequest("forgot-password", { email });

    if (!ok || normalizedEmail !== AUTHORIZED_ADMIN_EMAIL) {
      const msg =
        (data.message as string) || "Unable to send admin password reset OTP";
      showToast(msg, "error");
      onError?.(msg);
      return false;
    }

    showToast(
      (data.message as string) || "Admin password reset OTP sent successfully",
      "info"
    );
    return true;
  };

  const adminVerifyResetOtp = async (
    email: string,
    otp: string,
    onError?: (message: string) => void
  ): Promise<boolean> => {
    const normalizedEmail = email.trim().toLowerCase();
    const { ok, data } = await adminPostRequest("verify-reset-otp", {
      email,
      otp,
    });

    if (!ok || normalizedEmail !== AUTHORIZED_ADMIN_EMAIL) {
      const msg = (data.message as string) || "OTP verification failed";
      showToast(msg, "error");
      onError?.(msg);
      return false;
    }

    showToast(
      (data.message as string) || "OTP verified successfully",
      "success"
    );
    return true;
  };

  const adminResetPassword = async (
    email: string,
    password: string,
    confirmPassword: string,
    onError?: (message: string) => void
  ): Promise<boolean> => {
    const normalizedEmail = email.trim().toLowerCase();
    const { ok, data } = await adminPostRequest("reset-password", {
      email,
      password,
      confirmPassword,
    });

    if (!ok || normalizedEmail !== AUTHORIZED_ADMIN_EMAIL) {
      const msg = (data.message as string) || "Admin password reset failed";
      showToast(msg, "error");
      onError?.(msg);
      return false;
    }

    localStorage.removeItem("authToken");
    localStorage.removeItem("user");
    localStorage.removeItem("currentView");
    setAuthToken(null);
    setUser(null);

    showToast(
      (data.message as string) || "Admin password reset successful",
      "success"
    );
    setView("admin-login");
    return true;
  };

  const logoutUser = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("user");
    localStorage.removeItem("currentView");
    setAuthToken(null);
    setUser(null);
    setView("landing");
    showToast("Logged out successfully.", "info");
    addAdminLog("User Session Logout");
  };

  const registerUser = async (
    name: string,
    email: string,
    password: string,
    agreeTerms: boolean
  ): Promise<boolean> => {
    const { ok, data } = await authRequest("register", {
      name,
      email,
      password,
      agreeTerms,
    });

    if (!ok) {
      showToast(
        (data.message as string) || "Registration failed",
        "error"
      );
      return false;
    }

    showToast(
      (data.message as string) || "Registration OTP sent successfully",
      "info"
    );
    return true;
  };

  const verifyRegisterOtp = async (
    email: string,
    otp: string
  ): Promise<boolean> => {
    const { ok, data } = await authRequest("verify-register-otp", {
      email,
      otp,
    });

    if (!ok) {
      showToast(
        (data.message as string) || "OTP verification failed",
        "error"
      );
      return false;
    }

    showToast(
      (data.message as string) || "Email verified and registration successful",
      "success"
    );
    return true;
  };

  const forgotPassword = async (email: string): Promise<boolean> => {
    const { ok, data } = await authRequest("forgot-password", { email });

    if (!ok) {
      showToast(
        (data.message as string) || "Unable to send password reset OTP",
        "error"
      );
      return false;
    }

    showToast(
      (data.message as string) || "Password reset OTP sent successfully",
      "info"
    );
    return true;
  };

  const verifyResetOtp = async (
    email: string,
    otp: string
  ): Promise<boolean> => {
    const { ok, data } = await authRequest("verify-reset-otp", { email, otp });

    if (!ok) {
      showToast(
        (data.message as string) || "OTP verification failed",
        "error"
      );
      return false;
    }

    showToast(
      (data.message as string) || "OTP verified successfully",
      "success"
    );
    return true;
  };

  const resetUserPassword = async (
    email: string,
    password: string,
    confirmPassword: string
  ): Promise<boolean> => {
    const { ok, data } = await authRequest("reset-password", {
      email,
      password,
      confirmPassword,
    });

    if (!ok) {
      showToast(
        (data.message as string) || "Password reset failed",
        "error"
      );
      return false;
    }

    localStorage.removeItem("authToken");
    localStorage.removeItem("user");
    localStorage.removeItem("currentView");
    setAuthToken(null);
    setUser(null);

    showToast(
      (data.message as string) || "Password reset successful",
      "success"
    );
    setView("login");
    return true;
  };

  const addAdminLog = (action: string) => {
    const newLog: AdminLog = {
      id: "LOG-" + Math.floor(Math.random() * 1000),
      timestamp: new Date().toISOString().replace("T", " ").substring(0, 16),
      user: user?.email || "anonymous",
      action,
      ip: "192.168.1.12",
      status: "Success",
    };
    setAdminLogs((prev) => [newLog, ...prev]);
  };

  const deleteHistoryRecord = (id: string) => {
    setHistory((prev) => prev.filter((r) => r.id !== id));
    showToast("Scan record deleted.", "info");
  };

  const clearHistory = () => {
    setHistory([]);
    showToast("Scan history cleared successfully.", "success");
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  };

  // Load the authenticated user's latest profile from the backend.
  useEffect(() => {
    if (!authToken) return;

    let isActive = true;

    const fetchProfile = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/profile/`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        });

        const data = (await res.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;

        if (!res.ok || !data.user || !isActive) {
          if (
            (res.status === 401 || res.status === 403 || res.status === 404) &&
            isActive
          ) {
            localStorage.removeItem("authToken");
            localStorage.removeItem("user");
            localStorage.removeItem("currentView");
            setAuthToken(null);
            setUser(null);
          }
          return;
        }

        const backendUser = data.user as BackendUser;
        const mappedUser = mapBackendUserToProfile(backendUser);

        setUser((prev) => mapBackendUserToProfile(backendUser, prev));
        if (!isAuthorizedAdminUser(mappedUser)) {
          setView((prevView) =>
            prevView === "admin" ? "dashboard" : prevView
          );
        }
      } catch (error) {
        console.error("Profile fetch error:", error);
      }
    };

    fetchProfile();

    return () => {
      isActive = false;
    };
  }, [authToken]);

  const adminRequest = async (
    path: string,
    options: { method?: "GET" | "PATCH"; body?: Record<string, unknown> } = {}
  ): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> => {
    if (!authToken) {
      return {
        ok: false,
        status: 401,
        data: { message: "Authentication required" },
      };
    }

    try {
      const method = options.method || "GET";
      const headers: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
      };
      if (options.body) {
        headers["Content-Type"] = "application/json";
      }

      const res = await fetch(`${ADMIN_API_BASE_URL}/${path}`, {
        method,
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
      });

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;

      if (res.status === 401) {
        localStorage.removeItem("authToken");
        localStorage.removeItem("user");
        setAuthToken(null);
        setUser(null);
      } else if (res.status === 403) {
        if (!path.startsWith("users/")) {
          setUser((prev) => (prev ? { ...prev, role: "Standard" } : null));
        }
      }

      return { ok: res.ok, status: res.status, data };
    } catch {
      return {
        ok: false,
        status: 0,
        data: { message: "Unable to connect to server" },
      };
    }
  };

  const fetchAdminDashboard = async (): Promise<AdminDashboardData | null> => {
    const { ok, data } = await adminRequest("dashboard/");
    if (!ok || !data.user || !data.stats) {
      return null;
    }

    const verifiedProfile = mapBackendUserToProfile(data.user as BackendUser);
    if (!isAuthorizedAdminUser(verifiedProfile)) {
      return null;
    }

    setUser((prev) => mapBackendUserToProfile(data.user as BackendUser, prev));

    return {
      user: data.user as BackendUser,
      stats: data.stats as AdminDashboardData["stats"],
      recentRegistrations: (Array.isArray(data.recentRegistrations)
        ? data.recentRegistrations
        : []) as AdminUserSummary[],
      auditLogs: (Array.isArray(data.auditLogs)
        ? data.auditLogs
        : []) as AdminLog[],
    };
  };

  const fetchAdminUsers = async (
    params: {
      page?: number;
      pageSize?: number;
      search?: string;
      role?: string;
      status?: string;
    } = {}
  ): Promise<AdminUsersPageData | null> => {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    if (params.search?.trim()) query.set("search", params.search.trim());
    if (params.role && params.role !== "all") query.set("role", params.role);
    if (params.status && params.status !== "all") {
      query.set("status", params.status);
    }

    const qs = query.toString();
    const { ok, data } = await adminRequest(`users/${qs ? `?${qs}` : ""}`);
    if (!ok || !Array.isArray(data.users) || !data.pagination) {
      return null;
    }

    return {
      users: data.users as AdminUserSummary[],
      pagination: data.pagination as AdminUsersPageData["pagination"],
    };
  };

  const fetchAdminUserDetail = async (
    userId: string
  ): Promise<AdminUserDetailData | null> => {
    const { ok, data } = await adminRequest(`users/${userId}/`);
    if (!ok || !data.user || !data.activity) {
      showToast((data.message as string) || "Unable to fetch user details", "error");
      return null;
    }

    return {
      user: data.user as AdminUserDetailData["user"],
      activity: data.activity as AdminUserDetailData["activity"],
      recentLogs: (Array.isArray(data.recentLogs)
        ? data.recentLogs
        : []) as AdminLog[],
    };
  };

  const updateAdminUserRole = async (
    userId: string,
    role: "user" | "moderator"
  ): Promise<AdminUserSummary | null> => {
    const { ok, data } = await adminRequest(`users/${userId}/role/`, {
      method: "PATCH",
      body: { role },
    });

    if (!ok || !data.user) {
      showToast((data.message as string) || "Unable to update user role", "error");
      return null;
    }

    showToast((data.message as string) || "User role updated", "success");
    return data.user as AdminUserSummary;
  };

  const updateAdminUserStatus = async (
    userId: string,
    isActive: boolean
  ): Promise<AdminUserSummary | null> => {
    const { ok, data } = await adminRequest(`users/${userId}/status/`, {
      method: "PATCH",
      body: { isActive },
    });

    if (!ok || !data.user) {
      showToast((data.message as string) || "Unable to update account status", "error");
      return null;
    }

    showToast((data.message as string) || "Account status updated", "success");
    return data.user as AdminUserSummary;
  };

  const fetchAdminReports = async (
    params: {
      range?: string;
      startDate?: string;
      endDate?: string;
    } = {}
  ): Promise<AdminReportsData | null> => {
    const query = new URLSearchParams();
    if (params.startDate) query.set("startDate", params.startDate);
    if (params.endDate) query.set("endDate", params.endDate);
    if (!params.startDate && !params.endDate && params.range) {
      query.set("range", params.range);
    }

    const qs = query.toString();
    const { ok, data } = await adminRequest(`reports/${qs ? `?${qs}` : ""}`);
    if (!ok || !data.analysisStats || !data.userActivitySummary) {
      showToast((data.message as string) || "Unable to load reports", "error");
      return null;
    }

    return {
      filters: data.filters as AdminReportsData["filters"],
      analysisStats: data.analysisStats as AdminReportsData["analysisStats"],
      userActivitySummary:
        data.userActivitySummary as AdminReportsData["userActivitySummary"],
      auditLogs: (Array.isArray(data.auditLogs)
        ? data.auditLogs
        : []) as AdminLog[],
    };
  };

  const updateUserProfile = async (
    profileData: Partial<UserProfile>
  ): Promise<boolean> => {
    if (!authToken) {
      showToast("Please login again.", "error");
      return false;
    }

    try {
      const payload: Record<string, unknown> = {
        name: profileData.name,
        phone: profileData.phone,
        avatar: profileData.avatar,
        dateOfBirth: profileData.dateOfBirth,
      };
      if (profileData.email !== undefined) {
        payload.email = profileData.email;
      }

      const res = await fetch(`${API_BASE_URL}/profile/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;

      if (!res.ok || !data.user) {
        if (res.status === 401) {
          localStorage.removeItem("authToken");
          localStorage.removeItem("user");
          setAuthToken(null);
          setUser(null);
        }
        showToast(
          (data.message as string) || "Unable to update profile.",
          "error"
        );
        return false;
      }

      const backendUser = data.user as BackendUser;

      setUser((prev) => mapBackendUserToProfile(backendUser, prev));

      showToast(
        (data.message as string) || "Profile updated successfully!",
        "success"
      );
      return true;
    } catch (error) {
      console.error("Profile update error:", error);
      showToast("Unable to connect to server.", "error");
      return false;
    }
  };

  const deleteUserAccount = async (): Promise<boolean> => {
    if (!authToken) {
      showToast("Please login again.", "error");
      return false;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/delete-account/`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;

      if (!res.ok) {
        if (res.status === 401 || res.status === 404) {
          localStorage.removeItem("authToken");
          localStorage.removeItem("user");
          localStorage.removeItem("currentView");
          setAuthToken(null);
          setUser(null);
          setView("login");
        }
        showToast(
          (data.message as string) || "Unable to delete account.",
          "error"
        );
        return false;
      }

      localStorage.removeItem("authToken");
      localStorage.removeItem("user");
      localStorage.removeItem("currentView");
      localStorage.removeItem("history");
      localStorage.removeItem("toxiclens_default_lang");
      setAuthToken(null);
      setUser(null);
      setHistory(initialHistory);
      setView("login");
      showToast(
        (data.message as string) || "Account deleted permanently.",
        "success"
      );
      return true;
    } catch (error) {
      console.error("Account deletion error:", error);
      showToast("Unable to connect to server.", "error");
      return false;
    }
  };

  const resolveLanguage = (
    rawLanguage: unknown,
    fallback: "English" | "Hindi" | "Hinglish" = "English"
  ): "English" | "Hindi" | "Hinglish" => {
    if (
      rawLanguage === "English" ||
      rawLanguage === "Hindi" ||
      rawLanguage === "Hinglish"
    ) {
      return rawLanguage;
    }
    return fallback;
  };

  const buildPredictionAndScanRecord = (params: {
    type: "text" | "ocr";
    fallbackText: string;
    fallbackLanguage: "English" | "Hindi" | "Hinglish";
    data: Record<string, unknown>;
    rawPred: Record<string, unknown>;
    ocrImageName?: string;
    ocrConfidence?: number | null;
  }): { prediction: ToxicityPredictionPayload; scanRecord: ScanRecord } => {
    const pred = params.rawPred as Partial<ToxicityPredictionPayload>;
    const isToxic = Boolean(pred.isToxic ?? pred.isBullying);
    const validSeverities: ScanRecord["severity"][] = [
      "Low",
      "Medium",
      "High",
      "Extreme",
    ];
    const severity: ScanRecord["severity"] =
      pred.severity && validSeverities.includes(pred.severity)
        ? pred.severity
        : "Low";

    const confidence = Number((Number(pred.confidence) || 0).toFixed(1));
    const toxicityScore = Number((Number(pred.toxicityScore) || 0).toFixed(1));
    const category = pred.category || (isToxic ? "Harassment" : "Non-Toxic");
    const categories = Array.isArray(pred.categories) ? pred.categories : [];
    const labelScores =
      pred.labelScores && typeof pred.labelScores === "object"
        ? pred.labelScores
        : undefined;
    const explanation = pred.explanation || "";
    const resolvedLanguage = resolveLanguage(
      params.data.language,
      params.fallbackLanguage
    );

    const prediction: ToxicityPredictionPayload = {
      isToxic,
      isBullying: isToxic,
      toxicityScore,
      confidence,
      severity,
      category,
      categories,
      labelScores,
      explanation,
      modelName: pred.modelName,
    };

    const scanRecord: ScanRecord = {
      id: `SCN-${Date.now().toString(36).toUpperCase()}`,
      timestamp: new Date().toISOString().replace("T", " ").substring(0, 16),
      content:
        typeof params.data.originalText === "string"
          ? params.data.originalText
          : params.fallbackText,
      type: params.type,
      isBullying: isToxic,
      confidence,
      toxicityScore,
      severity,
      category,
      categories,
      labelScores,
      modelName: pred.modelName,
      language: resolvedLanguage,
      flaggedWords: [],
      explanation,
      safeRewrite: "",
      ...(params.type === "ocr"
        ? {
            ocrImageName: params.ocrImageName,
            ocrConfidence:
              typeof params.ocrConfidence === "number"
                ? params.ocrConfidence
                : undefined,
          }
        : {}),
    };

    return { prediction, scanRecord };
  };

  // Real backend NLP preprocessing + AI/ML toxicity classification
  const analyzeText = async (
    text: string,
    language: "English" | "Hindi" | "Hinglish"
  ): Promise<ScanRecord | null> => {
    if (!authToken) {
      showToast("Please log in again to analyze text.", "error");
      return null;
    }

    if (!text.trim()) {
      showToast("Please enter some text to analyze.", "error");
      return null;
    }

    try {
      const res = await fetch(`${DETECTION_API_BASE_URL}/analyze/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          text,
          language,
          sourceType: "text",
        }),
      });

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;

      if (res.status === 401) {
        localStorage.removeItem("authToken");
        localStorage.removeItem("user");
        setAuthToken(null);
        setUser(null);
        showToast(
          (data.message as string) || "Session expired. Please log in again.",
          "error"
        );
        return null;
      }

      if (!res.ok || !data.prediction || typeof data.prediction !== "object") {
        showToast(
          (data.message as string) || "Unable to analyze text right now.",
          "error"
        );
        return null;
      }

      const { prediction, scanRecord: newScan } = buildPredictionAndScanRecord({
        type: "text",
        fallbackText: text,
        fallbackLanguage: language,
        data,
        rawPred: data.prediction as Record<string, unknown>,
      });

      setHistory((prev) => [newScan, ...prev]);

      if (user) {
        setUser((prev) =>
          prev ? { ...prev, scanCount: prev.scanCount + 1 } : null
        );
      }

      if (prediction.isToxic) {
        showToast("Toxicity detected by ToxicLens AI.", "error");
        addAdminLog("Toxic Comment Detected");
      } else {
        showToast("Comment analyzed: Non-Toxic.", "success");
      }

      return newScan;
    } catch {
      showToast("Unable to connect to the detection server.", "error");
      return null;
    }
  };

  const extractOcrText = async (
    file: File,
    language: "Auto" | "English" | "Hindi" | "Hinglish" = "Auto"
  ): Promise<OcrExtractionResult | null> => {
    if (!authToken) {
      showToast("Please log in again to analyze screenshots.", "error");
      return null;
    }

    const formData = new FormData();
    formData.append("image", file);
    if (language && language !== "Auto") {
      formData.append("language", language);
    }

    try {
      const res = await fetch(`${DETECTION_API_BASE_URL}/ocr/`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
        body: formData,
      });

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;

      if (res.status === 401) {
        localStorage.removeItem("authToken");
        localStorage.removeItem("user");
        setAuthToken(null);
        setUser(null);
        showToast(
          (data.message as string) || "Session expired. Please log in again.",
          "error"
        );
        return null;
      }

      if (!res.ok) {
        showToast(
          (data.message as string) || "Unable to extract and analyze screenshot.",
          "error"
        );
        return null;
      }

      const imageName =
        typeof data.imageName === "string" ? data.imageName : file.name;
      const ocrConfidence =
        typeof data.ocrConfidence === "number" ? data.ocrConfidence : null;
      const hasText = Boolean(data.hasText);
      const extractedText =
        typeof data.extractedText === "string" ? data.extractedText : "";

      let prediction: ToxicityPredictionPayload | null = null;
      let scanRecord: ScanRecord | null = null;

      if (hasText && extractedText.trim()) {
        if (!data.prediction || typeof data.prediction !== "object") {
          showToast(
            (data.message as string) ||
              "OCR succeeded, but toxicity prediction was unavailable.",
            "error"
          );
          return null;
        }

        const built = buildPredictionAndScanRecord({
          type: "ocr",
          fallbackText: extractedText,
          fallbackLanguage:
            language !== "Auto" ? language : "English",
          data,
          rawPred: data.prediction as Record<string, unknown>,
          ocrImageName: imageName,
          ocrConfidence,
        });
        prediction = built.prediction;
        scanRecord = built.scanRecord;

        setHistory((prev) => [scanRecord!, ...prev]);
        if (user) {
          setUser((prev) =>
            prev ? { ...prev, scanCount: prev.scanCount + 1 } : null
          );
        }

        if (prediction.isToxic) {
          showToast("Toxicity detected in extracted screenshot text.", "error");
          addAdminLog("Toxic OCR Content Detected");
        } else {
          showToast("Screenshot analyzed: Non-Toxic.", "success");
        }
      } else {
        showToast("No readable text found in the uploaded image.", "info");
      }

      const result: OcrExtractionResult = {
        imageName,
        imageFormat:
          typeof data.imageFormat === "string" ? data.imageFormat : "",
        width: typeof data.width === "number" ? data.width : 0,
        height: typeof data.height === "number" ? data.height : 0,
        fileSizeBytes:
          typeof data.fileSizeBytes === "number"
            ? data.fileSizeBytes
            : file.size,
        hasText,
        extractedText,
        cleanedText:
          typeof data.cleanedText === "string" ? data.cleanedText : undefined,
        lines: Array.isArray(data.lines)
          ? (data.lines as { text: string; confidence: number }[])
          : [],
        lineCount: typeof data.lineCount === "number" ? data.lineCount : 0,
        ocrConfidence,
        ocrEngine: typeof data.ocrEngine === "string" ? data.ocrEngine : "",
        language:
          data.language === "English" ||
          data.language === "Hindi" ||
          data.language === "Hinglish"
            ? data.language
            : null,
        detectedLanguageHint:
          typeof data.detectedLanguageHint === "string"
            ? data.detectedLanguageHint
            : null,
        prediction,
        scanRecord,
        message: typeof data.message === "string" ? data.message : "",
      };

      return result;
    } catch {
      showToast("Unable to connect to the OCR detection server.", "error");
      return null;
    }
  };

  return (
    <AppContext.Provider
      value={{
        user,
        authToken,
        currentView,
        history,
        notifications,
        adminLogs,
        scanStats,
        toasts,
        setView,
        showToast,
        removeToast,
        loginUser,
        loginAdminUser,
        adminForgotPassword,
        adminVerifyResetOtp,
        adminResetPassword,
        logoutUser,
        registerUser,
        verifyRegisterOtp,
        forgotPassword,
        verifyResetOtp,
        resetUserPassword,
        analyzeText,
        extractOcrText,
        deleteHistoryRecord,
        clearHistory,
        markNotificationRead,
        addAdminLog,
        fetchAdminDashboard,
        fetchAdminUsers,
        fetchAdminUserDetail,
        updateAdminUserRole,
        updateAdminUserStatus,
        fetchAdminReports,
        updateUserProfile,
        deleteUserAccount,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};