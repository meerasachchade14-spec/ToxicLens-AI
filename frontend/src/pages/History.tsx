import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  useApp,
  type HistoryPagination,
  type ScanRecord,
} from "../context/AppContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  History, Search, Filter, Trash2, Eye, Download, FileText, ChevronLeft, ChevronRight,
  X, Brain, Smile, Sparkles, Copy, RefreshCw
} from "lucide-react";

const ITEMS_PER_PAGE = 8;

const EMPTY_PAGINATION: HistoryPagination = {
  page: 1,
  pageSize: ITEMS_PER_PAGE,
  totalItems: 0,
  totalPages: 0,
  hasNext: false,
  hasPrev: false,
};

export const HistoryPage: React.FC = () => {
  const {
    authToken,
    fetchDetectionHistory,
    deleteHistoryRecord,
    clearHistory,
    downloadDetectionPdf,
    showToast,
  } = useApp();

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("All");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterLanguage, setFilterLanguage] = useState("All");

  // Backend history state
  const [records, setRecords] = useState<ScanRecord[]>([]);
  const [pagination, setPagination] = useState<HistoryPagination>(EMPTY_PAGINATION);
  const [isLoading, setIsLoading] = useState(false);

  // Modal details state
  const [selectedScan, setSelectedScan] = useState<ScanRecord | null>(null);
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);

  const fetchHistoryRef = useRef(fetchDetectionHistory);
  useEffect(() => {
    fetchHistoryRef.current = fetchDetectionHistory;
  }, [fetchDetectionHistory]);

  const requestSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadHistory = useCallback(async () => {
    const requestId = ++requestSeqRef.current;

    if (!authToken) {
      setRecords([]);
      setPagination(EMPTY_PAGINATION);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const data = await fetchHistoryRef.current({
        page: currentPage,
        pageSize: ITEMS_PER_PAGE,
        search: searchTerm,
        severity: filterSeverity,
        category: filterCategory,
        language: filterLanguage,
      });

      if (!isMountedRef.current || requestId !== requestSeqRef.current) {
        return;
      }

      if (data) {
        setRecords(data.records);
        setPagination(data.pagination);
        const normalizedPage = Math.max(1, data.pagination.page || 1);
        if (normalizedPage !== currentPage) {
          setCurrentPage(normalizedPage);
        }
      }
    } finally {
      if (isMountedRef.current && requestId === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    authToken,
    currentPage,
    searchTerm,
    filterSeverity,
    filterCategory,
    filterLanguage,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadHistory();
    }, searchTerm ? 200 : 0);
    return () => clearTimeout(timer);
  }, [loadHistory, searchTerm]);

  const totalPages = pagination.totalPages;
  const startIndex =
    pagination.totalItems > 0 ? (pagination.page - 1) * pagination.pageSize : 0;

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    const ok = await deleteHistoryRecord(id);
    if (!ok) return;
    if (selectedScan?.id === id) {
      setSelectedScan(null);
    }
    if (records.length === 1 && currentPage > 1) {
      setCurrentPage((prev) => Math.max(1, prev - 1));
    } else {
      await loadHistory();
    }
  };

  const handleClearAll = async () => {
    const ok = await clearHistory();
    if (!ok) return;
    setRecords([]);
    setPagination(EMPTY_PAGINATION);
    setCurrentPage(1);
    setSelectedScan(null);
  };

  const handleExportCSV = async () => {
    const exportData = await fetchDetectionHistory({
      page: 1,
      pageSize: 100,
      search: searchTerm,
      severity: filterSeverity,
      category: filterCategory,
      language: filterLanguage,
    });
    const exportRows = exportData ? exportData.records : records;

    if (exportRows.length === 0) {
      showToast("No records to export", "error");
      return;
    }

    const headers = "ID,Timestamp,Type,IsBullying,Category,Severity,Confidence,ToxicityScore,Language,Text\n";
    const rows = exportRows
      .map((r) => `${r.id},"${r.timestamp}",${r.type},${r.isBullying},${r.category},${r.severity},${r.confidence}%,${r.toxicityScore}%,${r.language},"${r.content.replace(/"/g, '""')}"`)
      .join("\n");

    const blob = new Blob([headers + rows], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.setAttribute("href", url);
    a.setAttribute("download", `toxiclens_scan_history_${new Date().toISOString().substring(0,10)}.csv`);
    a.click();
    window.URL.revokeObjectURL(url);
    showToast("CSV scan history exported successfully!", "success");
  };

  const handleCopyRewrite = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast("Safe rewrite copied!", "success");
  };

  const handleDownloadScanReport = async () => {
    if (!selectedScan || isDownloadingReport) return;
    setIsDownloadingReport(true);
    try {
      await downloadDetectionPdf(selectedScan.id);
    } finally {
      setIsDownloadingReport(false);
    }
  };

  const severityColors = {
    Low: "bg-success/15 border-success/20 text-success",
    Medium: "bg-warning/15 border-warning/20 text-warning",
    High: "bg-danger/15 border-danger/20 text-danger",
    Extreme: "bg-danger text-white",
  };

  return (
    <div className="flex-1 p-8 overflow-y-auto max-h-screen">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div className="text-left">
          <h1 className="heading-main font-extrabold text-text-main flex items-center gap-2.5">
            <History className="w-7 h-7 text-primary" /> Detection History
          </h1>
          <p className="text-body text-text-sub mt-1">Review, search, and audit past NLP text scans and OCR visual classification logs.</p>
        </div>

        {/* Action Controls */}
        <div className="flex gap-2">
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 py-2.5 px-4 rounded-xl border border-glass bg-surface-glass text-nav font-semibold text-text-main hover:border-primary/25 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4 text-primary" /> Export CSV
          </button>
          <button
            onClick={handleClearAll}
            className="flex items-center gap-1.5 py-2.5 px-4 rounded-xl border border-danger/25 bg-danger/5 text-nav font-semibold text-danger hover:bg-danger/10 transition-all cursor-pointer"
          >
            <Trash2 className="w-4 h-4" /> Purge Logs
          </button>
        </div>
      </div>

      {/* Filter Row Panel */}
      <GlassCard className="p-5 flex flex-wrap gap-4 items-center justify-between mb-6">
        {/* Search Input */}
        <div className="relative w-full md:max-w-xs">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-sub/60" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search by text content or ID..."
            className="w-full glass-input py-2.5 pl-10 pr-4 rounded-xl text-body"
          />
        </div>

        {/* Dropdown filters */}
        <div className="flex flex-wrap gap-3.5 items-center">
          <div className="flex items-center gap-2 text-sm">
            <Filter className="w-4 h-4 text-text-sub" />
            <span className="text-text-sub font-semibold">Severity:</span>
            <select
              value={filterSeverity}
              onChange={(e) => {
                setFilterSeverity(e.target.value);
                setCurrentPage(1);
              }}
              className="glass-input p-2 px-3 rounded-lg text-nav font-medium focus:outline-none"
            >
              <option value="All">All Severities</option>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Extreme">Extreme</option>
            </select>
          </div>

          <div className="flex items-center gap-2 text-sm">
            <span className="text-text-sub font-semibold">Category:</span>
            <select
              value={filterCategory}
              onChange={(e) => {
                setFilterCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="glass-input p-2 px-3 rounded-lg text-nav font-medium focus:outline-none"
            >
              <option value="All">All Categories</option>
              <option value="Non-Toxic">Non-Toxic / Safe</option>
              <option value="Harassment">Harassment</option>
              <option value="Threat">Threat</option>
              <option value="Insult">Insult</option>
              <option value="Profanity">Profanity</option>
              <option value="Identity-Based Hate">Identity-Based Hate</option>
            </select>
          </div>

          <div className="flex items-center gap-2 text-sm">
            <span className="text-text-sub font-semibold">Language:</span>
            <select
              value={filterLanguage}
              onChange={(e) => {
                setFilterLanguage(e.target.value);
                setCurrentPage(1);
              }}
              className="glass-input p-2 px-3 rounded-lg text-nav font-medium focus:outline-none"
            >
              <option value="All">All Languages</option>
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
              <option value="Hinglish">Hinglish</option>
            </select>
          </div>
        </div>
      </GlassCard>

      {/* Main Table Card */}
      <GlassCard className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-glass bg-slate-900/40 light:bg-slate-50/40 text-label font-bold uppercase tracking-wider text-text-sub">
                <th className="py-4 px-6">Scan ID</th>
                <th className="py-4 px-6">Timestamp</th>
                <th className="py-4 px-6">Content Preview</th>
                <th className="py-4 px-6">Type</th>
                <th className="py-4 px-6">Language</th>
                <th className="py-4 px-6">Category</th>
                <th className="py-4 px-6">Severity</th>
                <th className="py-4 px-6">Toxicity</th>
                <th className="py-4 px-6 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-glass text-body font-medium">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-text-sub">
                    <span className="inline-flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                      Loading detection history...
                    </span>
                  </td>
                </tr>
              ) : (
                <>
                  {records.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-900/10 light:hover:bg-slate-50/10 transition-colors">
                      <td className="py-4 px-6 font-mono font-bold text-text-main">{row.id}</td>
                      <td className="py-4 px-6 text-text-sub whitespace-nowrap">{row.timestamp}</td>
                      <td className="py-4 px-6 text-text-main truncate max-w-[220px]" title={row.content}>
                        {row.content}
                      </td>
                      <td className="py-4 px-6">
                        <span className="text-label uppercase font-bold text-text-sub font-mono">
                          {row.type}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-text-sub">{row.language}</td>
                      <td className="py-4 px-6">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-label font-bold whitespace-nowrap
                            ${row.isBullying 
                              ? "bg-danger/10 border-danger/20 text-danger" 
                              : "bg-success/10 border-success/20 text-success"
                            }
                          `}
                        >
                          {row.isBullying ? row.category : "Safe"}
                        </span>
                      </td>
                      <td className="py-4 px-6">
                        <span className={`px-2.5 py-0.5 rounded-md border text-label font-bold uppercase ${severityColors[row.severity]}`}>
                          {row.severity}
                        </span>
                      </td>
                      <td className="py-4 px-6 font-mono font-bold text-text-main">{row.toxicityScore}%</td>
                      <td className="py-4 px-6">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => setSelectedScan(row)}
                            className="p-2 rounded-lg border border-glass bg-surface-glass text-text-sub hover:text-primary transition-colors cursor-pointer"
                            title="View Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => void handleDeleteRecord(row.id)}
                            className="p-2 rounded-lg border border-danger/15 bg-danger/5 hover:bg-danger/15 text-danger transition-colors cursor-pointer"
                            title="Delete Record"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {records.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-text-sub">
                        No scanning log entries found matching selected parameters.
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Table Pagination footer */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-glass px-6 py-4 text-sm font-semibold text-text-sub bg-slate-900/10 light:bg-slate-50/10">
            <span>
              Showing <span className="text-text-main font-bold">{startIndex + 1}</span> to{" "}
              <span className="text-text-main font-bold">
                {Math.min(startIndex + pagination.pageSize, pagination.totalItems)}
              </span>{" "}
              of <span className="text-text-main font-bold">{pagination.totalItems}</span> logs
            </span>

            <div className="flex gap-2">
              <button
                disabled={!pagination.hasPrev}
                onClick={() => handlePageChange(currentPage - 1)}
                className="p-1.5 rounded-lg border border-glass bg-surface-glass hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                disabled={!pagination.hasNext}
                onClick={() => handlePageChange(currentPage + 1)}
                className="p-1.5 rounded-lg border border-glass bg-surface-glass hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </GlassCard>

      {/* Details View Modal */}
      {selectedScan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-950/80 backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]">
          <div className="w-full max-w-lg">
            <GlassCard glow glowColor={selectedScan.isBullying ? "danger" : "success"} className="p-6 text-left relative flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
              {/* Close Button */}
              <button
                onClick={() => setSelectedScan(null)}
                className="absolute top-5 right-5 p-1 rounded-lg border border-glass bg-surface-glass text-text-sub hover:text-text-main transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 mb-1">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-primary to-secondary flex items-center justify-center">
                  <FileText className="w-4.5 h-4.5 text-white" />
                </div>
                <div className="flex flex-col text-left">
                  <h3 className="heading-card font-bold text-text-main">Audit Scan Report</h3>
                  <span className="text-label text-text-sub font-mono font-medium">{selectedScan.id} | {selectedScan.timestamp}</span>
                </div>
              </div>

              {/* Text Content */}
              <div className="flex flex-col gap-1.5">
                <span className="text-label font-bold text-text-sub uppercase tracking-wider">Scanned content:</span>
                <div className="p-3.5 rounded-xl border border-glass bg-slate-900/30 light:bg-slate-50/30 text-body font-mono text-text-main max-h-36 overflow-y-auto leading-relaxed select-all">
                  "{selectedScan.content}"
                </div>
              </div>

              {/* Model Scores Grid */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/20 text-center">
                  <span className="text-label text-text-sub font-bold block uppercase tracking-wider">Toxicity</span>
                  <span className="text-2xl font-black text-text-main font-mono">{selectedScan.toxicityScore}%</span>
                </div>
                <div className="p-3 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/20 text-center">
                  <span className="text-label text-text-sub font-bold block uppercase tracking-wider">Confidence</span>
                  <span className="text-2xl font-black text-text-main font-mono">{selectedScan.confidence}%</span>
                </div>
                <div className="p-3 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/20 text-center">
                  <span className="text-label text-text-sub font-bold block uppercase tracking-wider">Severity</span>
                  <span className="text-body font-extrabold text-danger block mt-1 uppercase truncate">{selectedScan.severity}</span>
                </div>
              </div>

              {/* Metrics lists */}
              <div className="flex flex-col gap-3 text-body border-b border-glass pb-3">
                <div className="flex justify-between">
                  <span className="text-text-sub font-semibold">Classification Type:</span>
                  <span className="text-text-main font-bold font-mono uppercase">{selectedScan.type}</span>
                </div>
                {selectedScan.type === "ocr" && selectedScan.ocrImageName && (
                  <div className="flex justify-between gap-4">
                    <span className="text-text-sub font-semibold">Source Screenshot:</span>
                    <span className="text-text-main font-mono text-right truncate">
                      {selectedScan.ocrImageName}
                      {typeof selectedScan.ocrConfidence === "number"
                        ? ` (${selectedScan.ocrConfidence}% OCR)`
                        : ""}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-text-sub font-semibold">Language Filter:</span>
                  <span className="text-text-main font-bold">{selectedScan.language}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-sub font-semibold">Bullying Category:</span>
                  <span className="text-text-main font-bold">
                    {selectedScan.categories && selectedScan.categories.length > 0
                      ? selectedScan.categories.join(", ")
                      : selectedScan.category}
                  </span>
                </div>
                {selectedScan.emotion && (
                  <div className="flex justify-between">
                    <span className="text-text-sub font-semibold">Emotion Signature:</span>
                    <span className="text-text-main font-bold inline-flex items-center gap-1">
                      <Smile className="w-4 h-4 text-accent" /> {selectedScan.emotion}
                    </span>
                  </div>
                )}
              </div>

              {/* Explainable AI */}
              <div className="p-3.5 rounded-xl border border-glass bg-slate-900/35 light:bg-slate-50/35 text-body leading-relaxed text-text-sub">
                <span className="font-bold text-text-main flex items-center gap-1.5 mb-1">
                  <Brain className="w-4 h-4 text-primary" /> AI Classification Logic
                </span>
                {selectedScan.explanation}
              </div>

              {/* Safe rewrite suggestion */}
              {selectedScan.isBullying && selectedScan.safeRewrite && (
                <div className="p-3.5 rounded-xl border border-success/25 bg-success/5 flex flex-col gap-2 relative">
                  <div className="flex justify-between items-center">
                    <span className="text-label font-bold text-success uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> AI Safe Suggestion
                    </span>
                    <button
                      onClick={() => handleCopyRewrite(selectedScan.safeRewrite)}
                      className="p-1 rounded-lg border border-success/25 text-success bg-white/5 hover:bg-success/15 transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-body text-text-main font-medium italic">
                    "{selectedScan.safeRewrite}"
                  </p>
                </div>
              )}

              {/* Close CTAs */}
              <div className="flex justify-end gap-2 border-t border-glass pt-4">
                <button
                  onClick={() => setSelectedScan(null)}
                  className="px-5 py-2.5 rounded-xl border border-glass bg-surface-glass text-nav font-bold text-text-main hover:border-primary/25 transition-all cursor-pointer"
                >
                  Dismiss
                </button>
                <button
                  onClick={() => void handleDownloadScanReport()}
                  disabled={isDownloadingReport}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary to-secondary text-nav font-bold text-white hover:opacity-90 shadow-sm transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isDownloadingReport ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" /> Downloading...
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" /> Download Report
                    </>
                  )}
                </button>
              </div>
            </GlassCard>
          </div>
        </div>
      )}
    </div>
  );
};
