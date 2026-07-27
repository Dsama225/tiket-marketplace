import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Aperture,
  ImagePlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type IdPhotoCameraCaptureProps = {
  label: string;
  hint: string;
  side: "recto" | "verso";
  previewUrl: string | null;
  fileLabel: string | null;
  uploading: boolean;
  onCapture: (file: File) => void;
  onClear: () => void;
  labelClass?: string;
};

/** Boutons compacts : la caméra ne s'affiche qu'après clic. */
export function IdPhotoCameraCapture({
  label,
  hint,
  side,
  previewUrl,
  fileLabel,
  uploading,
  onCapture,
  onClear,
  labelClass = "text-white/70 text-sm",
}: IdPhotoCameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = async () => {
    setError(null);
    setBusy(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Caméra non supportée sur cet appareil.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      // Attendre le prochain paint pour monter la <video>
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          void video.play().catch(() => undefined);
        }
      });
    } catch (e) {
      const message =
        e instanceof Error && e.name === "NotAllowedError"
          ? "Autorisez l'accès à la caméra pour photographier votre pièce."
          : e instanceof Error
            ? e.message
            : "Impossible d'ouvrir la caméra.";
      setError(message);
      setCameraOpen(false);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!cameraOpen) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (video && stream && video.srcObject !== stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    }
  }, [cameraOpen]);

  const takePhoto = () => {
    const video = videoRef.current;
    if (!video || !cameraOpen) return;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("Capture impossible sur cet appareil.");
      return;
    }
    ctx.drawImage(video, 0, 0, width, height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("Échec de la capture.");
          return;
        }
        const file = new File([blob], `piece-${side}-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        onCapture(file);
        stopCamera();
      },
      "image/jpeg",
      0.92,
    );
  };

  return (
    <div>
      <Label className={labelClass}>{label}</Label>
      <p className="text-white/40 text-xs mt-1 mb-2">{hint}</p>

      {previewUrl ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 overflow-hidden">
          <img
            src={previewUrl}
            alt={label}
            className="w-full aspect-[4/3] object-cover bg-black/40"
          />
          <div className="flex items-center justify-between gap-2 px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-emerald-300 text-xs min-w-0">
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {uploading ? "Envoi…" : fileLabel ?? "Photo capturée"}
              </span>
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-white/20 text-white rounded-lg h-8"
              disabled={uploading}
              onClick={() => {
                onClear();
                stopCamera();
              }}
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
              Effacer
            </Button>
          </div>
        </div>
      ) : cameraOpen ? (
        <div className="rounded-xl border border-[#FF6B00]/35 bg-black/40 overflow-hidden">
          <div className="relative aspect-[4/3] bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="absolute inset-0 w-full h-full object-cover"
            />
          </div>
          {error && (
            <p className="px-3 py-2 text-xs text-red-300 border-t border-red-500/20 bg-red-500/10">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2 p-3">
            <Button
              type="button"
              variant="accent"
              className="rounded-xl flex-1"
              disabled={uploading || busy}
              onClick={takePhoto}
            >
              <Aperture className="w-4 h-4 mr-2" />
              Prendre la photo
            </Button>
            <Button
              type="button"
              variant="outline"
              className="border-white/20 text-white rounded-xl"
              disabled={busy}
              onClick={stopCamera}
            >
              <CameraOff className="w-4 h-4 mr-2" />
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {error && (
            <p className="text-xs text-red-300 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2">
              {error}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="border-white/20 text-white rounded-xl w-full justify-start h-11"
            disabled={uploading || busy}
            onClick={() => void startCamera()}
          >
            {busy ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Camera className="w-4 h-4 mr-2 text-[#FF6B00]" />
            )}
            Photographier le {side}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Bouton unique pour joindre une image JPG / PNG / WebP. */
export function IdPhotoFileButton({
  label,
  hint,
  previewUrl,
  fileLabel,
  uploading,
  onPick,
  onClear,
  labelClass = "text-white/70 text-sm",
}: {
  label: string;
  hint: string;
  previewUrl: string | null;
  fileLabel: string | null;
  uploading: boolean;
  onPick: (file: File) => void;
  onClear: () => void;
  labelClass?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div>
      <Label className={labelClass}>{label}</Label>
      <p className="text-white/40 text-xs mt-1 mb-2">{hint}</p>

      {previewUrl ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 overflow-hidden">
          <img
            src={previewUrl}
            alt={label}
            className="w-full aspect-[4/3] object-cover bg-black/40"
          />
          <div className="flex items-center justify-between gap-2 px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-emerald-300 text-xs min-w-0">
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {uploading ? "Envoi…" : fileLabel ?? "Image jointe"}
              </span>
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-white/20 text-white rounded-lg h-8"
              disabled={uploading}
              onClick={onClear}
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
              Effacer
            </Button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className={cn(
              "w-full flex items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-left transition-colors",
              "border-white/20 bg-white/5 hover:bg-white/8",
            )}
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 text-[#FF6B00] animate-spin shrink-0" />
            ) : (
              <ImagePlus className="w-4 h-4 text-[#FF6B00] shrink-0" />
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-white">Joindre une image</span>
              <span className="block text-[11px] text-white/40">
                JPEG, PNG ou WebP — max 10 Mo
              </span>
            </span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onPick(file);
              e.target.value = "";
            }}
          />
        </>
      )}
    </div>
  );
}
