import { customFetch } from "@workspace/api-client-react";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export function validateEventImageFile(file: File): string | null {
  if (!ALLOWED_MIME.has(file.type)) {
    return "Format accepté : JPEG, PNG ou WebP.";
  }
  if (file.size > MAX_BYTES) {
    return "L'image ne doit pas dépasser 5 Mo.";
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

export async function uploadEventImageFile(file: File): Promise<string> {
  const validationError = validateEventImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const data = await readFileAsBase64(file);
  const response = await customFetch<{ imageUrl: string }>("/api/organizer/events/upload-image", {
    method: "POST",
    body: JSON.stringify({ data, mimeType: file.type }),
    headers: { "Content-Type": "application/json" },
  });

  if (!response.imageUrl) {
    throw new Error("Réponse serveur invalide.");
  }
  return response.imageUrl;
}
