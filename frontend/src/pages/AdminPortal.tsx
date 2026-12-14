import { ShieldCheck, ArrowLeft, LockKeyhole } from "lucide-react";
import { useApp } from "../context/AppContext";

const AdminPortal = () => {
  const { setView } = useApp();

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center px-6">
      <div className="w-full max-w-md rounded-2xl border border-indigo-500/20 bg-slate-900/80 p-8 text-center shadow-2xl">

        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/15">
          <ShieldCheck size={34} className="text-indigo-400" />
        </div>

        <h1 className="text-3xl font-bold mb-3">
          Admin Portal
        </h1>

        <p className="text-slate-400 mb-8">
          Secure access to the ToxicLens AI administration panel.
          Only authorized administrators can access the dashboard.
        </p>

        <button
          type="button"
          onClick={() => setView("admin-login")}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 font-semibold transition hover:bg-indigo-500"
        >
          <LockKeyhole size={18} />
          Admin Login
        </button>

        <button
          type="button"
          onClick={() => setView("landing")}
          className="mt-5 flex w-full items-center justify-center gap-2 text-sm text-slate-400 transition hover:text-white"
        >
          <ArrowLeft size={16} />
          Back to Home
        </button>

      </div>
    </div>
  );
};

export default AdminPortal;