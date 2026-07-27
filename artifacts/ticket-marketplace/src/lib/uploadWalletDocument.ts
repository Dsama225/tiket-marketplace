import { customFetch } from "@workspace/api-client-react";
import type { WalletDocKind } from "@/lib/organizerWalletApi";

const MAX_BYTES = 10 * 1024 * 1024;
const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const PDF_MIME = new Set(["application/pdf"]);

export function validateWalletDocFile(
  file: File,
  mode: "image" | "pdf" | "any" = "any",
): string | null {
  if (mode === "image" && !IMAGE_MIME.has(file.type)) {
    return "Format accepté : JPEG, PNG ou WebP.";
  }
  if (mode === "pdf" && !PDF_MIME.has(file.type)) {
    return "Format accepté : PDF uniquement.";
  }
  if (
    mode === "any" &&
    !IMAGE_MIME.has(file.type) &&
    !PDF_MIME.has(file.type)
  ) {
    return "Format accepté : JPEG, PNG, WebP ou PDF.";
  }
  if (file.size > MAX_BYTES) {
    return "Le fichier ne doit pas dépasser 10 Mo.";
  }
  return null;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const base64 = result.includes(",") ? result.split(",")[1]! : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("Impossible de lire le fichier."));
    reader.readAsDataURL(file);
  });
}

export async function uploadWalletDocumentFile(
  file: File,
  kind: WalletDocKind,
): Promise<string> {
  const mode =
    kind === "id_front" || kind === "id_back"
      ? "image"
      : kind === "id_scan" || kind === "company"
        ? "pdf"
        : "any";
  const validationError = validateWalletDocFile(file, mode);
  if (validationError) {
    throw new Error(validationError);
  }

  const data = await readFileAsBase64(file);
  const response = await customFetch<{ path: string }>("/api/organizer/wallet/upload-document", {
    method: "POST",
    body: JSON.stringify({ data, mimeType: file.type, kind }),
    headers: { "Content-Type": "application/json" },
  });

  if (!response.path) {
    throw new Error("Réponse serveur invalide.");
  }
  return response.path;
}
