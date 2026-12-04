
import React from "react";
import { useApp, type ViewType } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";
import {
  LayoutDashboard,
  MessageSquare,
  Scan,
  History,
  FilePieChart,
  UserCircle,
  Settings,
  ShieldAlert,
  LogOut,
  Sun,
  Moon,
  Sparkles,
  Activity,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";

export const Sidebar: React.FC = () => {
  const { user, currentView, setView, logoutUser, scanStats } = useApp();
  const { theme, toggleTheme } = useTheme();

  if (!user) return null;

  const menuGroups = [
    {
      title: "MONITORING",
      items: [
        {
          label: "Command Center",
          view: "dashboard" as ViewType,
          icon: <LayoutDashboard />,
        },
        {
          label: "Text Detection",
          view: "detection" as ViewType,
          icon: <MessageSquare />,
        },
        {
          label: "OCR Detection",
          view: "ocr" as ViewType,
          icon: <Scan />,
        },
      ],
    },
    {
      title: "INTELLIGENCE",
      items: [
        {
          label: "History Logs",
          view: "history" as ViewType,
          icon: <History />,
        },
        {
          label: "Reports & Analytics",
          view: "reports" as ViewType,
          icon: <FilePieChart />,
        },
      ],
    },
    {
      title: "ACCOUNT",
      items: [
        {
          label: "My Profile",
          view: "profile" as ViewType,
          icon: <UserCircle />,
        },
        {
          label: "Settings",
          view: "settings" as ViewType,
          icon: <Settings />,
        },
      ],
    },
  ];

  const quotaLimit = 5000;
  const quotaUsed = scanStats.totalScans;
  const quotaPercentage = Math.min(
    100,
    Math.max(0, Math.round((quotaUsed / quotaLimit) * 100))
  );

  const circumference = 113.1;
  const dashOffset =
    circumference - (circumference * quotaPercentage) / 100;

  const renderNavigationItem = (
    item: {
      label: string;
      view: ViewType;
      icon: React.ReactNode;
    }
  ) => {
    const isActive = currentView === item.view;

    return (
      <button
        key={item.view}
        onClick={() => setView(item.view)}
        aria-current={isActive ? "page" : undefined}
        className={`
          group relative w-full flex items-center gap-3
          px-3.5 py-3 rounded-xl text-left
          transition-all duration-200 cursor-pointer
          ${
            isActive
              ? "bg-gradient-to-r from-primary/25 via-primary/15 to-secondary/10 border border-primary/30 text-text-main shadow-[0_0_22px_var(--primary-glow)]"
              : "border border-transparent text-text-sub hover:text-text-main hover:bg-white/5 light:hover:bg-slate-100"
          }
        `}
      >
        {isActive && (
          <span className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-full bg-primary shadow-[0_0_10px_var(--primary)]" />
        )}

        <span
          className={`
            flex items-center justify-center w-9 h-9 rounded-lg
            transition-all duration-200
            ${
              isActive
                ? "bg-primary/20 text-primary"
                : "bg-white/5 light:bg-slate-100 text-text-sub group-hover:text-primary"
            }
          `}
        >
          {React.cloneElement(
            item.icon as React.ReactElement<{ className?: string }>,
            { className: "w-[18px] h-[18px]" }
          )}
        </span>

        <span className="flex-1 text-[14px] font-semibold tracking-wide">
          {item.label}
        </span>

        {isActive && (
          <ChevronRight className="w-4 h-4 text-primary" />
        )}
      </button>
    );
  };

  return (
    <aside className="w-[272px] min-w-[272px] h-screen flex flex-col border-r border-glass bg-[#0b1020] light:bg-white backdrop-blur-2xl flex-shrink-0 z-30">

      {/* BRAND HEADER */}
      <div
        onClick={() => setView("dashboard")}
        className="px-5 py-6 border-b border-glass flex items-center gap-3 cursor-pointer"
      >
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary via-secondary to-accent flex items-center justify-center shadow-lg shadow-primary/20">
          <ShieldAlert className="w-5 h-5 text-white" />
        </div>

        <div className="flex flex-col">
          <span className="text-[19px] font-extrabold tracking-tight text-text-main">
            ToxicLens <span className="text-primary">AI</span>
          </span>
          <span className="text-[10px] font-bold tracking-[0.2em] text-text-sub uppercase">
            Security Intelligence
          </span>
        </div>
      </div>

      {/* USER PROFILE */}
      <div className="px-4 pt-5 pb-4">
        <div className="rounded-xl border border-glass bg-white/[0.035] light:bg-slate-50 p-3 flex items-center gap-3">
          <div className="relative flex-shrink-0">
            {user.avatar ? (
              <img
                src={user.avatar}
                alt={user.name}
                className="w-10 h-10 rounded-xl object-cover border border-glass"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center text-white font-bold text-lg">
                {user.name.charAt(0).toUpperCase()}
              </div>
            )}

            <span className="absolute -right-1 -bottom-1 w-3 h-3 rounded-full bg-success border-2 border-[#0b1020] light:border-white" />
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-bold text-text-main truncate">
              {user.name}
            </p>
            <p className="text-[11px] text-text-sub mt-0.5 truncate">
              {user.role} Account
            </p>
          </div>

          <Activity className="w-4 h-4 text-success flex-shrink-0" />
        </div>
      </div>

      {/* NAVIGATION */}
      <nav className="flex-1 overflow-y-auto px-4 py-2 space-y-6">
        {menuGroups.map((group) => (
          <div key={group.title}>
            <p className="px-3 mb-2 text-[10px] font-extrabold tracking-[0.18em] text-text-sub/70">
              {group.title}
            </p>

            <div className="flex flex-col gap-1.5">
              {group.items.map(renderNavigationItem)}
            </div>
          </div>
        ))}

        {user.role === "Admin" && (
          <div>
            <p className="px-3 mb-2 text-[10px] font-extrabold tracking-[0.18em] text-text-sub/70">
              ADMINISTRATION
            </p>

            {renderNavigationItem({
              label: "Admin Console",
              view: "admin",
              icon: <ShieldAlert />,
            })}
          </div>
        )}
      </nav>

      {/* SYSTEM STATUS */}
      <div className="px-4 pb-3">
        <div className="rounded-xl border border-success/20 bg-success/[0.06] p-3">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
            <span className="text-[11px] font-bold tracking-wider text-success uppercase">
              System Status
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[12px] text-text-sub">
              Monitoring service
            </span>
            <span className="text-[11px] font-bold text-success">
              Active
            </span>
          </div>
        </div>
      </div>

      {/* QUOTA USAGE */}
      <div className="px-4 pb-4">
        <div className="rounded-xl border border-glass bg-white/[0.035] light:bg-slate-50 p-3.5">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4 text-primary" />
            <span className="text-[12px] font-bold text-text-main">
              Scan Usage
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-12 h-12 flex-shrink-0">
              <svg
                viewBox="0 0 44 44"
                className="w-full h-full -rotate-90"
              >
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="var(--border-color)"
                  strokeWidth="4"
                />

                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="4"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                  className="transition-all duration-500"
                />
              </svg>

              <span className="absolute inset-0 flex items-center justify-center text-[11px] font-extrabold text-text-main">
                {quotaPercentage}%
              </span>
            </div>

            <div className="flex flex-col min-w-0">
              <span className="text-[14px] font-bold text-text-main">
                {quotaUsed.toLocaleString()} / {quotaLimit.toLocaleString()}
              </span>
              <span className="text-[11px] text-text-sub mt-0.5">
                Total scans used
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM CONTROLS */}
      <div className="px-4 py-4 border-t border-glass flex items-center gap-2">
        <button
          onClick={toggleTheme}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-glass bg-white/[0.035] light:bg-slate-50 text-text-main hover:border-primary/30 hover:text-primary transition-all cursor-pointer text-[12px] font-bold"
        >
          {theme === "dark" ? (
            <>
              <Sun className="w-4 h-4" />
              Light Mode
            </>
          ) : (
            <>
              <Moon className="w-4 h-4" />
              Dark Mode
            </>
          )}
        </button>

        <button
          onClick={logoutUser}
          title="Log out"
          aria-label="Log out"
          className="w-10 h-10 flex items-center justify-center rounded-xl border border-danger/20 bg-danger/10 text-danger hover:bg-danger/20 transition-all cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
