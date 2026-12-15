import React, { useEffect, useRef, useState } from "react";
import {
  useApp,
  type UserReportsData,
} from "../context/AppContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  FilePieChart, Download, Calendar, Check, AlertCircle,
  FileText, RefreshCw
} from "lucide-react";

type ScheduleFrequency = "Daily" | "Weekly" | "Monthly";

export const ReportsPage: React.FC = () => {
  const {
    user,
    authToken,
    fetchUserReports,
    updateReportSchedule,
    downloadReportPdf,
    showToast,
  } = useApp();

  const [reportsData, setReportsData] = useState<UserReportsData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState<string | null>(null);
  const [isUpdatingSchedule, setIsUpdatingSchedule] = useState(false);
  const [scheduleEmail, setScheduleEmail] = useState(user?.email || "");
  const [scheduleFreq, setScheduleFreq] = useState<ScheduleFrequency>("Weekly");
  const [isScheduled, setIsScheduled] = useState(false);

  const fetchReportsRef = useRef(fetchUserReports);
  useEffect(() => {
    fetchReportsRef.current = fetchUserReports;
  }, [fetchUserReports]);

  useEffect(() => {
    if (!authToken) {
      return;
    }

    let isActive = true;
    const loadReports = async () => {
      setIsLoading(true);
      try {
        const data = await fetchReportsRef.current();
        if (!isActive || !data) return;
        setReportsData(data);
        setScheduleEmail(data.schedule.email || user?.email || "");
        setScheduleFreq(data.schedule.frequency || "Weekly");
        setIsScheduled(Boolean(data.schedule.enabled));
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    };

    void loadReports();
    return () => {
      isActive = false;
    };
  }, [authToken, user?.email]);

  const activeReports = authToken ? reportsData : null;

  const handleDownload = async (
    reportType: "weekly" | "monthly",
    fallbackFilename?: string
  ) => {
    if (downloadingReport) return;
    setDownloadingReport(reportType);
    try {
      await downloadReportPdf(reportType, fallbackFilename);
    } finally {
      setDownloadingReport(null);
    }
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdatingSchedule) return;

    if (!scheduleEmail.trim()) {
      showToast("Email address is required", "error");
      return;
    }

    setIsUpdatingSchedule(true);
    try {
      const updated = await updateReportSchedule({
        enabled: true,
        email: scheduleEmail.trim(),
        frequency: scheduleFreq,
      });
      if (updated) {
        setScheduleEmail(updated.email);
        setScheduleFreq(updated.frequency);
        setIsScheduled(Boolean(updated.enabled));
      }
    } finally {
      setIsUpdatingSchedule(false);
    }
  };

  const handleCancelSchedule = async () => {
    if (isUpdatingSchedule) return;
    setIsUpdatingSchedule(true);
    try {
      const updated = await updateReportSchedule({
        enabled: false,
        email: scheduleEmail.trim() || user?.email || "",
        frequency: scheduleFreq,
      });
      if (updated) {
        setIsScheduled(Boolean(updated.enabled));
      }
    } finally {
      setIsUpdatingSchedule(false);
    }
  };

  const summaries = activeReports?.summaries ?? [];
  const toxicitySnapshot = activeReports?.toxicitySnapshot ?? [
    { key: "Harassment", label: "Harassment", count: 0, percentage: 0, colorClass: "bg-primary" },
    { key: "Identity-Based Hate", label: "Hate Speech", count: 0, percentage: 0, colorClass: "bg-secondary" },
    { key: "Threat", label: "Threat Vectors", count: 0, percentage: 0, colorClass: "bg-danger" },
    { key: "Insult", label: "Insults", count: 0, percentage: 0, colorClass: "bg-accent" },
    { key: "Profanity", label: "Profanity", count: 0, percentage: 0, colorClass: "bg-warning" },
  ];
  const languageScans = activeReports?.languageScans ?? [
    { language: "English", label: "1. English", count: 0, percentage: 0 },
    { language: "Hinglish", label: "2. Hinglish (Code-Mixed)", count: 0, percentage: 0 },
    { language: "Hindi", label: "3. Hindi (Devanagari)", count: 0, percentage: 0 },
  ];

  return (
    <div className="flex-1 p-8 overflow-y-auto max-h-screen">
      {/* Header */}
      <div className="text-left mb-8">
        <h1 className="heading-main font-extrabold text-text-main flex items-center gap-2.5">
          <FilePieChart className="w-7 h-7 text-primary" /> Reports Hub
        </h1>
        <p className="text-body text-text-sub mt-1">
          Compile executive safety briefings, configure automated report dispatch channels, and review your detection trends.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Side: Download Center & Scheduler */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* Download cards */}
          <div className="flex flex-col gap-4">
            <h2 className="heading-section font-bold text-text-main text-left">Generate PDF Briefs</h2>

            {isLoading && summaries.length === 0 ? (
              <GlassCard className="p-6 text-left flex items-center gap-3 text-text-sub">
                <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                <span className="text-body">Loading report analytics and PDF metadata...</span>
              </GlassCard>
            ) : summaries.length > 0 ? (
              summaries.map((s) => {
                const isCompiling = downloadingReport === s.type;
                return (
                  <GlassCard key={s.type} className="p-6 text-left flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                    <div className="flex items-start gap-4">
                      <div className="p-3.5 rounded-xl border border-glass bg-primary/10 text-primary flex-shrink-0">
                        <FileText className="w-6 h-6" />
                      </div>
                      <div className="flex flex-col gap-1 min-w-0">
                        <h3 className="heading-card font-bold text-text-main">{s.title}</h3>
                        <span className="text-label text-text-sub font-mono font-medium">
                          {s.date} | size: {s.size} | {s.recordCount} scan{s.recordCount === 1 ? "" : "s"}
                        </span>
                        <p className="text-body text-text-sub mt-1 leading-relaxed">{s.desc}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => void handleDownload(s.type, s.filename)}
                      disabled={isCompiling}
                      className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary to-secondary text-nav font-bold text-white hover:opacity-90 shadow-sm transition-all cursor-pointer disabled:opacity-50 flex-shrink-0"
                    >
                      {isCompiling ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" /> Generating...
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" /> Download PDF
                        </>
                      )}
                    </button>
                  </GlassCard>
                );
              })
            ) : (
              <GlassCard className="p-6 text-left text-body text-text-sub">
                Unable to load report summaries right now.
              </GlassCard>
            )}
          </div>

          {/* Automatic Dispatch Scheduler */}
          <GlassCard className="p-6 text-left flex flex-col gap-5">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-primary" />
              <h3 className="heading-card font-bold text-text-main">Automated Email Dispatch</h3>
            </div>
            
            <form onSubmit={handleScheduleSubmit} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-label font-bold text-text-sub uppercase tracking-wider">Email Address</label>
                  <input
                    type="email"
                    value={scheduleEmail}
                    onChange={(e) => setScheduleEmail(e.target.value)}
                    placeholder="moderator@platform.com"
                    className="glass-input p-2.5 rounded-xl text-body"
                    disabled={isScheduled || isUpdatingSchedule}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-label font-bold text-text-sub uppercase tracking-wider">Frequency</label>
                  <select
                    value={scheduleFreq}
                    onChange={(e) => setScheduleFreq(e.target.value as ScheduleFrequency)}
                    className="glass-input p-2.5 rounded-xl text-body focus:outline-none"
                    disabled={isScheduled || isUpdatingSchedule}
                  >
                    <option value="Daily">Daily Summary</option>
                    <option value="Weekly">Weekly Digest</option>
                    <option value="Monthly">Monthly Comprehensive Report</option>
                  </select>
                </div>
              </div>

              {isScheduled ? (
                <div className="p-4 rounded-xl border border-success/20 bg-success/5 flex items-center justify-between gap-3 text-sm text-success">
                  <div className="flex items-center gap-2 font-medium min-w-0">
                    <Check className="w-4 h-4 flex-shrink-0" />
                    <span className="truncate">
                      Saved preference: {scheduleFreq} dispatch for {scheduleEmail}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isUpdatingSchedule}
                    onClick={() => void handleCancelSchedule()}
                    className="text-nav font-bold text-danger hover:underline uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={isUpdatingSchedule}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-primary to-secondary text-nav font-bold text-white hover:opacity-90 shadow-sm transition-all cursor-pointer self-start disabled:opacity-50"
                >
                  {isUpdatingSchedule ? "Saving..." : "Enable Automated Schedule"}
                </button>
              )}

              <p className="text-label text-text-sub">
                Schedule preferences are persisted to your account; periodic email delivery requires a background scheduler worker.
              </p>
            </form>
          </GlassCard>
        </div>

        {/* Right Side: Key User-Scoped Metrics */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <GlassCard className="p-6 text-left flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="heading-card font-bold text-text-main">Platform Toxicity Snapshot</h3>
              <span className="text-label font-mono text-text-sub">
                {activeReports ? `${activeReports.totalScans} scans` : "—"}
              </span>
            </div>

            <div className="flex flex-col gap-4 mt-2">
              {toxicitySnapshot.map((item) => (
                <div key={item.key} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-body">
                    <span className="text-text-sub font-semibold">{item.label}</span>
                    <span className="text-text-main font-bold">
                      {item.percentage}%{" "}
                      <span className="text-label text-text-sub font-mono">
                        ({item.count})
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-white/5 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.colorClass} rounded-full transition-all duration-500`}
                      style={{ width: `${Math.min(100, Math.max(0, item.percentage))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>

          <GlassCard className="p-6 text-left flex flex-col gap-4">
            <h3 className="heading-card font-bold text-text-main">Top Language Scans</h3>
            <div className="flex flex-col gap-3">
              {languageScans.map((lang) => (
                <div key={lang.language} className="flex items-center justify-between text-body">
                  <span className="text-text-sub font-semibold">{lang.label}</span>
                  <span className="text-text-main font-mono font-bold">
                    {lang.percentage}%{" "}
                    <span className="text-label text-text-sub">({lang.count})</span>
                  </span>
                </div>
              ))}
            </div>
            
            <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/10 text-sm text-primary leading-relaxed mt-2 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>Metrics are aggregated from your stored Text and OCR detection records in MongoDB.</span>
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
};
