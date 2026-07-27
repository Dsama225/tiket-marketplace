import { randomUUID } from "crypto";
import { getSupabaseClient } from "@workspace/db/supabase";

const BUCKET = "event-images";
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function uploadEventImage(
  userId: number,
  base64: string,
  mimeType: string,
): Promise<string> {
  if (!ALLOWED_MIME.has(mimeType)) {
    throw new Error("Format non supporté. Utilisez JPEG, PNG ou WebP.");
  }

  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0) {
    throw new Error("Fichier image invalide.");
  }
  if (buffer.length > MAX_BYTES) {
    throw new Error("L'image ne doit pas dépasser 5 Mo.");
  }

  const ext = EXT_BY_MIME[mimeType] ?? "jpg";
  const path = `organizer-${userId}/${randomUUID()}.${ext}`;
  const supabase = getSupabaseClient();

  const { error } = await supabase.storage.from(BUCKET).upload(path, buffer, {
    contentType: mimeType,
    upsert: false,
  });

  if (error) {
    throw new Error(
      error.message.includes("Bucket not found")
        ? "Stockage non configuré. Créez le bucket « event-images » dans Supabase Storage."
        : `Échec de l'envoi : ${error.message}`,
    );
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
