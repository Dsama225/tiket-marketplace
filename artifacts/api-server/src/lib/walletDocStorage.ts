import { randomUUID } from "crypto";
import { getSupabaseClient } from "@workspace/db/supabase";

const BUCKET = "organizer-wallet-docs";
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export type WalletDocKind = "id_front" | "id_back" | "id_scan" | "company";

const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const PDF_MIME = new Set(["application/pdf"]);

export async function uploadWalletDocument(
  organizerId: number,
  kind: WalletDocKind,
  base64: string,
  mimeType: string,
): Promise<string> {
  if (kind === "id_front" || kind === "id_back") {
    if (!IMAGE_MIME.has(mimeType)) {
      throw new Error("Pour les photos recto/verso, utilisez JPEG, PNG ou WebP.");
    }
  } else if (kind === "id_scan" || kind === "company") {
    if (!PDF_MIME.has(mimeType)) {
      throw new Error("Joignez un fichier PDF.");
    }
  } else if (!ALLOWED_MIME.has(mimeType)) {
    throw new Error("Format non supporté. Utilisez JPEG, PNG, WebP ou PDF.");
  }

  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0) {
    throw new Error("Fichier invalide.");
  }
  if (buffer.length > MAX_BYTES) {
    throw new Error("Le fichier ne doit pas dépasser 10 Mo.");
  }

  const ext = EXT_BY_MIME[mimeType] ?? "bin";
  const path = `organizer-${organizerId}/${kind}-${randomUUID()}.${ext}`;
  const supabase = getSupabaseClient();

  const { error } = await supabase.storage.from(BUCKET).upload(path, buffer, {
    contentType: mimeType,
    upsert: false,
  });

  if (error) {
    throw new Error(
      error.message.includes("Bucket not found")
        ? "Stockage non configuré. Créez le bucket « organizer-wallet-docs » dans Supabase Storage (privé)."
        : `Échec de l'envoi : ${error.message}`,
    );
  }

  return path;
}

/** URL signée temporaire pour consultation admin (docs privés). */
export async function createWalletDocSignedUrl(
  path: string | null | undefined,
  expiresInSeconds = 3600,
): Promise<string | null> {
  if (!path) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}
