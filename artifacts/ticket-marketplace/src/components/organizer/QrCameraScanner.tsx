import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Button } from "@/components/ui/button";
import { Camera, CameraOff, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface QrCameraScannerProps {
  onDetect: (code: string) => void;
  paused?: boolean;
  className?: string;
  viewportClassName?: string;
}

export function QrCameraScanner({
  onDetect,
  paused = false,
  className,
  viewportClassName,
}: QrCameraScannerProps) {
  const rawId = useId().replace(/:/g, "");
  const elementId = `qr-reader-${rawId}`;
  const viewportRef = useRef<HTMLDivElement>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);
  const onDetectRef = useRef(onDetect);
  const startingRef = useRef(false);
  const [viewportReady, setViewportReady] = useState(false);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onDetectRef.current = onDetect;
  }, [onDetect]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const updateReady = () => {
      setViewportReady(viewport.clientWidth >= 200);
    };

    updateReady();
    const observer = new ResizeObserver(updateReady);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const handleDetect = useCallback((decodedText: string) => {
    const trimmed = decodedText.trim();
    if (!trimmed) return;

    const now = Date.now();
    const last = lastScanRef.current;
    if (last && last.code === trimmed && now - last.at < 2500) return;

    lastScanRef.current = { code: trimmed, at: now };
    onDetectRef.current(trimmed);
  }, []);

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    if (!scanner) {
      setActive(false);
      return;
    }

    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }
      scanner.clear();
    } catch {
      // Scanner may already be stopped.
    }

    scannerRef.current = null;
    setActive(false);
  }, []);

  const startScanner = useCallback(async () => {
    if (scannerRef.current?.isScanning || startingRef.current) return;

    const viewport = viewportRef.current;
    if (!viewport || viewport.clientWidth < 200) return;

    startingRef.current = true;
    setBusy(true);
    setError(null);

    try {
      await stopScanner();
      const scanner = new Html5Qrcode(elementId, { verbose: false });
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          aspectRatio: 1,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
            const size = Math.round(minEdge * 0.72);
            return { width: size, height: size };
          },
        },
        handleDetect,
        () => undefined,
      );

      setActive(true);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Impossible d'accéder à la caméra. Autorisez l'accès ou utilisez la saisie manuelle.";
      setError(message);
      setActive(false);
    } finally {
      startingRef.current = false;
      setBusy(false);
    }
  }, [elementId, handleDetect, stopScanner]);

  useEffect(() => {
    if (paused || !viewportReady) {
      void stopScanner();
      return;
    }

    void startScanner();
    return () => {
      void stopScanner();
    };
  }, [paused, viewportReady, startScanner, stopScanner]);

  return (
    <div className={cn("space-y-3 w-full", className)}>
      <div
        ref={viewportRef}
        className={cn("qr-camera-viewport", viewportClassName)}
      >
        <div id={elementId} className="qr-camera-reader" />

        {!active && !busy && !error && (
          <div className="qr-camera-overlay text-white/50 text-sm">
            Initialisation de la caméra...
          </div>
        )}

        {busy && (
          <div className="qr-camera-overlay bg-black/50 text-white text-sm">
            Ouverture de la caméra...
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      <div className="flex gap-2">
        {active ? (
          <Button
            type="button"
            variant="outline"
            className="flex-1 glass border-white/15 text-white rounded-xl"
            onClick={() => void stopScanner()}
          >
            <CameraOff className="w-4 h-4 mr-2" />
            Arrêter la caméra
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="flex-1 glass border-cyan-500/30 text-cyan-300 rounded-xl"
            onClick={() => void startScanner()}
            disabled={busy}
          >
            <Camera className="w-4 h-4 mr-2" />
            {busy ? "Démarrage..." : "Activer la caméra"}
          </Button>
        )}
      </div>

      <p className="text-[#A0A0A0] text-xs leading-relaxed">
        Placez le QR code du billet dans le cadre. La validation se lance automatiquement après la
        détection.
      </p>
    </div>
  );
}
