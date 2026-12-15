import React, { useState } from "react";
import { useApp, type ScanRecord } from "../context/AppContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  MessageSquare, Sparkles, Mic, RefreshCw, Trash2, Copy, Download, Share2, Save,
  AlertTriangle, CheckCircle, Brain, Smile, Activity, BookmarkCheck, Info
} from "lucide-react";

const CATEGORY_REWRITE_GUIDANCE: Record<string, string> = {
  Threat:
    "Avoid threatening or intimidating language; state disagreements or boundaries calmly without implying harm.",
  "Identity-Based Hate":
    "Avoid targeting or generalizing individuals or groups based on identity; keep feedback focused on specific actions or ideas.",
  Insult:
    "Replace personal insults or name-calling with constructive, behavior-focused feedback.",
  Profanity:
    "Express frustration without abusive or profane language so your message remains respectful.",
  Harassment:
    "Focus on the specific topic or disagreement rather than attacking or demeaning the recipient.",
};

export const TextDetection: React.FC = () => {
  const {
    analyzeText,
    toggleSaveHistoryRecord,
    downloadDetectionPdf,
    showToast,
  } = useApp();
  const [inputText, setInputText] = useState("");
  const [selectedLang, setSelectedLang] = useState<"English" | "Hindi" | "Hinglish">(() => {
    const saved = localStorage.getItem("toxiclens_default_lang");
    if (saved === "English" || saved === "Hindi" || saved === "Hinglish") {
      return saved;
    }
    return "English";
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [result, setResult] = useState<ScanRecord | null>(null);

  const presets = [
    {
      text: "Hey, you are incredibly fat and ugly, you should delete your account.",
      label: "Body Shaming (EN)",
      lang: "English" as const,
    },
    {
      text: "This is a great product representation, can't wait for the production release!",
      label: "Constructive Feedback (EN)",
      lang: "English" as const,
    },
    {
      text: "Tu bahut bada bewakoof hai, tujhe kuch nahi pata.",
      label: "Insult (Hinglish)",
      lang: "Hinglish" as const,
    },
    {
      text: "Agar tumne firse mere posts par comment kiya, to tumhare liye achha nahi hoga. Mai tumhara address jaanta hu.",
      label: "Direct Threat (Hindi)",
      lang: "Hindi" as const,
    },
    {
      text: "Oh brilliant! Another delay. You guys are absolute geniuses. 🙄",
      label: "Sarcasm (EN)",
      lang: "English" as const,
    },
  ];

  const handleAnalyze = async () => {
    if (!inputText.trim()) {
      showToast("Please enter some text to analyze", "error");
      return;
    }

    if (isAnalyzing) return;

    setIsAnalyzing(true);
    setResult(null);

    try {
      const scanResult = await analyzeText(inputText, selectedLang);
      if (scanResult) {
        setResult(scanResult);
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleClear = () => {
    setInputText("");
    setResult(null);
    showToast("Cleared inputs.", "info");
  };

  const handlePresetSelect = (preset: typeof presets[0]) => {
    setInputText(preset.text);
    setSelectedLang(preset.lang);
    setResult(null);
    showToast(`Loaded: ${preset.label}`, "info");
  };

  // Browser Speech-to-Text input (no mock transcript fallback)
  const handleVoiceInput = () => {
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };

    const SpeechRecognitionCtor =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      showToast("Voice input is not supported in this browser.", "error");
      return;
    }

    if (isRecording) {
      setIsRecording(false);
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = selectedLang === "Hindi" ? "hi-IN" : "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript.trim()) {
        setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        showToast("Voice input captured.", "success");
      }
    };
    recognition.onerror = () => {
      setIsRecording(false);
      showToast("Unable to capture voice input.", "error");
    };
    recognition.onend = () => {
      setIsRecording(false);
    };

    setIsRecording(true);
    showToast("Listening... Speak now.", "info");
    recognition.start();
  };

  const handleCopyRewrite = () => {
    if (result && result.safeRewrite) {
      navigator.clipboard.writeText(result.safeRewrite);
      showToast("Safe rewrite copied to clipboard!", "success");
    }
  };

  const handleDownload = async () => {
    if (!result || isDownloadingReport) return;
    setIsDownloadingReport(true);
    try {
      await downloadDetectionPdf(result.id);
    } finally {
      setIsDownloadingReport(false);
    }
  };

  const handleShare = async () => {
    if (!result || isSharing) return;
    setIsSharing(true);

    const categoriesText =
      result.categories && result.categories.length > 0
        ? result.categories.join(", ")
        : result.category;

    // Share only sanitized analysis metrics without exposing private user info or public URLs.
    const shareText = [
      "ToxicLens AI Detection Summary",
      `Outcome: ${result.isBullying ? "Cyberbullying / Toxic" : "Safe Content"}`,
      `Category: ${categoriesText}`,
      `Severity: ${result.severity}`,
      `Toxicity Score: ${result.toxicityScore}% | Confidence: ${result.confidence}%`,
      `Language: ${result.language}`,
      result.explanation ? `Summary: ${result.explanation}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share({
            title: "ToxicLens AI Detection Summary",
            text: shareText,
          });
          showToast("Detection summary shared.", "success");
          return;
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") {
            return;
          }
          // Fall back to clipboard if Web Share fails or is disallowed.
        }
      }

      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(shareText);
        showToast("Detection summary copied to clipboard.", "success");
      } else {
        showToast("Sharing is not supported in this browser.", "error");
      }
    } catch {
      showToast("Unable to copy detection summary to clipboard.", "error");
    } finally {
      setIsSharing(false);
    }
  };

  const handleSave = async () => {
    if (!result || isSaving) return;
    setIsSaving(true);
    try {
      const updated = await toggleSaveHistoryRecord(result.id, !result.isSaved);
      if (updated) {
        setResult(updated);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const rewriteGuidance =
    result && result.isBullying
      ? CATEGORY_REWRITE_GUIDANCE[result.category] ||
        CATEGORY_REWRITE_GUIDANCE.Harassment
      : "";

  return (
    <div className="flex-1 p-8 overflow-y-auto max-h-screen">
      {/* Page Header */}
      <div className="text-left mb-8">
        <h1 className="heading-main font-extrabold text-text-main flex items-center gap-2.5">
          <MessageSquare className="w-7 h-7 text-primary" /> Cyberbullying Detection Page
        </h1>
        <p className="text-body text-text-sub mt-1">
          Perform multi-label semantic text scans. Detect harassment, hate speech, threats, and sarcasm across code-mixed language filters.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Side: Input Terminal */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <GlassCard className="flex flex-col gap-5 p-6 text-left relative">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <span className="heading-card font-bold text-text-main">Comment Input Portal</span>
              <div className="flex gap-2">
                {(["English", "Hindi", "Hinglish"] as const).map((lang) => (
                  <button
                    key={lang}
                    onClick={() => setSelectedLang(lang)}
                    className={`
                      px-3 py-1.5 rounded-lg text-nav font-bold border transition-all cursor-pointer
                      ${selectedLang === lang
                        ? "bg-primary/10 border-primary/20 text-primary"
                        : "border-glass text-text-sub hover:text-text-main hover:bg-slate-900/10"
                      }
                    `}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>

            {/* Input box */}
            <div className="relative">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Enter any social media comment, threat, or post content..."
                rows={6}
                className="w-full glass-input p-4 rounded-xl text-body font-medium resize-none"
              />
              {/* Voice Input Trigger */}
              <button
                onClick={handleVoiceInput}
                className={`
                  absolute bottom-4 right-4 p-2.5 rounded-xl border border-glass shadow-md transition-all cursor-pointer
                  ${isRecording
                    ? "bg-danger text-white animate-pulse"
                    : "bg-surface-glass text-text-sub hover:text-primary hover:border-primary/25"
                  }
                `}
                title="Voice Input (Speech-to-Text)"
              >
                <Mic className="w-4 h-4" />
              </button>
            </div>

            {/* Controls */}
            <div className="flex items-center justify-between gap-4">
              <button
                onClick={handleClear}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-glass bg-surface-glass text-nav font-bold text-danger hover:bg-danger/5 hover:border-danger/25 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" /> Clear
              </button>

              <button
                onClick={handleAnalyze}
                disabled={isAnalyzing}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-primary to-secondary text-nav font-bold text-white hover:opacity-90 shadow-md shadow-primary/15 transition-all cursor-pointer disabled:opacity-50"
              >
                {isAnalyzing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Scanning Pipeline...
                  </>
                ) : (
                  <>
                    Analyze Comment <Sparkles className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </GlassCard>

          {/* Preset Buttons Block */}
          <GlassCard className="p-6 text-left flex flex-col gap-4">
            <h3 className="heading-card font-bold text-text-main">Analysis Presets (Click to Load)</h3>
            <div className="flex flex-wrap gap-2.5">
              {presets.map((preset, index) => (
                <button
                  key={index}
                  onClick={() => handlePresetSelect(preset)}
                  className="py-2 px-3.5 rounded-xl border border-glass bg-slate-900/10 light:bg-slate-50/10 hover:border-primary/35 hover:bg-primary/5 transition-all text-nav font-semibold text-text-sub hover:text-text-main cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </GlassCard>
        </div>

        {/* Right Side: Analysis Display */}
        <div className="lg:col-span-5">
          {/* Default state */}
          {!isAnalyzing && !result && (
            <GlassCard className="p-12 text-center flex flex-col items-center justify-center gap-4 h-[380px]">
              <div className="w-16 h-16 rounded-full border border-dashed border-glass flex items-center justify-center text-text-sub">
                <Brain className="w-8 h-8 opacity-40" />
              </div>
              <h3 className="heading-card font-bold text-text-main">Awaiting Input Scan</h3>
              <p className="text-body text-text-sub max-w-xs leading-relaxed">
                Provide text or select an analysis preset to launch the ToxicLens multi-layered moderation pipeline.
              </p>
            </GlassCard>
          )}

          {/* Shimmer/Loading Skeletons */}
          {isAnalyzing && (
            <GlassCard className="p-6 flex flex-col gap-6 text-left h-[440px] shimmer-effect">
              <div className="h-6 bg-white/10 rounded w-1/3" />
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-white/10" />
                <div className="flex flex-col gap-2 flex-1">
                  <div className="h-4 bg-white/10 rounded w-1/2" />
                  <div className="h-3 bg-white/10 rounded w-3/4" />
                </div>
              </div>
              <div className="h-[1px] bg-white/10" />
              <div className="flex flex-col gap-3">
                <div className="h-3 bg-white/10 rounded w-full" />
                <div className="h-3 bg-white/10 rounded w-5/6" />
                <div className="h-3 bg-white/10 rounded w-4/6" />
              </div>
              <div className="h-16 bg-white/5 rounded-xl border border-white/5" />
            </GlassCard>
          )}

          {/* Results dashboard rendering */}
          {result && (
            <div className="flex flex-col gap-6">
              <GlassCard
                glow
                glowColor={result.isBullying ? "danger" : "success"}
                className="p-6 flex flex-col gap-5 text-left animate-[scaleIn_0.3s_cubic-bezier(0.16,1,0.3,1)]"
              >
                {/* Header indicators */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="heading-card font-bold text-text-main">Classification Outcome</span>
                  <div className="flex items-center gap-2">
                    {result.isBullying ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-danger/20 bg-danger/10 text-sm font-bold text-danger">
                        <AlertTriangle className="w-4 h-4" /> Cyberbullying
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-success/20 bg-success/10 text-sm font-bold text-success">
                        <CheckCircle className="w-4 h-4" /> Safe Content
                      </span>
                    )}
                  </div>
                </div>

                {/* Score indicators */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/20">
                    <span className="text-label text-text-sub font-bold block uppercase tracking-wider">Toxicity Score</span>
                    <span className="text-3xl font-black text-text-main font-mono inline-flex items-end gap-1 mt-1">
                      {result.toxicityScore}%
                      <Activity className="w-5 h-5 text-danger mb-1" />
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/20">
                    <span className="text-label text-text-sub font-bold block uppercase tracking-wider">Confidence Level</span>
                    <span className="text-3xl font-black text-text-main font-mono inline-flex items-end gap-1 mt-1">
                      {result.confidence}%
                      <CheckCircle className="w-5 h-5 text-success mb-1" />
                    </span>
                  </div>
                </div>

                {/* Category metadata */}
                <div className="flex flex-col gap-3.5 py-1">
                  <div className="flex items-center justify-between gap-4 text-body border-b border-glass pb-2">
                    <span className="text-text-sub font-semibold">Abuse Category:</span>
                    <span className="text-text-main font-bold text-right">
                      {result.categories && result.categories.length > 0
                        ? result.categories.join(", ")
                        : result.category}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-body border-b border-glass pb-2">
                    <span className="text-text-sub font-semibold">Severity Rating:</span>
                    <span
                      className={`font-bold px-2.5 py-0.5 rounded-md text-label uppercase
                        ${result.severity === "Extreme" ? "bg-danger text-white" : ""}
                        ${result.severity === "High" ? "bg-danger/20 text-danger border border-danger/10" : ""}
                        ${result.severity === "Medium" ? "bg-warning/20 text-warning border border-warning/10" : ""}
                        ${result.severity === "Low" ? "bg-success/20 text-success border border-success/10" : ""}
                      `}
                    >
                      {result.severity}
                    </span>
                  </div>

                  {result.emotion && (
                    <div className="flex items-center justify-between text-body border-b border-glass pb-2">
                      <span className="text-text-sub font-semibold">Emotion Signature:</span>
                      <span className="text-text-main font-bold inline-flex items-center gap-1">
                        <Smile className="w-4 h-4 text-accent" /> {result.emotion}
                      </span>
                    </div>
                  )}
                </div>

                {/* Flagged words */}
                {result.isBullying && result.flaggedWords.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <span className="text-label font-bold text-text-sub uppercase tracking-wider">Flagged Abuse Keywords:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {result.flaggedWords.map((word, i) => (
                        <span key={i} className="py-1 px-2.5 rounded-lg border border-danger/25 bg-danger/10 text-label font-bold text-danger shadow-sm">
                          {word}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Explainable AI block */}
                <div className="p-3.5 rounded-xl border border-glass bg-slate-900/35 light:bg-slate-50/35 text-body leading-relaxed text-text-sub">
                  <span className="font-bold text-text-main flex items-center gap-1.5 mb-1">
                    <Brain className="w-4 h-4 text-primary" /> Explainable AI Decision logic
                  </span>
                  {result.explanation}
                </div>

                {/* Safe Rewrite suggestions */}
                {result.isBullying &&
                  (result.safeRewrite ? (
                    <div className="p-4 rounded-xl border border-success/25 bg-success/5 flex flex-col gap-2.5 relative">
                      <div className="flex justify-between items-center">
                        <span className="text-label font-bold text-success uppercase tracking-wider flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" /> AI Safe Suggestion
                        </span>
                        <button
                          onClick={handleCopyRewrite}
                          className="p-1 rounded-lg border border-success/25 hover:border-success text-success bg-white/5 hover:bg-success/15 transition-colors cursor-pointer"
                          title="Copy Suggestion"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-body text-text-main font-medium italic select-all leading-relaxed">
                        "{result.safeRewrite}"
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl border border-glass bg-slate-900/25 light:bg-slate-50/25 flex flex-col gap-2">
                      <span className="text-label font-bold text-text-main uppercase tracking-wider flex items-center gap-1.5">
                        <Info className="w-3.5 h-3.5 text-primary" /> Safe Rewrite Unavailable
                      </span>
                      <p className="text-label text-text-sub leading-relaxed">
                        Automated rewriting is not available because{" "}
                        <span className="font-mono text-text-main">
                          {result.modelName || "unitary/toxic-bert"}
                        </span>{" "}
                        is a classification-only model.
                      </p>
                      <p className="text-body text-text-main leading-relaxed">
                        <span className="font-semibold text-primary">Guidance: </span>
                        {rewriteGuidance}
                      </p>
                    </div>
                  ))}

                {/* Action commands */}
                <div className="flex gap-2 justify-between border-t border-glass pt-4 mt-2">
                  <button
                    onClick={() => void handleSave()}
                    disabled={isSaving}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-xl border text-nav font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                      result.isSaved
                        ? "border-primary/40 bg-primary/15 text-primary"
                        : "border-glass bg-surface-glass text-text-main hover:border-primary/25"
                    }`}
                  >
                    {isSaving ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-primary" /> Saving...
                      </>
                    ) : result.isSaved ? (
                      <>
                        <BookmarkCheck className="w-4 h-4 text-primary" /> Saved
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4 text-primary" /> Save
                      </>
                    )}
                  </button>
                  
                  <div className="flex gap-2">
                    <button
                      onClick={() => void handleShare()}
                      disabled={isSharing}
                      className="p-2.5 rounded-xl border border-glass bg-surface-glass text-text-sub hover:text-primary transition-all cursor-pointer disabled:opacity-50"
                      title="Share detection summary"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => void handleDownload()}
                      disabled={isDownloadingReport}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-primary to-secondary text-nav font-bold text-white hover:opacity-90 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isDownloadingReport ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" /> Generating...
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" /> Report
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </GlassCard>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
