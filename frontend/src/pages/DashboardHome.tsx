
import React from "react";
import { useApp } from "../context/AppContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  Activity,
  Shield,
  ShieldAlert,
  Sparkles,
  FileText,
  Settings,
  Clock,
  ArrowUpRight,
  Zap,
  AlertTriangle,
  CheckCircle2,
  ScanSearch,
  Image,
  BrainCircuit,
  Gauge,
  TrendingUp,
  CircleDot,
  ChevronDown,
  Bell,
  Search,
  Radar,
  Network,
  LockKeyhole,
  Cpu,
  Layers3,
  Eye,
  ShieldCheck,
} from "lucide-react";

const severityColors: Record<string, string> = {
  Low: "#06B6D4",
  Medium: "#8B5CF6",
  High: "#F59E0B",
  Extreme: "#EF4444",
};

const severityClasses: Record<string, string> = {
  Low: "text-cyan-400 bg-cyan-400/10 border-cyan-400/20",
  Medium: "text-violet-400 bg-violet-400/10 border-violet-400/20",
  High: "text-amber-400 bg-amber-400/10 border-amber-400/20",
  Extreme: "text-red-400 bg-red-400/10 border-red-400/20",
};

type PanelProps = {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

const Panel: React.FC<PanelProps> = ({
  title,
  subtitle,
  icon,
  action,
  children,
  className = "",
}) => (
  <GlassCard
    className={`relative overflow-hidden p-5 md:p-6 border border-white/[0.08] bg-[#11172D]/80 shadow-[0_12px_45px_rgba(0,0,0,0.16)] ${className}`}
  >
    <div className="flex items-start justify-between gap-3 mb-5">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {icon && <span className="text-primary">{icon}</span>}
          <h2 className="text-lg md:text-xl font-bold text-text-main">
            {title}
          </h2>
        </div>
        {subtitle && (
          <p className="text-sm text-text-sub mt-1">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
    {children}
  </GlassCard>
);

/* Severity donut chart */
const SeverityDonut: React.FC<{
  values: { label: string; value: number; color: string }[];
}> = ({ values }) => {
  const total = values.reduce((sum, item) => sum + item.value, 0);
  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-7 py-3">
      <div className="relative w-48 h-48 shrink-0">
        <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="rgba(148,163,184,0.12)"
            strokeWidth="17"
          />
          {total > 0 &&
            values.map((item) => {
              const length = (item.value / total) * circumference;
              const currentOffset = offset;
              offset += length;

              return (
                <circle
                  key={item.label}
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke={item.color}
                  strokeWidth="17"
                  strokeDasharray={`${Math.max(0, length - 3)} ${circumference}`}
                  strokeDashoffset={-currentOffset}
                  strokeLinecap="round"
                  className="transition-all duration-700"
                />
              );
            })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-extrabold text-text-main">
            {total.toLocaleString()}
          </span>
          <span className="text-xs uppercase tracking-widest text-text-sub mt-1">
            Records
          </span>
        </div>
      </div>

      <div className="w-full max-w-[220px] space-y-4">
        {values.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span className="text-sm text-text-sub">{item.label}</span>
            </div>
            <span className="text-sm font-bold text-text-main tabular-nums">
              {item.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* Recent analysis severity graph */
const SeverityPattern: React.FC<{
  history: any[];
}> = ({ history }) => {
  const records = [...history].slice(0, 12).reverse();
  const severityValue: Record<string, number> = {
    Low: 1,
    Medium: 2,
    High: 3,
    Extreme: 4,
  };

  if (!records.length) {
    return (
      <div className="h-56 flex flex-col items-center justify-center text-center">
        <Activity className="w-9 h-9 text-text-sub/40 mb-3" />
        <p className="text-sm text-text-sub">
          Analysis activity will appear here.
        </p>
      </div>
    );
  }

  const points = records.map((item, index) => {
    const value = item.isBullying
      ? severityValue[item.severity] || 2
      : 1;

    return {
      x: 30 + (index * 540) / Math.max(records.length - 1, 1),
      y: 175 - value * 36,
    };
  });

  const path = points
    .map((point, index) =>
      `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`
    )
    .join(" ");

  const areaPath = `${path} L ${points[points.length - 1].x} 190 L ${points[0].x} 190 Z`;

  return (
    <div className="w-full">
      <div className="flex items-center gap-4 mb-3 flex-wrap">
        {[
          { name: "Safe", color: "#06B6D4" },
          { name: "Medium", color: "#8B5CF6" },
          { name: "High", color: "#F59E0B" },
          { name: "Extreme", color: "#EF4444" },
        ].map((item) => (
          <div key={item.name} className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            <span className="text-xs text-text-sub">{item.name}</span>
          </div>
        ))}
      </div>

      <svg
        viewBox="0 0 600 220"
        preserveAspectRatio="none"
        className="w-full h-52 overflow-visible"
      >
        <defs>
          <linearGradient id="toxicArea" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="toxicLine" x1="0" x2="1">
            <stop offset="0%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
        </defs>

        {[35, 80, 125, 170].map((y) => (
          <line
            key={y}
            x1="20"
            x2="580"
            y1={y}
            y2={y}
            stroke="rgba(148,163,184,0.14)"
            strokeDasharray="4 5"
          />
        ))}

        <path d={areaPath} fill="url(#toxicArea)" />
        <path
          d={path}
          fill="none"
          stroke="url(#toxicLine)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((point, index) => (
          <circle
            key={index}
            cx={point.x}
            cy={point.y}
            r="4"
            fill="#8B5CF6"
            stroke="#11172D"
            strokeWidth="2"
          />
        ))}
      </svg>

      <div className="flex justify-between text-xs text-text-sub mt-1">
        <span>Earlier records</span>
        <span>Latest records</span>
      </div>
      <p className="text-xs text-text-sub mt-3">
        Severity pattern across the latest {records.length} stored analyses.
        This is not a time-based prediction.
      </p>
    </div>
  );
};

/* Accuracy gauge */
const IntegrityGauge: React.FC<{ value: number }> = ({ value }) => {
  const safeValue = Math.min(100, Math.max(0, value));

  return (
    <div className="flex flex-col items-center py-2">
      <div className="relative w-56 h-36 overflow-hidden">
        <svg viewBox="0 0 220 125" className="w-full h-full">
          <defs>
            <linearGradient id="integrityGradient">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#06B6D4" />
            </linearGradient>
          </defs>
          <path
            d="M 25 110 A 85 85 0 0 1 195 110"
            fill="none"
            stroke="rgba(148,163,184,0.15)"
            strokeWidth="15"
            strokeLinecap="round"
          />
          <path
            d="M 25 110 A 85 85 0 0 1 195 110"
            fill="none"
            stroke="url(#integrityGradient)"
            strokeWidth="15"
            strokeLinecap="round"
            pathLength="100"
            strokeDasharray={`${safeValue} 100`}
          />
        </svg>

        <div className="absolute inset-x-0 bottom-1 flex flex-col items-center">
          <span className="text-4xl font-extrabold text-text-main">
            {safeValue}%
          </span>
          <span className="text-xs text-text-sub">Reported accuracy</span>
        </div>
      </div>

      <div className="w-full grid grid-cols-2 gap-3 mt-4">
        <div className="rounded-xl bg-white/[0.035] border border-white/[0.07] p-3">
          <p className="text-xs text-text-sub">Model status</p>
          <p className="text-sm font-bold text-text-main mt-1">
            {safeValue > 0 ? "Accuracy reported" : "Not available"}
          </p>
        </div>
        <div className="rounded-xl bg-white/[0.035] border border-white/[0.07] p-3">
          <p className="text-xs text-text-sub">Data source</p>
          <p className="text-sm font-bold text-text-main mt-1">
            App statistics
          </p>
        </div>
      </div>
    </div>
  );
};

/* Abstract detection pipeline visual */
const DetectionTopology = () => {
  const nodes = [
    { icon: Image, label: "Input", detail: "Text / Image", x: "8%", y: "36%" },
    { icon: Layers3, label: "Processing", detail: "Preprocessing", x: "36%", y: "10%" },
    { icon: BrainCircuit, label: "AI Engine", detail: "NLP Analysis", x: "36%", y: "64%" },
    { icon: Radar, label: "Detection", detail: "Classification", x: "69%", y: "36%" },
  ];

  return (
    <div className="relative min-h-[230px] rounded-xl overflow-hidden border border-white/[0.07] bg-[#080E20]">
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            "linear-gradient(rgba(99,102,241,.15) 1px, transparent 1px), linear-gradient(90deg, rgba(99,102,241,.15) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />

      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(99,102,241,0.18),transparent_65%)]" />

      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 500 230"
        preserveAspectRatio="none"
      >
        <path
          d="M 70 115 L 180 65 L 300 115 L 425 115"
          fill="none"
          stroke="#6366F1"
          strokeWidth="2"
          strokeDasharray="6 5"
        />
        <path
          d="M 70 115 L 180 165 L 300 115"
          fill="none"
          stroke="#06B6D4"
          strokeWidth="2"
          strokeDasharray="6 5"
        />
        <circle cx="180" cy="65" r="4" fill="#8B5CF6" />
        <circle cx="180" cy="165" r="4" fill="#06B6D4" />
        <circle cx="300" cy="115" r="5" fill="#6366F1" />
      </svg>

      {nodes.map((node) => {
        const Icon = node.icon;

        return (
          <div
            key={node.label}
            className="absolute z-10 -translate-y-1/2 w-[27%] sm:w-[24%] flex flex-col items-center text-center"
            style={{ left: node.x, top: node.y }}
          >
            <div className="w-11 h-11 rounded-xl border border-primary/40 bg-[#172143] flex items-center justify-center text-cyan-300 shadow-[0_0_22px_rgba(99,102,241,0.2)]">
              <Icon className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-white mt-2">
              {node.label}
            </span>
            <span className="text-[10px] text-slate-400 mt-0.5">
              {node.detail}
            </span>
          </div>
        );
      })}

      <div className="absolute bottom-3 left-3 flex items-center gap-2 text-[10px] text-slate-400">
        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
        ToxicLens analysis workflow
      </div>
    </div>
  );
};

export const DashboardHome: React.FC = () => {
  const { scanStats, history, setView } = useApp();

  const totalScans = Number(scanStats.totalScans) || 0;
  const safeCount = Number(scanStats.safeCount) || 0;
  const bullyingCount = Number(scanStats.bullyingCount) || 0;
  const accuracy = Math.min(
    100,
    Math.max(0, Number(scanStats.accuracy) || 0)
  );

  const recentHistory = history.slice(0, 5);

  const severityCounts = {
    Low: history.filter((item) => item.severity === "Low").length,
    Medium: history.filter((item) => item.severity === "Medium").length,
    High: history.filter((item) => item.severity === "High").length,
    Extreme: history.filter((item) => item.severity === "Extreme").length,
  };

  const severityData = [
    { label: "Low", value: severityCounts.Low, color: severityColors.Low },
    { label: "Medium", value: severityCounts.Medium, color: severityColors.Medium },
    { label: "High", value: severityCounts.High, color: severityColors.High },
    { label: "Extreme", value: severityCounts.Extreme, color: severityColors.Extreme },
  ];

  const kpis = [
    {
      title: "Total Analyses",
      value: totalScans,
      change: "All recorded scans",
      icon: Activity,
      gradient: "from-indigo-600/35 via-violet-600/20 to-[#17172F]",
      iconColor: "text-violet-300",
    },
    {
      title: "Safe Content",
      value: safeCount,
      change: "Classified as safe",
      icon: ShieldCheck,
      gradient: "from-cyan-600/30 via-blue-600/15 to-[#111D32]",
      iconColor: "text-cyan-300",
    },
    {
      title: "Flagged Content",
      value: bullyingCount,
      change: "Potentially harmful",
      icon: ShieldAlert,
      gradient: "from-fuchsia-600/25 via-purple-600/20 to-[#20152F]",
      iconColor: "text-fuchsia-300",
    },
    {
      title: "Model Accuracy",
      value: `${accuracy}%`,
      change: "Reported accuracy",
      icon: BrainCircuit,
      gradient: "from-blue-600/25 via-indigo-600/20 to-[#111B36]",
      iconColor: "text-blue-300",
    },
  ];

  const navigate = (view: string) => setView(view as any);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#090E20] text-white">
      <div className="relative min-h-full p-4 md:p-6 xl:p-7 space-y-6">

        {/* Ambient command-center background */}
        <div className="fixed pointer-events-none top-0 right-0 w-[480px] h-[480px] bg-indigo-600/[0.09] blur-[150px] rounded-full" />
        <div className="fixed pointer-events-none bottom-0 left-1/3 w-[400px] h-[400px] bg-cyan-500/[0.05] blur-[140px] rounded-full" />

        <div className="relative z-10 space-y-6">

          {/* TOP COMMAND BAR */}
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-400 mb-2">
                <span>Command Center</span>
                <span>/</span>
                <span className="text-violet-300">Overview</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
                Cybersecurity Command Center
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                Your centralized AI-powered content safety monitoring workspace.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden md:flex items-center gap-2 px-3 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-sm text-slate-300">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                ToxicLens Workspace
              </div>

              <button
                onClick={() => navigate("reports")}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-sm font-bold shadow-lg shadow-indigo-900/30 transition-all"
              >
                <FileText className="w-4 h-4" />
                Reports
              </button>

              <button
                onClick={() => navigate("settings")}
                aria-label="Settings"
                className="p-3 rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 hover:text-white hover:border-violet-400/40 transition-all"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* KPI METRICS */}
          <section className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4">
            {kpis.map((item) => {
              const Icon = item.icon;

              return (
                <div
                  key={item.title}
                  className={`relative overflow-hidden rounded-2xl border border-white/[0.09] bg-gradient-to-br ${item.gradient} p-5 shadow-[0_12px_35px_rgba(0,0,0,0.18)] group hover:border-white/20 transition-all`}
                >
                  <div className="absolute -right-7 -top-8 w-32 h-32 rounded-full bg-white/[0.04] blur-2xl group-hover:bg-white/[0.08] transition-all" />

                  <div className="relative flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-[0.14em] font-bold text-slate-300">
                        {item.title}
                      </p>
                      <p className="text-3xl md:text-4xl font-extrabold text-white mt-4 tracking-tight tabular-nums">
                        {typeof item.value === "number"
                          ? item.value.toLocaleString()
                          : item.value}
                      </p>
                      <p className="text-xs text-slate-400 mt-2">
                        {item.change}
                      </p>
                    </div>

                    <div className={`p-3 rounded-xl bg-black/20 border border-white/[0.08] ${item.iconColor}`}>
                      <Icon className="w-6 h-6" />
                    </div>
                  </div>

                  <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-white/30 to-transparent" />
                </div>
              );
            })}
          </section>

          {/* ALERTS + ANALYSIS ACTIVITY */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">

            <div className="xl:col-span-4">
              <Panel
                title="Alerts by Severity"
                subtitle="Distribution of recorded flagged analyses"
                icon={<ShieldAlert className="w-5 h-5" />}
                action={
                  <button
                    onClick={() => navigate("history")}
                    className="text-xs text-violet-300 hover:text-white"
                  >
                    View history
                  </button>
                }
                className="h-full"
              >
                {history.length > 0 ? (
                  <SeverityDonut values={severityData} />
                ) : (
                  <div className="h-48 flex flex-col items-center justify-center text-center">
                    <CircleDot className="w-10 h-10 text-slate-600 mb-3" />
                    <p className="text-sm text-slate-400">
                      No alert records yet
                    </p>
                  </div>
                )}
                <div className="mt-4 pt-4 border-t border-white/[0.07] flex justify-between text-xs text-slate-400">
                  <span>Flagged records in history</span>
                  <span className="text-white font-bold">{history.filter((item) => item.isBullying).length}</span>
                </div>
              </Panel>
            </div>

            <div className="xl:col-span-8">
              <Panel
                title="Analysis Severity Pattern"
                subtitle="Severity distribution across your latest stored analyses"
                icon={<Activity className="w-5 h-5" />}
                action={
                  <span className="flex items-center gap-1.5 rounded-lg bg-violet-500/10 border border-violet-500/20 px-3 py-1.5 text-xs text-violet-300">
                    <Zap className="w-3.5 h-3.5" />
                    Analysis stream
                  </span>
                }
                className="h-full"
              >
                <SeverityPattern history={history} />
              </Panel>
            </div>
          </section>

          {/* SYSTEM INTEGRITY + PREDICTIVE ANALYTICS + TOPOLOGY */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">

            <div className="xl:col-span-4">
              <Panel
                title="System Integrity"
                subtitle="AI model performance overview"
                icon={<Gauge className="w-5 h-5" />}
                action={
                  <span className="text-[10px] uppercase tracking-wider text-cyan-300 bg-cyan-400/10 border border-cyan-400/20 rounded-md px-2 py-1">
                    Model metric
                  </span>
                }
                className="h-full"
              >
                <IntegrityGauge value={accuracy} />
              </Panel>
            </div>

            <div className="xl:col-span-4">
              <Panel
                title="Predictive Threat Modeling"
                subtitle="Current content-risk intelligence"
                icon={<BrainCircuit className="w-5 h-5" />}
                className="h-full"
                action={<Sparkles className="w-4 h-4 text-violet-300" />}
              >
                <div className="space-y-3">
                  <div className="rounded-xl bg-white/[0.035] border border-white/[0.07] p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-slate-400">Safe analyses</span>
                      <ShieldCheck className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div className="flex items-end justify-between">
                      <span className="text-2xl font-bold text-white">{safeCount}</span>
                      <span className="text-xs text-cyan-300">Safe</span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-white/[0.035] border border-white/[0.07] p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-slate-400">Flagged analyses</span>
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="flex items-end justify-between">
                      <span className="text-2xl font-bold text-white">{bullyingCount}</span>
                      <span className="text-xs text-amber-300">Flagged</span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-violet-500/[0.09] border border-violet-400/20">
                    <div className="flex items-center gap-2 text-violet-300 mb-1.5">
                      <Sparkles className="w-4 h-4" />
                      <span className="text-xs font-bold">AI Insight</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Review flagged records and their severity levels to
                      understand the content-risk patterns in your history.
                      Forecasting requires additional historical trend data.
                    </p>
                  </div>
                </div>
              </Panel>
            </div>

            <div className="xl:col-span-4">
              <Panel
                title="Detection Topology"
                subtitle="ToxicLens AI analysis workflow"
                icon={<Network className="w-5 h-5" />}
                className="h-full"
                action={<Radar className="w-4 h-4 text-cyan-300" />}
              >
                <DetectionTopology />

                <div className="grid grid-cols-2 gap-2 mt-3">
                  <div className="flex items-center gap-2 rounded-lg bg-white/[0.035] border border-white/[0.07] p-2.5">
                    <LockKeyhole className="w-4 h-4 text-cyan-300" />
                    <span className="text-xs text-slate-300">Content safety</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white/[0.035] border border-white/[0.07] p-2.5">
                    <Cpu className="w-4 h-4 text-violet-300" />
                    <span className="text-xs text-slate-300">AI processing</span>
                  </div>
                </div>
              </Panel>
            </div>
          </section>

          {/* RECENT ACTIVITY + QUICK ACTIONS */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">

            <div className="xl:col-span-8">
              <Panel
                title="Recent Detection Activity"
                subtitle="Latest content analyses from your history"
                icon={<Clock className="w-5 h-5" />}
                action={
                  <button
                    onClick={() => navigate("history")}
                    className="flex items-center gap-1 text-xs font-semibold text-violet-300 hover:text-white"
                  >
                    View all <ArrowUpRight className="w-4 h-4" />
                  </button>
                }
                className="h-full"
              >
                <div className="space-y-2">
                  {recentHistory.length > 0 ? (
                    recentHistory.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center gap-3 p-3 rounded-xl border border-transparent hover:border-white/[0.08] hover:bg-white/[0.035] transition-all"
                      >
                        <div
                          className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${
                            log.isBullying
                              ? "bg-rose-500/10 text-rose-400"
                              : "bg-cyan-500/10 text-cyan-400"
                          }`}
                        >
                          {log.isBullying ? (
                            <AlertTriangle className="w-5 h-5" />
                          ) : (
                            <CheckCircle2 className="w-5 h-5" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            {log.content}
                          </p>
                          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {log.timestamp}
                          </p>
                        </div>

                        <span
                          className={`text-[10px] md:text-xs font-bold px-2.5 py-1 rounded-full border shrink-0 ${
                            log.isBullying
                              ? severityClasses[log.severity] || severityClasses.Medium
                              : "text-cyan-300 bg-cyan-400/10 border-cyan-400/20"
                          }`}
                        >
                          {log.isBullying
                            ? log.severity || log.category || "Flagged"
                            : "Safe"}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="py-12 text-center">
                      <Activity className="w-10 h-10 text-slate-600 mx-auto mb-3" />
                      <p className="text-sm font-semibold text-white">
                        No detection activity
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Your latest analyses will appear here.
                      </p>
                    </div>
                  )}
                </div>
              </Panel>
            </div>

            <div className="xl:col-span-4">
              <Panel
                title="Quick Actions"
                subtitle="Launch a detection workflow"
                icon={<Zap className="w-5 h-5" />}
                className="h-full"
              >
                <div className="space-y-3">
                  <button
                    onClick={() => navigate("detection")}
                    className="w-full flex items-center gap-3 p-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-lg shadow-indigo-950/30 transition-all text-left group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                      <ScanSearch className="w-5 h-5 text-white" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-white">Text Detection</p>
                      <p className="text-xs text-indigo-100 mt-1">
                        Analyze text and comments
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-white group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                  </button>

                  <button
                    onClick={() => navigate("ocr")}
                    className="w-full flex items-center gap-3 p-4 rounded-xl border border-white/[0.09] bg-white/[0.035] hover:bg-cyan-500/[0.07] hover:border-cyan-400/30 transition-all text-left group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/10 flex items-center justify-center">
                      <Image className="w-5 h-5 text-cyan-300" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-white">OCR Detection</p>
                      <p className="text-xs text-slate-400 mt-1">
                        Scan screenshots and images
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-cyan-300 transition-colors" />
                  </button>

                  <button
                    onClick={() => navigate("reports")}
                    className="w-full flex items-center gap-3 p-4 rounded-xl border border-white/[0.09] bg-white/[0.035] hover:bg-violet-500/[0.07] hover:border-violet-400/30 transition-all text-left group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-violet-500/10 flex items-center justify-center">
                      <FileText className="w-5 h-5 text-violet-300" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-white">Reports</p>
                      <p className="text-xs text-slate-400 mt-1">
                        Review and export reports
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-violet-300 transition-colors" />
                  </button>
                </div>

                <div className="mt-5 p-4 rounded-xl border border-violet-400/20 bg-gradient-to-br from-violet-500/10 to-cyan-500/[0.04]">
                  <div className="flex items-center gap-2 mb-2">
                    <Shield className="w-5 h-5 text-violet-300" />
                    <span className="text-sm font-bold text-white">
                      Stay Safe Online
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-400">
                    Detect harmful interactions and encourage safer digital
                    communication with ToxicLens AI.
                  </p>
                </div>
              </Panel>
            </div>
          </section>

          {/* FOOTER */}
          <footer className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-white/[0.08] pt-4 pb-2">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Shield className="w-4 h-4 text-violet-400" />
              ToxicLens AI · Cybersecurity Command Center
            </div>
            <span className="text-xs text-slate-500">
              Content safety monitoring workspace
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
};
