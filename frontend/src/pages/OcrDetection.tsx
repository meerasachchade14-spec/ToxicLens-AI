
import React, { useRef, useState } from "react";
import { useApp, type OcrExtractionResult } from "../context/AppContext";
import { GlassCard } from "../components/ui/GlassCard";
import {
  Scan,
  Upload,
  Image,
  Trash2,
  Eye,
  AlertCircle,
  AlertTriangle,
  FileImage,
  RefreshCw,
  Copy,
  CheckCircle,
  Brain,
  Activity,
  Sparkles,
} from "lucide-react";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/png", "image/jpeg", "image/jpg"];
const ALLOWED_EXTENSIONS = [".png", ".jpg", ".jpeg"];
type OcrLanguageOption = "Auto" | "English" | "Hindi" | "Hinglish";

export const OcrDetection: React.FC = () => {
  const { extractOcrText, showToast } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageName, setImageName] = useState("");
  const [selectedLang, setSelectedLang] = useState<OcrLanguageOption>("Auto");
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [ocrResult, setOcrResult] = useState<OcrExtractionResult | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const handleFileSelect = (file?: File) => {
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const hasValidExtension = ALLOWED_EXTENSIONS.some((ext) =>
      lowerName.endsWith(ext)
    );
    const hasValidMime =
      !file.type || ALLOWED_MIME_TYPES.includes(file.type.toLowerCase());

    if (!hasValidExtension || !hasValidMime) {
      showToast("Please upload a PNG, JPG, or JPEG image.", "error");
      return;
    }

    if (file.size === 0) {
      showToast("Selected image file is empty.", "error");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      showToast("Image size must be less than 5MB.", "error");
      return;
    }

    const imageUrl = URL.createObjectURL(file);

    setSelectedImage((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return imageUrl;
    });

    setSelectedFile(file);
    setImageName(file.name);
    setOcrResult(null);
    setOcrError(null);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileSelect(e.dataTransfer.files?.[0]);
  };

  const handleClear = () => {
    if (selectedImage) {
      URL.revokeObjectURL(selectedImage);
    }

    setSelectedImage(null);
    setSelectedFile(null);
    setImageName("");
    setOcrResult(null);
    setOcrError(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleExtractText = async () => {
    if (!selectedFile) {
      showToast("Please upload a screenshot first.", "error");
      return;
    }

    if (isExtracting) return;

    setIsExtracting(true);
    setOcrError(null);
    setOcrResult(null);

    try {
      const result = await extractOcrText(selectedFile, selectedLang);
      if (result) {
        setOcrResult(result);
      } else {
        setOcrError(
          "Unable to extract text and classify this image. Please try another screenshot."
        );
      }
    } finally {
      setIsExtracting(false);
    }
  };

  const handleCopyText = () => {
    if (ocrResult?.extractedText) {
      navigator.clipboard.writeText(ocrResult.extractedText);
      showToast("Extracted text copied to clipboard!", "success");
    }
  };

  return (
    <div className="flex-1 p-8 overflow-y-auto max-h-screen">

      {/* PAGE HEADER */}
      <div className="text-left mb-8">
        <h1 className="heading-main font-extrabold text-text-main flex items-center gap-2.5">
          <Scan className="w-7 h-7 text-primary" />
          OCR Screenshot Detection
        </h1>

        <p className="text-body text-text-sub mt-1">
          Upload screenshots from Discord, Twitter, Instagram, or other
          platforms to extract readable text and detect cyberbullying or toxicity.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

        {/* LEFT SIDE: IMAGE UPLOAD */}
        <div className="lg:col-span-6 flex flex-col gap-6">

          <GlassCard className="p-6 flex flex-col gap-5">

            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="heading-card font-bold text-text-main">
                Upload Screenshot
              </h2>

              <div className="flex items-center gap-2">
                <span className="text-label text-text-sub font-semibold">
                  MAX 5 MB
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-label text-text-sub font-semibold uppercase tracking-wider">
                Language Filter
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(["Auto", "English", "Hindi", "Hinglish"] as const).map(
                  (lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setSelectedLang(lang)}
                      className={`
                        px-2.5 py-1 rounded-lg text-label font-bold border transition-all cursor-pointer
                        ${
                          selectedLang === lang
                            ? "bg-primary/10 border-primary/25 text-primary"
                            : "border-glass text-text-sub hover:text-text-main hover:bg-slate-900/10"
                        }
                      `}
                    >
                      {lang}
                    </button>
                  )
                )}
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
              className="hidden"
              onChange={(e) => handleFileSelect(e.target.files?.[0])}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => {
                if (!selectedImage) {
                  fileInputRef.current?.click();
                }
              }}
              className={`
                relative rounded-2xl border-2 border-dashed
                bg-surface-glass backdrop-blur-md
                text-center flex flex-col items-center
                justify-center min-h-[330px] p-8
                transition-all duration-300
                ${
                  isDragging
                    ? "border-primary bg-primary/10"
                    : "border-glass hover:border-primary/40"
                }
                ${!selectedImage ? "cursor-pointer" : ""}
              `}
            >

              {selectedImage ? (
                <div className="flex flex-col items-center gap-4 w-full">

                  <img
                    src={selectedImage}
                    alt="Uploaded screenshot preview"
                    className="max-w-full max-h-[260px] object-contain rounded-xl border border-glass shadow-lg"
                  />

                  <div className="flex flex-col items-center gap-1 min-w-0">
                    <span className="text-body font-bold text-text-main flex items-center gap-2">
                      <Image className="w-4 h-4 text-primary" />
                      Uploaded Successfully
                    </span>

                    <span className="text-label text-text-sub font-mono break-all">
                      {imageName}
                    </span>
                  </div>

                  <div className="flex flex-wrap justify-center gap-3 mt-2">

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl border border-glass bg-surface-glass text-nav font-bold text-text-main hover:border-primary/40 transition-all cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Change Image
                    </button>

                    <button
                      type="button"
                      onClick={handleClear}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl border border-danger/25 bg-danger/5 hover:bg-danger/10 text-nav font-bold text-danger transition-all cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      Remove
                    </button>

                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-5 py-6">

                  <div className="w-20 h-20 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-inner">
                    <Upload className="w-9 h-9" />
                  </div>

                  <div className="flex flex-col gap-2">
                    <h3 className="heading-card font-bold text-text-main">
                      Drag & Drop Your Screenshot
                    </h3>

                    <p className="text-body text-text-sub max-w-xs mx-auto leading-relaxed">
                      Drag your screenshot here or browse files from
                      your device.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-primary to-secondary text-white text-nav font-bold shadow-lg shadow-primary/20 hover:opacity-90 transition-all cursor-pointer"
                  >
                    <FileImage className="w-4 h-4" />
                    Browse Files
                  </button>

                  <span className="text-label text-text-sub">
                    Supported formats: PNG, JPG, JPEG
                  </span>

                </div>
              )}
            </div>
          </GlassCard>

          {/* UPLOAD INFORMATION */}
          <GlassCard className="p-5 flex flex-col gap-3 text-left">

            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-primary" />
              <h3 className="heading-card font-bold text-text-main">
                Upload Guidelines
              </h3>
            </div>

            <ul className="flex flex-col gap-2 text-body text-text-sub">
              <li>• Upload clear and readable screenshots.</li>
              <li>• Supported formats: PNG, JPG and JPEG.</li>
              <li>• Maximum image size: 5 MB.</li>
              <li>• Avoid blurry or cropped screenshots.</li>
            </ul>

          </GlassCard>
        </div>

        {/* RIGHT SIDE: OCR EXTRACTION & TOXICITY RESULT */}
        <div className="lg:col-span-6">

          {isExtracting ? (
            <GlassCard className="p-8 min-h-[330px] flex flex-col items-center justify-center text-center gap-5">
              <div className="w-20 h-20 rounded-2xl border border-primary/30 bg-primary/10 flex items-center justify-center">
                <RefreshCw className="w-9 h-9 text-primary animate-spin" />
              </div>

              <div className="flex flex-col gap-2">
                <h2 className="heading-card font-bold text-text-main">
                  Extracting & Analyzing Text...
                </h2>
                <p className="text-body text-text-sub max-w-sm leading-relaxed">
                  Running OCR extraction, NLP preprocessing, and ToxicLens AI toxicity classification on your screenshot.
                </p>
              </div>
            </GlassCard>
          ) : ocrResult ? (
            ocrResult.hasText && ocrResult.prediction ? (
              <div className="flex flex-col gap-6">
                {/* Toxicity Classification Result Card */}
                <GlassCard
                  glow
                  glowColor={ocrResult.prediction.isToxic ? "danger" : "success"}
                  className="p-6 flex flex-col gap-5 text-left animate-[scaleIn_0.3s_cubic-bezier(0.16,1,0.3,1)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="heading-card font-bold text-text-main">
                      Classification Outcome
                    </span>
                    <div className="flex items-center gap-2">
                      {ocrResult.prediction.isToxic ? (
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

                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/20">
                      <span className="text-label text-text-sub font-bold block uppercase tracking-wider">
                        Toxicity Score
                      </span>
                      <span className="text-3xl font-black text-text-main font-mono inline-flex items-end gap-1 mt-1">
                        {ocrResult.prediction.toxicityScore}%
                        <Activity className="w-5 h-5 text-danger mb-1" />
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl border border-glass bg-slate-900/20 light:bg-slate-50/20">
                      <span className="text-label text-text-sub font-bold block uppercase tracking-wider">
                        Confidence Level
                      </span>
                      <span className="text-3xl font-black text-text-main font-mono inline-flex items-end gap-1 mt-1">
                        {ocrResult.prediction.confidence}%
                        <CheckCircle className="w-5 h-5 text-success mb-1" />
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3.5 py-1">
                    <div className="flex items-start justify-between gap-4 text-body border-b border-glass pb-2">
                      <span className="text-text-sub font-semibold shrink-0">
                        Detected Categories:
                      </span>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {ocrResult.prediction.categories &&
                        ocrResult.prediction.categories.length > 0 ? (
                          ocrResult.prediction.categories.map((cat) => (
                            <span
                              key={cat}
                              className="px-2.5 py-0.5 rounded-md border border-danger/25 bg-danger/10 text-label font-bold text-danger"
                            >
                              {cat}
                            </span>
                          ))
                        ) : (
                          <span className="text-text-main font-bold">
                            {ocrResult.prediction.category}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-body border-b border-glass pb-2">
                      <span className="text-text-sub font-semibold">
                        Severity Rating:
                      </span>
                      <span
                        className={`font-bold px-2.5 py-0.5 rounded-md text-label uppercase
                          ${
                            ocrResult.prediction.severity === "Extreme"
                              ? "bg-danger text-white"
                              : ""
                          }
                          ${
                            ocrResult.prediction.severity === "High"
                              ? "bg-danger/20 text-danger border border-danger/10"
                              : ""
                          }
                          ${
                            ocrResult.prediction.severity === "Medium"
                              ? "bg-warning/20 text-warning border border-warning/10"
                              : ""
                          }
                          ${
                            ocrResult.prediction.severity === "Low"
                              ? "bg-success/20 text-success border border-success/10"
                              : ""
                          }
                        `}
                      >
                        {ocrResult.prediction.severity}
                      </span>
                    </div>

                    {ocrResult.language && (
                      <div className="flex items-center justify-between text-body border-b border-glass pb-2">
                        <span className="text-text-sub font-semibold">
                          Language Pipeline:
                        </span>
                        <span className="text-text-main font-bold">
                          {ocrResult.language}
                        </span>
                      </div>
                    )}
                  </div>

                  {ocrResult.prediction.explanation && (
                    <div className="p-3.5 rounded-xl border border-glass bg-slate-900/35 light:bg-slate-50/35 text-body leading-relaxed text-text-sub">
                      <span className="font-bold text-text-main flex items-center gap-1.5 mb-1">
                        <Brain className="w-4 h-4 text-primary" /> Explainable AI Decision Logic
                      </span>
                      {ocrResult.prediction.explanation}
                    </div>
                  )}
                </GlassCard>

                {/* Extracted OCR Text Card */}
                <GlassCard className="p-6 flex flex-col gap-4 text-left">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Scan className="w-5 h-5 text-primary" />
                      <h2 className="heading-card font-bold text-text-main">
                        Extracted OCR Text
                      </h2>
                    </div>

                    <div className="flex items-center gap-2">
                      {ocrResult.ocrConfidence !== null && (
                        <span className="px-3 py-1 rounded-full border border-primary/25 bg-primary/10 text-label font-bold text-primary font-mono">
                          {ocrResult.ocrConfidence}% OCR Confidence
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleCopyText}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-glass bg-surface-glass text-label font-bold text-text-main hover:border-primary/40 transition-colors cursor-pointer"
                        title="Copy extracted text"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </button>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-glass bg-slate-900/30 light:bg-slate-50/40 max-h-[220px] overflow-y-auto">
                    <pre className="text-body font-mono text-text-main whitespace-pre-wrap break-words select-all leading-relaxed">
                      {ocrResult.extractedText}
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-glass pt-4">
                    <span className="text-label text-text-sub font-mono">
                      {ocrResult.lineCount} line{ocrResult.lineCount === 1 ? "" : "s"} · {ocrResult.imageFormat} · {ocrResult.width}×{ocrResult.height}
                    </span>

                    <button
                      type="button"
                      onClick={handleExtractText}
                      disabled={isExtracting}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl border border-glass bg-surface-glass text-nav font-bold text-text-main hover:border-primary/40 transition-all cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4 text-primary" />
                      Re-analyze Screenshot
                    </button>
                  </div>
                </GlassCard>
              </div>
            ) : (
              <GlassCard className="p-8 min-h-[330px] flex flex-col items-center justify-center text-center gap-5">
                <div className="w-20 h-20 rounded-2xl border border-dashed border-warning/40 bg-warning/10 flex items-center justify-center">
                  <AlertCircle className="w-9 h-9 text-warning" />
                </div>

                <div className="flex flex-col gap-2">
                  <h2 className="heading-card font-bold text-text-main">
                    No Readable Text Found
                  </h2>
                  <p className="text-body text-text-sub max-w-sm leading-relaxed">
                    No readable text could be detected in this image, so toxicity classification was skipped. Try uploading a clearer or higher-contrast screenshot.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleExtractText}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-glass bg-surface-glass text-nav font-bold text-text-main hover:border-primary/40 transition-all cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-primary" />
                  Retry Extraction
                </button>
              </GlassCard>
            )
          ) : (
            <GlassCard className="p-8 min-h-[330px] flex flex-col items-center justify-center text-center gap-5">

              <div className="w-20 h-20 rounded-2xl border border-dashed border-primary/30 bg-primary/5 flex items-center justify-center">
                {selectedImage ? (
                  <Eye className="w-9 h-9 text-primary" />
                ) : (
                  <Scan className="w-9 h-9 text-primary opacity-60" />
                )}
              </div>

              <div className="flex flex-col gap-2">
                <h2 className="heading-card font-bold text-text-main">
                  {selectedImage
                    ? "Screenshot Ready"
                    : "Waiting for Screenshot"}
                </h2>

                <p className="text-body text-text-sub max-w-sm leading-relaxed">
                  {selectedImage
                    ? "Your screenshot has been uploaded and is ready for OCR extraction and toxicity analysis."
                    : "Upload a screenshot to get started. Extracted text and real toxicity results will appear here once processed."}
                </p>
              </div>

              {selectedImage && (
                <>
                  <div className="w-full max-w-sm p-4 rounded-xl border border-primary/20 bg-primary/5 flex items-center gap-3 text-left">
                    <FileImage className="w-8 h-8 text-primary flex-shrink-0" />

                    <div className="flex flex-col min-w-0">
                      <span className="text-nav font-bold text-text-main">
                        Selected File
                      </span>

                      <span className="text-label text-text-sub truncate">
                        {imageName}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleExtractText}
                    disabled={isExtracting}
                    className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-primary to-secondary text-white text-nav font-bold shadow-lg shadow-primary/20 hover:opacity-90 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    Extract & Analyze
                  </button>
                </>
              )}

              {ocrError && (
                <p className="text-label font-semibold text-danger max-w-sm">
                  {ocrError}
                </p>
              )}

              {!selectedImage && (
                <span className="text-label text-text-sub">
                  Extracted OCR text and toxicity prediction will appear here.
                </span>
              )}

            </GlassCard>
          )}
        </div>
      </div>
    </div>
  );
};
