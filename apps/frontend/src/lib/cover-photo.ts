import { ApiError } from "./api";

export async function encodeCoverPhoto(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw new ApiError(400, "Choose a JPEG, PNG or WebP image up to 10 MB.");
  const image = await createImageBitmap(file).catch(() => {
    throw new ApiError(400, "This photo could not be opened.");
  });
  try {
    const scale = Math.min(1, 1000 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context)
      throw new ApiError(400, "This browser could not prepare the photo.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const prefix = "data:image/webp;base64,";
    for (const quality of [0.82, 0.65, 0.45]) {
      const encoded = canvas.toDataURL("image/webp", quality);
      if (!encoded.startsWith(prefix)) break;
      const photo = encoded.slice(prefix.length);
      const padding = photo.match(/=+$/)?.[0].length ?? 0;
      if ((photo.length * 3) / 4 - padding <= 512 * 1024) return photo;
    }
    throw new ApiError(
      400,
      "This photo could not be compressed. Choose a smaller image.",
    );
  } finally {
    image.close();
  }
}
