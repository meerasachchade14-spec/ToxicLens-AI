
import React from "react";
import { useApp } from "../context/AppContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  ShieldCheck,
  Lock,
  ArrowLeft,
  LogIn,
  ShieldAlert,
} from "lucide-react";

export const AdminPortal: React.FC = () => {
  const { setView } = useApp();

  return (
    <div className="min-h-screen bg-bg-base dot-grid flex items-center justify-center px-5 py-12">
      <div className="absolute top-8 left-8">
        <button
          onClick={() => setView("landing")}
          className="flex items-center gap-2 text-text-sub hover:text-primary transition-colors font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>
      </div>

      <div className="w-full max-w-lg">
        <GlassCard className="p-8 md:p-10 text-center flex flex-col items-center gap-6">
          <div className="w-20 h-20 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
            <ShieldCheck className="w-10 h-10 text-primary" />
          </div>

          <div>
            <span className="text-sm font-bold uppercase tracking-widest text-primary">
              ToxicLens AI
            </span>

            <h1 className="heading-main font-extrabold text-text-main mt-3">
              Admin Portal
            </h1>

            <p className="text-body text-text-sub mt-3 leading-relaxed">
              Secure administrative access to the ToxicLens AI platform.
              Only authorized administrators can access the admin dashboard.
            </p>
          </div>

          <div className="w-full p-4 rounded-xl border border-glass bg-surface-glass flex items-center gap-3 text-left">
            <Lock className="w-5 h-5 text-primary shrink-0" />
            <div>
              <p className="text-sm font-bold text-text-main">
                Restricted Access
              </p>
              <p className="text-xs text-text-sub mt-1">
                Administrator authentication is required.
              </p>
            </div>
          </div>

          <button
            onClick={() => setView("login")}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-primary to-secondary text-white font-bold hover:opacity-90 transition-all shadow-lg shadow-primary/20"
          >
            <LogIn className="w-5 h-5" />
            Admin Login
          </button>

          <p className="text-xs text-text-sub">
            <ShieldAlert className="w-3.5 h-3.5 inline mr-1" />
            Authorized administrators only.
          </p>
        </GlassCard>
      </div>
    </div>
  );
};
