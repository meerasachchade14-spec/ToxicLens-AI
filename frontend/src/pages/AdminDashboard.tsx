import React, { useCallback, useEffect, useState } from "react";
import {
  AUTHORIZED_ADMIN_EMAIL,
  isAuthorizedAdminUser,
  useApp,
  type AdminDashboardData,
  type AdminReportsData,
  type AdminUserDetailData,
  type AdminUsersPageData,
} from "../context/AppContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  Activity,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  LogOut,
  RefreshCw,
  Scan,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  UserX,
  X,
} from "lucide-react";

type AdminTab = "overview" | "users" | "reports";

export const AdminDashboard: React.FC = () => {
  const {
    user,
    showToast,
    setView,
    logoutUser,
    fetchAdminDashboard,
    fetchAdminUsers,
    fetchAdminUserDetail,
    updateAdminUserRole,
    updateAdminUserStatus,
    fetchAdminReports,
  } = useApp();

  const [isVerifying, setIsVerifying] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [dashboardData, setDashboardData] =
    useState<AdminDashboardData | null>(null);

  // User management state
  const [usersData, setUsersData] = useState<AdminUsersPageData | null>(null);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedUserDetail, setSelectedUserDetail] =
    useState<AdminUserDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionUserId, setActionUserId] = useState<string | null>(null);

  // Reports state
  const [reportsData, setReportsData] = useState<AdminReportsData | null>(null);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [reportRange, setReportRange] = useState("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const loadDashboard = useCallback(async () => {
    const data = await fetchAdminDashboard();
    if (!data) {
      showToast("Unable to refresh dashboard statistics.", "error");
      return null;
    }
    setDashboardData(data);
    return data;
  }, [fetchAdminDashboard, showToast]);

  const loadUsers = useCallback(
    async (targetPage = page) => {
      setUsersLoading(true);
      setUsersError(null);
      try {
        const res = await fetchAdminUsers({
          page: targetPage,
          pageSize: 6,
          search: userSearch,
          role: roleFilter,
          status: statusFilter,
        });
        if (res) {
          setUsersData(res);
        } else {
          setUsersError("Unable to load users from server.");
        }
      } finally {
        setUsersLoading(false);
      }
    },
    [fetchAdminUsers, page, roleFilter, statusFilter, userSearch]
  );

  const loadReports = useCallback(
    async (opts?: { range?: string; start?: string; end?: string }) => {
      setReportsLoading(true);
      setReportsError(null);
      try {
        const res = await fetchAdminReports({
          range: opts?.range ?? reportRange,
          startDate: opts?.start !== undefined ? opts.start : startDate,
          endDate: opts?.end !== undefined ? opts.end : endDate,
        });
        if (res) {
          setReportsData(res);
        } else {
          setReportsError("Unable to load reports for the selected date filter.");
        }
      } finally {
        setReportsLoading(false);
      }
    },
    [endDate, fetchAdminReports, reportRange, startDate]
  );

  useEffect(() => {
    let active = true;

    const verifyAndLoad = async () => {
      if (!isAuthorizedAdminUser(user)) {
        if (active) {
          showToast("Admin access denied.", "error");
          setView(user ? "dashboard" : "landing");
        }
        return;
      }

      const data = await fetchAdminDashboard();
      if (!active) return;

      if (!data) {
        showToast("Admin access denied by server.", "error");
        setView(localStorage.getItem("authToken") ? "dashboard" : "landing");
        return;
      }

      setDashboardData(data);
      setIsVerifying(false);
    };

    verifyAndLoad();

    return () => {
      active = false;
    };
    // Run initial verification once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isVerifying || activeTab !== "users") return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadUsers(page);
      }
    });
    return () => {
      active = false;
    };
  }, [activeTab, isVerifying, loadUsers, page]);

  useEffect(() => {
    if (isVerifying || activeTab !== "reports" || reportsData || reportsError) {
      return;
    }
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadReports();
      }
    });
    return () => {
      active = false;
    };
  }, [activeTab, isVerifying, loadReports, reportsData, reportsError]);

  const handleViewUserDetail = async (userId: string) => {
    setDetailLoading(true);
    const detail = await fetchAdminUserDetail(userId);
    if (detail) {
      setSelectedUserDetail(detail);
    }
    setDetailLoading(false);
  };

  const handleToggleRole = async (
    targetId: string,
    currentRole: string
  ) => {
    const nextRole = currentRole === "moderator" ? "user" : "moderator";
    setActionUserId(targetId);
    const updated = await updateAdminUserRole(targetId, nextRole);
    setActionUserId(null);
    if (updated) {
      await Promise.all([loadUsers(page), loadDashboard()]);
      if (selectedUserDetail?.user.id === targetId) {
        await handleViewUserDetail(targetId);
      }
    }
  };

  const handleToggleStatus = async (
    targetId: string,
    currentlyActive: boolean
  ) => {
    setActionUserId(targetId);
    const updated = await updateAdminUserStatus(targetId, !currentlyActive);
    setActionUserId(null);
    if (updated) {
      await Promise.all([loadUsers(page), loadDashboard()]);
      if (selectedUserDetail?.user.id === targetId) {
        await handleViewUserDetail(targetId);
      }
    }
  };

  const handleApplyDateFilter = (e: React.FormEvent) => {
    e.preventDefault();
    loadReports({ range: "custom", start: startDate, end: endDate });
  };

  const handleRangePreset = (range: string) => {
    setReportRange(range);
    setStartDate("");
    setEndDate("");
    loadReports({ range, start: "", end: "" });
  };

  if (isVerifying || !dashboardData) {
    return (
      <div className="flex-1 w-full h-full p-4 sm:p-6 md:p-8 flex items-center justify-center">
        <GlassCard className="p-8 text-center flex flex-col items-center gap-3">
          <RefreshCw className="w-7 h-7 text-primary animate-spin" />
          <p className="text-body font-semibold text-text-main">
            Verifying administrator privileges...
          </p>
        </GlassCard>
      </div>
    );
  }

  const { stats, recentRegistrations, auditLogs } = dashboardData;

  return (
    <div className="flex-1 w-full h-full min-h-0 p-4 sm:p-6 md:p-8 overflow-y-auto">
      {/* Header */}
      <div className="text-left mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="heading-main font-extrabold text-text-main flex items-center gap-2.5">
            <ShieldAlert className="w-7 h-7 text-danger shrink-0" /> Admin Control Panel
          </h1>
          <p className="text-body text-text-sub mt-1">
            Real-time MongoDB platform statistics, user management, and date-filtered security reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto sm:justify-end">
          <div className="px-3.5 py-2 rounded-xl border border-success/30 bg-success/10 text-success text-xs font-bold flex items-center gap-1.5 max-w-full">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Verified Admin: {dashboardData.user.email}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              loadDashboard();
              if (activeTab === "users") loadUsers(page);
              if (activeTab === "reports") loadReports();
            }}
            className="p-2.5 rounded-xl border border-glass bg-surface-glass text-text-sub hover:text-primary transition-colors cursor-pointer"
            title="Refresh data"
            aria-label="Refresh admin data"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={logoutUser}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-danger/30 bg-danger/10 text-danger hover:bg-danger/20 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            title="Logout"
            aria-label="Logout"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        {(
          [
            { id: "overview", label: "Dashboard Statistics", icon: Activity },
            { id: "users", label: "User Management", icon: Users },
            { id: "reports", label: "Reports & Analytics", icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-nav font-bold border transition-all cursor-pointer ${
                isActive
                  ? "bg-primary/15 border-primary/40 text-primary"
                  : "border-glass bg-surface-glass text-text-sub hover:text-text-main"
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & STATISTICS */}
      {activeTab === "overview" && (
        <div className="flex flex-col gap-6">
          {/* Top Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <GlassCard className="p-5 flex items-center gap-4 text-left">
              <div className="p-3 rounded-xl border border-glass bg-primary/10 text-primary shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <span className="text-label text-text-sub font-bold uppercase tracking-wider block">
                  Total Users
                </span>
                <span className="text-2xl font-black text-text-main font-mono">
                  {stats.totalUsers}
                </span>
                <span className="text-xs text-text-sub block mt-0.5">
                  {stats.activeUsers} active · {stats.verifiedUsers} verified
                </span>
              </div>
            </GlassCard>

            <GlassCard className="p-5 flex items-center gap-4 text-left">
              <div className="p-3 rounded-xl border border-glass bg-accent/10 text-accent shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <span className="text-label text-text-sub font-bold uppercase tracking-wider block">
                  Text Analyses
                </span>
                <span className="text-2xl font-black text-text-main font-mono">
                  {stats.totalTextAnalyses}
                </span>
                <span className="text-xs text-text-sub block mt-0.5">
                  MongoDB stored scans
                </span>
              </div>
            </GlassCard>

            <GlassCard className="p-5 flex items-center gap-4 text-left">
              <div className="p-3 rounded-xl border border-glass bg-secondary/10 text-secondary shrink-0">
                <Scan className="w-5 h-5" />
              </div>
              <div>
                <span className="text-label text-text-sub font-bold uppercase tracking-wider block">
                  OCR Analyses
                </span>
                <span className="text-2xl font-black text-text-main font-mono">
                  {stats.totalOcrAnalyses}
                </span>
                <span className="text-xs text-text-sub block mt-0.5">
                  MongoDB stored OCR scans
                </span>
              </div>
            </GlassCard>

            <GlassCard className="p-5 flex items-center gap-4 text-left">
              <div className="p-3 rounded-xl border border-glass bg-success/10 text-success shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <span className="text-label text-text-sub font-bold uppercase tracking-wider block">
                  Users by Role
                </span>
                <div className="flex flex-wrap gap-2 mt-1 text-xs font-mono font-bold">
                  <span className="text-danger">Admin: {stats.usersByRole.admin}</span>
                  <span className="text-accent">Mod: {stats.usersByRole.moderator}</span>
                  <span className="text-primary">User: {stats.usersByRole.user}</span>
                </div>
              </div>
            </GlassCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Recent User Registrations */}
            <GlassCard className="lg:col-span-7 p-6 text-left flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="heading-card font-bold text-text-main">
                  Recent User Registrations
                </h3>
                <span className="text-xs font-mono text-text-sub">
                  Pending OTPs: {stats.pendingRegistrations}
                </span>
              </div>

              {recentRegistrations.length === 0 ? (
                <p className="text-body text-text-sub py-6 text-center">
                  No registered users found in MongoDB.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {recentRegistrations.map((u) => (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/40"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-text-main truncate">
                          {u.name || u.email}
                        </p>
                        <p className="text-xs text-text-sub truncate">
                          {u.email} · Joined {u.joinedDate || "N/A"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2.5 py-0.5 rounded text-xs font-bold uppercase ${
                            u.isActive
                              ? "bg-success/10 text-success border border-success/20"
                              : "bg-danger/10 text-danger border border-danger/20"
                          }`}
                        >
                          {u.isActive ? "Active" : "Inactive"}
                        </span>
                        <span className="px-2.5 py-0.5 rounded text-xs font-mono font-bold uppercase bg-primary/10 text-primary border border-primary/20">
                          {u.role}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>

            {/* Audit Logs */}
            <GlassCard className="lg:col-span-5 p-6 text-left flex flex-col gap-4 max-h-[420px] overflow-hidden">
              <h3 className="heading-card font-bold text-text-main">
                Audit Security Logs
              </h3>
              <div className="flex flex-col gap-3 overflow-y-auto pr-1">
                {auditLogs.length === 0 ? (
                  <p className="text-body text-text-sub py-4 text-center">
                    No audit events recorded yet.
                  </p>
                ) : (
                  auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col gap-0.5 border-b border-glass pb-2.5 last:border-b-0"
                    >
                      <div className="flex justify-between items-center text-sm gap-2">
                        <span className="font-bold text-text-main truncate">
                          {log.action}
                        </span>
                        <span className="font-mono text-xs text-text-sub shrink-0">
                          {log.timestamp}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-label text-text-sub font-medium mt-0.5">
                        <span className="truncate max-w-[190px]">
                          By: {log.user}
                        </span>
                        <span
                          className={`font-mono ${
                            log.status === "Failed" ? "text-danger" : "text-accent"
                          }`}
                        >
                          {log.status} · {log.ip}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </GlassCard>
          </div>
        </div>
      )}

      {/* TAB 2: USER MANAGEMENT */}
      {activeTab === "users" && (
        <div className="flex flex-col gap-6">
          <GlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-text-sub absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search users by name or email..."
                className="w-full glass-input py-2.5 pl-10 pr-4 rounded-xl text-body"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                className="glass-input px-3 py-2.5 rounded-xl text-nav font-semibold cursor-pointer"
              >
                <option value="all">All Roles</option>
                <option value="admin">Admin</option>
                <option value="moderator">Moderator</option>
                <option value="user">User</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="glass-input px-3 py-2.5 rounded-xl text-nav font-semibold cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </GlassCard>

          <GlassCard className="p-6 text-left">
            {usersLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-text-sub">
                <RefreshCw className="w-5 h-5 animate-spin text-primary" />
                <span>Loading users...</span>
              </div>
            ) : usersError ? (
              <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
                <p className="text-body font-semibold text-danger">
                  {usersError}
                </p>
                <button
                  type="button"
                  onClick={() => void loadUsers(page)}
                  className="px-4 py-2 rounded-xl border border-glass bg-surface-glass text-xs font-bold text-text-main hover:border-primary/40 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : !usersData || usersData.users.length === 0 ? (
              <p className="py-10 text-center text-body text-text-sub">
                No matching users found.
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-3">
                  {usersData.users.map((u) => {
                    const isPrimaryAdmin =
                      u.email.toLowerCase() === AUTHORIZED_ADMIN_EMAIL;
                    const busy = actionUserId === u.id;

                    return (
                      <div
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/40"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-text-main">
                              {u.name || "Unnamed User"}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-mono font-bold uppercase ${
                                u.role === "admin"
                                  ? "bg-danger/15 text-danger border border-danger/25"
                                  : u.role === "moderator"
                                  ? "bg-accent/15 text-accent border border-accent/25"
                                  : "bg-primary/10 text-primary border border-primary/20"
                              }`}
                            >
                              {u.role}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${
                                u.isActive
                                  ? "bg-success/10 text-success"
                                  : "bg-danger/10 text-danger"
                              }`}
                            >
                              {u.isActive ? "Active" : "Deactivated"}
                            </span>
                          </div>
                          <p className="text-xs text-text-sub mt-1">
                            {u.email} · Joined {u.joinedDate || "N/A"}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleViewUserDetail(u.id)}
                            disabled={detailLoading}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-glass bg-surface-glass text-xs font-bold text-text-main hover:border-primary/40 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Details
                          </button>

                          {!isPrimaryAdmin && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleRole(u.id, u.role)}
                                className="px-3 py-2 rounded-lg border border-glass bg-surface-glass text-xs font-bold text-accent hover:border-accent/40 cursor-pointer disabled:opacity-50"
                              >
                                {u.role === "moderator"
                                  ? "Set User"
                                  : "Make Moderator"}
                              </button>

                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleToggleStatus(u.id, u.isActive)
                                }
                                className={`flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 ${
                                  u.isActive
                                    ? "bg-danger/10 border border-danger/25 text-danger hover:bg-danger/20"
                                    : "bg-success/10 border border-success/25 text-success hover:bg-success/20"
                                }`}
                              >
                                {u.isActive ? (
                                  <>
                                    <UserX className="w-3.5 h-3.5" /> Deactivate
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" /> Activate
                                  </>
                                )}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination */}
                <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-glass text-sm">
                  <span className="text-text-sub">
                    Showing page {usersData.pagination.page} of{" "}
                    {usersData.pagination.totalPages} (
                    {usersData.pagination.totalItems} users)
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!usersData.pagination.hasPrev}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-glass bg-surface-glass text-xs font-bold disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={!usersData.pagination.hasNext}
                      onClick={() => setPage((p) => p + 1)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-glass bg-surface-glass text-xs font-bold disabled:opacity-40 cursor-pointer"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </GlassCard>
        </div>
      )}

      {/* TAB 3: REPORTS & ANALYTICS */}
      {activeTab === "reports" && (
        <div className="flex flex-col gap-6">
          <GlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {(["7d", "30d", "90d", "all"] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleRangePreset(preset)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold uppercase border cursor-pointer ${
                    reportRange === preset && !startDate && !endDate
                      ? "bg-primary/15 border-primary/40 text-primary"
                      : "border-glass bg-surface-glass text-text-sub hover:text-text-main"
                  }`}
                >
                  {preset === "all" ? "All Time" : `Last ${preset}`}
                </button>
              ))}
            </div>

            <form
              onSubmit={handleApplyDateFilter}
              className="flex flex-wrap items-center gap-2"
            >
              <Calendar className="w-4 h-4 text-text-sub" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="glass-input px-3 py-2 rounded-xl text-xs"
                aria-label="Start date"
              />
              <span className="text-xs text-text-sub">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="glass-input px-3 py-2 rounded-xl text-xs"
                aria-label="End date"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold cursor-pointer"
              >
                Apply
              </button>
            </form>
          </GlassCard>

          {reportsLoading ? (
            <GlassCard className="p-10 flex items-center justify-center gap-2 text-text-sub">
              <RefreshCw className="w-5 h-5 animate-spin text-primary" />
              <span>Loading real MongoDB reports...</span>
            </GlassCard>
          ) : reportsError || !reportsData ? (
            <GlassCard className="p-10 flex flex-col items-center justify-center gap-3 text-center">
              <p className="text-body font-semibold text-danger">
                {reportsError || "Unable to load reports."}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadReports()}
                  className="px-4 py-2 rounded-xl border border-glass bg-surface-glass text-xs font-bold text-text-main hover:border-primary/40 cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => handleRangePreset("30d")}
                  className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold cursor-pointer"
                >
                  Reset to Last 30d
                </button>
              </div>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <GlassCard className="lg:col-span-6 p-6 text-left flex flex-col gap-4">
                <h3 className="heading-card font-bold text-text-main">
                  Analysis Statistics
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">Total</span>
                    <span className="text-xl font-black font-mono text-text-main">
                      {reportsData.analysisStats.totalAnalyses}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">Text</span>
                    <span className="text-xl font-black font-mono text-accent">
                      {reportsData.analysisStats.textAnalyses}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">OCR</span>
                    <span className="text-xl font-black font-mono text-secondary">
                      {reportsData.analysisStats.ocrAnalyses}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">Flagged</span>
                    <span className="text-xl font-black font-mono text-danger">
                      {reportsData.analysisStats.bullyingCount}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">Safe</span>
                    <span className="text-xl font-black font-mono text-success">
                      {reportsData.analysisStats.safeCount}
                    </span>
                  </div>
                </div>
                {!reportsData.analysisStats.hasServerRecords && (
                  <p className="text-xs text-text-sub">
                    No server-side text or OCR scan documents exist in MongoDB for this period yet (live scans currently run locally in the browser).
                  </p>
                )}
              </GlassCard>

              <GlassCard className="lg:col-span-6 p-6 text-left flex flex-col gap-4">
                <h3 className="heading-card font-bold text-text-main">
                  User Activity Summary
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">
                      New Users
                    </span>
                    <span className="text-xl font-black font-mono text-primary">
                      {reportsData.userActivitySummary.newRegistrationsInPeriod}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">
                      Active in Period
                    </span>
                    <span className="text-xl font-black font-mono text-success">
                      {reportsData.userActivitySummary.activeUsersInPeriod}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">
                      Logins
                    </span>
                    <span className="text-xl font-black font-mono text-accent">
                      {reportsData.userActivitySummary.loginsInPeriod}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">
                      Admin Logins
                    </span>
                    <span className="text-xl font-black font-mono text-text-main">
                      {reportsData.userActivitySummary.adminLoginsInPeriod}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">
                      Denied Admin
                    </span>
                    <span className="text-xl font-black font-mono text-danger">
                      {
                        reportsData.userActivitySummary
                          .failedAdminAttemptsInPeriod
                      }
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20">
                    <span className="text-label text-text-sub block">
                      Inactive Users
                    </span>
                    <span className="text-xl font-black font-mono text-warning">
                      {reportsData.userActivitySummary.inactiveUsers}
                    </span>
                  </div>
                </div>
              </GlassCard>

              <GlassCard className="lg:col-span-12 p-6 text-left flex flex-col gap-4">
                <h3 className="heading-card font-bold text-text-main">
                  Filtered Security &amp; Activity Logs
                </h3>
                {reportsData.auditLogs.length === 0 ? (
                  <p className="text-body text-text-sub">
                    No activity logs recorded in this date range.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2.5 max-h-[280px] overflow-y-auto pr-1">
                    {reportsData.auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-glass bg-slate-900/20 text-sm"
                      >
                        <div>
                          <span className="font-bold text-text-main">
                            {log.action}
                          </span>
                          <span className="text-xs text-text-sub ml-2">
                            ({log.user})
                          </span>
                        </div>
                        <span className="font-mono text-xs text-text-sub">
                          {log.timestamp} · {log.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>
            </div>
          )}
        </div>
      )}

      {/* User Detail Modal */}
      {selectedUserDetail && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setSelectedUserDetail(null)}
        >
          <div
            className="w-full max-w-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <GlassCard className="p-6 text-left relative flex flex-col gap-4">
              <button
                type="button"
                onClick={() => setSelectedUserDetail(null)}
                className="absolute top-4 right-4 p-1.5 rounded-lg border border-glass text-text-sub hover:text-text-main cursor-pointer"
                aria-label="Close user details"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="heading-card font-bold text-text-main">
                User Details
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-label text-text-sub block">Name</span>
                  <span className="font-bold text-text-main">
                    {selectedUserDetail.user.name || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-label text-text-sub block">Email</span>
                  <span className="font-bold text-text-main break-all">
                    {selectedUserDetail.user.email}
                  </span>
                </div>
                <div>
                  <span className="text-label text-text-sub block">Role</span>
                  <span className="font-mono font-bold uppercase text-primary">
                    {selectedUserDetail.user.role}
                  </span>
                </div>
                <div>
                  <span className="text-label text-text-sub block">Status</span>
                  <span className="font-bold text-text-main">
                    {selectedUserDetail.user.isActive ? "Active" : "Deactivated"}{" "}
                    ({selectedUserDetail.user.verified ? "Verified" : "Unverified"})
                  </span>
                </div>
                <div>
                  <span className="text-label text-text-sub block">Phone</span>
                  <span className="text-text-main">
                    {selectedUserDetail.user.phone || "Not provided"}
                  </span>
                </div>
                <div>
                  <span className="text-label text-text-sub block">
                    Total Logins
                  </span>
                  <span className="font-mono font-bold text-text-main">
                    {selectedUserDetail.activity.totalLogins}
                  </span>
                </div>
              </div>
            </GlassCard>
          </div>
        </div>
      )}
    </div>
  );
};
