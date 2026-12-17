
import React, { createContext, useCallback, useContext, useState, useEffect, useRef } from "react";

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
  isSaved?: boolean;
  savedAt?: string | null;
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

export interface HistoryPagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface HistorySummary {
  totalScans: number;
  safeCount: number;
  bullyingCount: number;
  textCount: number;
  ocrCount: number;
}

export interface HistoryPageData {
  records: ScanRecord[];
  pagination: HistoryPagination;
  summary: HistorySummary;
}

export interface UserReportSummary {
  type: "weekly" | "monthly";
  title: string;
  date: string;
  size: string;
  sizeBytes: number;
  recordCount: number;
  filename: string;
  desc: string;
}

export interface UserReportSnapshotItem {
  key: string;
  label: string;
  count: number;
  percentage: number;
  colorClass: string;
}

export interface UserReportLanguageItem {
  language: string;
  label: string;
  count: number;
  percentage: number;
}

export interface UserReportSchedule {
  enabled: boolean;
  email: string;
  frequency: "Daily" | "Weekly" | "Monthly";
  updatedAt: string | null;
  deliveryMode?: string;
}

export interface UserReportsData {
  generatedAt: string;
  summaries: UserReportSummary[];
  totalScans: number;
  bullyingCount: number;
  safeCount: number;
  textCount: number;
  ocrCount: number;
  bySeverity: Record<string, number>;
  toxicitySnapshot: UserReportSnapshotItem[];
  languageScans: UserReportLanguageItem[];
  schedule: UserReportSchedule;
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
  fetchDetectionHistory: (params?: {
    page?: number;
    pageSize?: number;
    search?: string;
    severity?: string;
    category?: string;
    language?: string;
    type?: string;
  }) => Promise<HistoryPageData | null>;
  deleteHistoryRecord: (id: string) => Promise<boolean>;
  toggleSaveHistoryRecord: (
    id: string,
    isSaved: boolean
  ) => Promise<ScanRecord | null>;
  clearHistory: () => Promise<boolean>;
  fetchUserReports: () => Promise<UserReportsData | null>;
  updateReportSchedule: (params: {
    enabled: boolean;
    email: string;
    frequency: "Daily" | "Weekly" | "Monthly";
  }) => Promise<UserReportSchedule | null>;
  downloadReportPdf: (
    reportType: "weekly" | "monthly",
    fallbackFilename?: string
  ) => Promise<boolean>;
  downloadDetectionPdf: (recordId: string) => Promise<boolean>;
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

  const [history, setHistory] = useState<ScanRecord[]>([]);
  const [historySummary, setHistorySummary] = useState<HistorySummary>({
    totalScans: 0,
    safeCount: 0,
    bullyingCount: 0,
    textCount: 0,
    ocrCount: 0,
  });

  const [notifications, setNotifications] = useState<SystemNotification[]>(initialNotifications);
  const [adminLogs, setAdminLogs] = useState<AdminLog[]>(initialAdminLogs);
  const [toasts, setToasts] = useState<{ id: string; message: string; type: "success" | "error" | "info" }[]>([]);
  const toastCounterRef = useRef(0);

  useEffect(() => {
    localStorage.setItem("currentView", currentView);
  }, [currentView]);

  // Keep profile text locally, but do not duplicate the Base64 avatar in localStorage.
  // The avatar is fetched from MongoDB whenever the authenticated session starts.
  useEffect(() => {
    if (user) {
      const userWithoutAvatar: UserProfile = { ...user, avatar: "" };
      localStorage.setItem("user", JSON.stringify(userWithoutAvatar));
    } else {
      localStorage.removeItem("user");
    }
  }, [user]);

  const avgConfidence =
    history.length > 0
      ? Math.round(
          history.reduce((sum, item) => sum + (item.confidence || 0), 0) /
            history.length
        )
      : 0;

  const scanStats = {
    totalScans: historySummary.totalScans,
    safeCount: historySummary.safeCount,
    bullyingCount: historySummary.bullyingCount,
    accuracy: avgConfidence,
  };

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    toastCounterRef.current += 1;
    const id = `toast-${toastCounterRef.current}`;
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
    let loginData: Record<string, unknown>;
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
    let verifyData: Record<string, unknown>;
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
    localStorage.removeItem("history");
    setAuthToken(null);
    setUser(null);
    setHistory([]);
    setHistorySummary({
      totalScans: 0,
      safeCount: 0,
      bullyingCount: 0,
      textCount: 0,
      ocrCount: 0,
    });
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

  const fetchDetectionHistory = useCallback(async (
    params: {
      page?: number;
      pageSize?: number;
      search?: string;
      severity?: string;
      category?: string;
      language?: string;
      type?: string;
    } = {}
  ): Promise<HistoryPageData | null> => {
    if (!authToken) {
      return null;
    }

    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    if (params.search?.trim()) query.set("search", params.search.trim());
    if (params.severity && params.severity !== "All") {
      query.set("severity", params.severity);
    }
    if (params.category && params.category !== "All") {
      query.set("category", params.category);
    }
    if (params.language && params.language !== "All") {
      query.set("language", params.language);
    }
    if (params.type && params.type !== "All") {
      query.set("type", params.type);
    }

    const qs = query.toString();

    try {
      const res = await fetch(
        `${DETECTION_API_BASE_URL}/history/${qs ? `?${qs}` : ""}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        }
      );

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;

      if (res.status === 401) {
        localStorage.removeItem("authToken");
        localStorage.removeItem("user");
        setAuthToken(null);
        setUser(null);
        setHistory([]);
        return null;
      }

      if (!res.ok || !Array.isArray(data.records) || !data.pagination) {
        return null;
      }

      const records = data.records as ScanRecord[];
      const pagination = data.pagination as HistoryPagination;
      const summary = (data.summary as HistorySummary) || {
        totalScans: pagination.totalItems,
        safeCount: records.filter((r) => !r.isBullying).length,
        bullyingCount: records.filter((r) => r.isBullying).length,
        textCount: records.filter((r) => r.type === "text").length,
        ocrCount: records.filter((r) => r.type === "ocr").length,
      };

      setHistorySummary(summary);
      const isDefaultQuery =
        (!params.page || params.page === 1) &&
        !params.search?.trim() &&
        (!params.severity || params.severity === "All") &&
        (!params.category || params.category === "All") &&
        (!params.language || params.language === "All") &&
        (!params.type || params.type === "All");
      if (isDefaultQuery) {
        setHistory(records);
      }

      return { records, pagination, summary };
    } catch {
      return null;
    }
  }, [authToken]);

  const deleteHistoryRecord = async (id: string): Promise<boolean> => {
    if (!authToken) {
      showToast("Please log in again.", "error");
      return false;
    }

    try {
      const res = await fetch(`${DETECTION_API_BASE_URL}/history/${id}/`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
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
        return false;
      }

      if (!res.ok) {
        showToast(
          (data.message as string) || "Unable to delete detection record.",
          "error"
        );
        return false;
      }

      const deletedItem = history.find((r) => r.id === id);
      setHistory((prev) => prev.filter((r) => r.id !== id));
      setHistorySummary((prev) => ({
        ...prev,
        totalScans: Math.max(0, prev.totalScans - 1),
        safeCount:
          deletedItem && !deletedItem.isBullying
            ? Math.max(0, prev.safeCount - 1)
            : prev.safeCount,
        bullyingCount:
          deletedItem && deletedItem.isBullying
            ? Math.max(0, prev.bullyingCount - 1)
            : prev.bullyingCount,
      }));
      showToast("Scan record deleted.", "info");
      return true;
    } catch {
      showToast("Unable to connect to detection server.", "error");
      return false;
    }
  };

  const clearHistory = async (): Promise<boolean> => {
    if (!authToken) {
      showToast("Please log in again.", "error");
      return false;
    }

    try {
      const res = await fetch(`${DETECTION_API_BASE_URL}/history/`, {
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
        showToast(
          (data.message as string) || "Unable to clear scan history.",
          "error"
        );
        return false;
      }

      setHistory([]);
      setHistorySummary({
        totalScans: 0,
        safeCount: 0,
        bullyingCount: 0,
        textCount: 0,
        ocrCount: 0,
      });
      showToast("Scan history cleared successfully.", "success");
      return true;
    } catch {
      showToast("Unable to connect to detection server.", "error");
      return false;
    }
  };

  const fetchUserReports = async (): Promise<UserReportsData | null> => {
    if (!authToken) {
      return null;
    }

    try {
      const res = await fetch(`${DETECTION_API_BASE_URL}/reports/`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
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
        return null;
      }

      if (!res.ok || !Array.isArray(data.summaries)) {
        showToast(
          (data.message as string) || "Unable to load user reports.",
          "error"
        );
        return null;
      }

      return {
        generatedAt:
          typeof data.generatedAt === "string" ? data.generatedAt : "",
        summaries: data.summaries as UserReportSummary[],
        totalScans: typeof data.totalScans === "number" ? data.totalScans : 0,
        bullyingCount:
          typeof data.bullyingCount === "number" ? data.bullyingCount : 0,
        safeCount: typeof data.safeCount === "number" ? data.safeCount : 0,
        textCount: typeof data.textCount === "number" ? data.textCount : 0,
        ocrCount: typeof data.ocrCount === "number" ? data.ocrCount : 0,
        bySeverity:
          data.bySeverity && typeof data.bySeverity === "object"
            ? (data.bySeverity as Record<string, number>)
            : {},
        toxicitySnapshot: Array.isArray(data.toxicitySnapshot)
          ? (data.toxicitySnapshot as UserReportSnapshotItem[])
          : [],
        languageScans: Array.isArray(data.languageScans)
          ? (data.languageScans as UserReportLanguageItem[])
          : [],
        schedule:
          data.schedule && typeof data.schedule === "object"
            ? (data.schedule as UserReportSchedule)
            : {
                enabled: false,
                email: user?.email || "",
                frequency: "Weekly",
                updatedAt: null,
              },
      };
    } catch {
      showToast("Unable to connect to reports server.", "error");
      return null;
    }
  };

  const updateReportSchedule = async (params: {
    enabled: boolean;
    email: string;
    frequency: "Daily" | "Weekly" | "Monthly";
  }): Promise<UserReportSchedule | null> => {
    if (!authToken) {
      showToast("Please log in again.", "error");
      return null;
    }

    try {
      const res = await fetch(`${DETECTION_API_BASE_URL}/reports/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(params),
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
        return null;
      }

      if (!res.ok || !data.schedule || typeof data.schedule !== "object") {
        showToast(
          (data.message as string) || "Unable to update report schedule.",
          "error"
        );
        return null;
      }

      showToast(
        (data.message as string) || "Report schedule updated.",
        params.enabled ? "success" : "info"
      );
      return data.schedule as UserReportSchedule;
    } catch {
      showToast("Unable to connect to reports server.", "error");
      return null;
    }
  };

  const downloadPdfFromUrl = async (
    url: string,
    fallbackFilename: string
  ): Promise<boolean> => {
    if (!authToken) {
      showToast("Please log in again to download reports.", "error");
      return false;
    }

    try {
      const res = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });

      if (res.status === 401) {
        localStorage.removeItem("authToken");
        localStorage.removeItem("user");
        setAuthToken(null);
        setUser(null);
        showToast("Session expired. Please log in again.", "error");
        return false;
      }

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        showToast(
          (errData.message as string) || "Unable to generate PDF report.",
          "error"
        );
        return false;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = /filename="([^"]+)"/i.exec(disposition);
      const filename = match?.[1] || fallbackFilename;

      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);

      showToast(`${filename} downloaded.`, "success");
      return true;
    } catch {
      showToast("Unable to download PDF report.", "error");
      return false;
    }
  };

  const downloadReportPdf = async (
    reportType: "weekly" | "monthly",
    fallbackFilename?: string
  ): Promise<boolean> => {
    return downloadPdfFromUrl(
      `${DETECTION_API_BASE_URL}/reports/pdf/?type=${encodeURIComponent(
        reportType
      )}`,
      fallbackFilename || `toxiclens_${reportType}_report.pdf`
    );
  };

  const downloadDetectionPdf = async (recordId: string): Promise<boolean> => {
    if (!recordId.trim()) {
      showToast("Detection record ID is missing.", "error");
      return false;
    }
    return downloadPdfFromUrl(
      `${DETECTION_API_BASE_URL}/reports/pdf/?recordId=${encodeURIComponent(
        recordId
      )}`,
      `toxiclens_detection_${recordId}.pdf`
    );
  };

  const toggleSaveHistoryRecord = async (
    id: string,
    isSaved: boolean
  ): Promise<ScanRecord | null> => {
    if (!authToken) {
      showToast("Please log in again to save detections.", "error");
      return null;
    }

    try {
      const res = await fetch(`${DETECTION_API_BASE_URL}/history/${id}/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ isSaved }),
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
        showToast("Session expired. Please log in again.", "error");
        return null;
      }

      if (!res.ok || !data.record || typeof data.record !== "object") {
        showToast(
          (data.message as string) || "Unable to update bookmark status.",
          "error"
        );
        return null;
      }

      const updated = data.record as ScanRecord;
      setHistory((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      showToast(
        (data.message as string) ||
          (updated.isSaved
            ? "Detection bookmarked in history."
            : "Detection removed from bookmarks."),
        updated.isSaved ? "success" : "info"
      );
      return updated;
    } catch {
      showToast("Unable to connect to detection server.", "error");
      return null;
    }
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
    localStorage.removeItem("history");

    const loadInitialHistory = async () => {
      try {
        const res = await fetch(`${DETECTION_API_BASE_URL}/history/?page=1&pageSize=12`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        });
        const data = (await res.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (!res.ok || !isActive || !Array.isArray(data.records)) {
          return;
        }
        setHistory(data.records as ScanRecord[]);
        if (data.summary && typeof data.summary === "object") {
          setHistorySummary(data.summary as HistorySummary);
        }
      } catch {
        // Keep history empty on transient load failure
      }
    };

    loadInitialHistory();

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
      setHistory([]);
      setHistorySummary({
        totalScans: 0,
        safeCount: 0,
        bullyingCount: 0,
        textCount: 0,
        ocrCount: 0,
      });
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

    const backendRecord =
      params.data.record && typeof params.data.record === "object"
        ? (params.data.record as Partial<ScanRecord>)
        : null;

    const scanRecord: ScanRecord = {
      id:
        (backendRecord?.id && String(backendRecord.id)) ||
        `SCN-${Date.now().toString(36).toUpperCase()}`,
      timestamp:
        backendRecord?.timestamp ||
        new Date().toISOString().replace("T", " ").substring(0, 16),
      content:
        backendRecord?.content ??
        (typeof params.data.originalText === "string"
          ? params.data.originalText
          : params.fallbackText),
      type: params.type,
      isBullying: isToxic,
      isSaved: Boolean(backendRecord?.isSaved),
      savedAt: backendRecord?.savedAt ?? null,
      confidence,
      toxicityScore,
      severity,
      category,
      categories,
      labelScores,
      modelName: pred.modelName,
      language: resolvedLanguage,
      flaggedWords: Array.isArray(backendRecord?.flaggedWords)
        ? backendRecord.flaggedWords
        : [],
      explanation,
      safeRewrite: backendRecord?.safeRewrite || "",
      ...(params.type === "ocr"
        ? {
            ocrImageName: backendRecord?.ocrImageName ?? params.ocrImageName,
            ocrConfidence:
              typeof backendRecord?.ocrConfidence === "number"
                ? backendRecord.ocrConfidence
                : typeof params.ocrConfidence === "number"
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
      setHistorySummary((prev) => ({
        ...prev,
        totalScans: prev.totalScans + 1,
        safeCount: prediction.isToxic ? prev.safeCount : prev.safeCount + 1,
        bullyingCount: prediction.isToxic
          ? prev.bullyingCount + 1
          : prev.bullyingCount,
        textCount: prev.textCount + 1,
      }));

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
        const isToxicPrediction = built.prediction.isToxic;

        setHistory((prev) => [scanRecord!, ...prev]);
        setHistorySummary((prev) => ({
          ...prev,
          totalScans: prev.totalScans + 1,
          safeCount: isToxicPrediction ? prev.safeCount : prev.safeCount + 1,
          bullyingCount: isToxicPrediction
            ? prev.bullyingCount + 1
            : prev.bullyingCount,
          ocrCount: prev.ocrCount + 1,
        }));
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
        fetchDetectionHistory,
        deleteHistoryRecord,
        toggleSaveHistoryRecord,
        clearHistory,
        fetchUserReports,
        updateReportSchedule,
        downloadReportPdf,
        downloadDetectionPdf,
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