
import React, { useRef, useState } from "react";
import { GlassCard } from "../components/ui/GlassCard";
import {
  Scan,
  Upload,
  Image,
  Trash2,
  Eye,
  AlertCircle,
  FileImage,
} from "lucide-react";

export const OcrDetection: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [imageName, setImageName] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const handleFileSelect = (file?: File) => {
    if (!file) return;

    const allowedTypes = ["image/png", "image/jpeg", "image/jpg"];

    if (!allowedTypes.includes(file.type)) {
      alert("Please upload a PNG, JPG, or JPEG image.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Image size must be less than 5MB.");
      return;
    }

    const imageUrl = URL.createObjectURL(file);

    setSelectedImage((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return imageUrl;
    });

    setImageName(file.name);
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
    setImageName("");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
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
          platforms to extract text and detect harmful content.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

        {/* LEFT SIDE: IMAGE UPLOAD */}
        <div className="lg:col-span-6 flex flex-col gap-6">

          <GlassCard className="p-6 flex flex-col gap-5">

            <div className="flex items-center justify-between">
              <h2 className="heading-card font-bold text-text-main">
                Upload Screenshot
              </h2>

              <span className="text-label text-text-sub font-semibold">
                MAX 5 MB
              </span>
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
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl border border-glass bg-surface-glass text-nav font-bold text-text-main hover:border-primary/40 transition-all cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Change Image
                    </button>

                    <button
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

        {/* RIGHT SIDE: OCR INFORMATION */}
        <div className="lg:col-span-6">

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
                  ? "Your screenshot has been uploaded and is ready for OCR text extraction."
                  : "Upload a screenshot to get started. Your selected image will appear here once uploaded."}
              </p>
            </div>

            {selectedImage && (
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
            )}

            <span className="text-label text-text-sub">
              OCR extraction and AI analysis will appear here.
            </span>

          </GlassCard>
        </div>
      </div>
    </div>
  );
};
