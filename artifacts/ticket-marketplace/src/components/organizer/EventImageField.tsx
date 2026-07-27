import { useRef, useState, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Link2, Loader2, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { uploadEventImageFile, validateEventImageFile } from "@/lib/uploadEventImage";
import { useToast } from "@/hooks/use-toast";

type ImageSource = "upload" | "url";

interface EventImageFieldProps {
  imageUrl: string;
  onImageUrlChange: (url: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  inputClass: string;
  labelClass: string;
}

export function EventImageField({
  imageUrl,
  onImageUrlChange,
  onUploadingChange,
  inputClass,
  labelClass,
}: EventImageFieldProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [source, setSource] = useState<ImageSource>(
    imageUrl && !imageUrl.startsWith("blob:") && imageUrl.startsWith("http")
      ? "url"
      : "upload",
  );

  const previewUrl = localPreview || imageUrl;

  const processFile = useCallback(
    async (file: File) => {
      const err = validateEventImageFile(file);
      if (err) {
        toast({ title: "Image invalide", description: err, variant: "destructive" });
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      setLocalPreview(objectUrl);
      setSource("upload");
      setIsUploading(true);
      onUploadingChange?.(true);

      try {
        const url = await uploadEventImageFile(file);
        onImageUrlChange(url);
        setLocalPreview(null);
        toast({ title: "Image ajoutée", description: "Votre visuel est prêt pour la publication." });
      } catch (e) {
        setLocalPreview(null);
        onImageUrlChange("");
        toast({
          title: "Échec de l'upload",
          description: e instanceof Error ? e.message : "Réessayez ou utilisez une URL.",
          variant: "destructive",
        });
      } finally {
        setIsUploading(false);
        onUploadingChange?.(false);
        URL.revokeObjectURL(objectUrl);
      }
    },
    [onImageUrlChange, onUploadingChange, toast],
  );

  const onFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
    e.target.value = "";
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const clearImage = () => {
    setLocalPreview(null);
    onImageUrlChange("");
    setSource("upload");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "upload" as const, label: "Importer", icon: Upload },
            { id: "url" as const, label: "URL", icon: Link2 },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSource(id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              source === id
                ? "bg-[#FF6B00] text-white"
                : "glass text-white/80 hover:text-white border border-white/15",
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {source === "upload" && (
        <div className="space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={onFileInput}
          />

          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            onClick={() => !isUploading && fileInputRef.current?.click()}
            className={cn(
              "glass-dark rounded-2xl border-2 border-dashed p-6 md:p-8 text-center cursor-pointer transition-colors min-h-[160px] flex flex-col items-center justify-center gap-3",
              isDragging ? "border-[#FF6B00] bg-[#FF6B00]/10" : "border-white/20 hover:border-[#FF6B00]/50",
              isUploading && "pointer-events-none opacity-70",
            )}
          >
            {isUploading ? (
              <>
                <Loader2 className="w-10 h-10 text-[#FF6B00] animate-spin" />
                <p className="text-white text-sm font-medium">Envoi en cours…</p>
              </>
            ) : previewUrl ? (
              <div className="w-full flex flex-col items-center gap-3">
                <img
                  src={previewUrl}
                  alt="Aperçu"
                  className="max-h-40 rounded-xl object-cover border border-white/15 shadow-lg"
                />
                <p className="text-[#A0A0A0] text-xs">Cliquez ou déposez une autre image pour remplacer</p>
              </div>
            ) : (
              <>
                <div className="w-14 h-14 rounded-full bg-[#FF6B00]/15 flex items-center justify-center">
                  <Upload className="w-7 h-7 text-[#FF6B00]" />
                </div>
                <div>
                  <p className="text-white font-medium text-sm md:text-base">
                    Glissez votre affiche ici
                  </p>
                  <p className="text-[#A0A0A0] text-xs mt-1">ou cliquez pour parcourir — JPEG, PNG, WebP · max 5 Mo</p>
                </div>
              </>
            )}
          </div>

          {previewUrl && !isUploading && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="glass border-white/15 text-white hover:bg-white/10 rounded-xl"
              onClick={clearImage}
            >
              <X className="w-4 h-4 mr-1" />
              Retirer l&apos;image
            </Button>
          )}
        </div>
      )}

      {source === "url" && (
        <div>
          <Label className={labelClass}>URL de l&apos;image</Label>
          <Input
            value={imageUrl}
            onChange={(e) => onImageUrlChange(e.target.value)}
            placeholder="https://..."
            className={`${inputClass} mt-1.5`}
          />
          {imageUrl && (
            <img
              src={imageUrl}
              alt="Aperçu URL"
              className="mt-3 max-h-36 rounded-xl object-cover border border-white/15"
              onError={() =>
                toast({
                  title: "Image inaccessible",
                  description: "Vérifiez l'URL ou importez un fichier.",
                  variant: "destructive",
                })
              }
            />
          )}
        </div>
      )}
    </div>
  );
}
