import { MAX_WIN_PHOTO_BYTES, WinPhoto } from "#domain";
import { readBoundedMultipart } from "./multipart-upload";

const MAX_MULTIPART_BYTES = MAX_WIN_PHOTO_BYTES + 64 * 1024;

export async function readPhotoUpload(request: Request) {
  const result = await readBoundedMultipart(request, MAX_MULTIPART_BYTES);
  if (result.kind !== "ok") {
    return { error: result.kind === "too-large"
      ? "Choose a photo up to 5 MiB."
      : "Select one photo to upload." };
  }

  const fields = Array.from(result.form.entries());
  const parsed = WinPhoto.safeParse(fields.length === 1 && fields[0][0] === "photo" ? fields[0][1] : null);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  return { data: await parsed.data.arrayBuffer(), mime: parsed.data.type };
}
