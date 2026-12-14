import { createHash, randomUUID } from "node:crypto";
import { CreateVoiceWin, createVoiceWin, getWin } from "#domain";
import { log } from "#log";
import { deleteAttachment, uploadAttachment } from "#services";
import { MAX_VOICE_BYTES } from "../../../voice-clip";
import { readBoundedMultipart } from "../multipart-upload";

const STORAGE_TIMEOUT_MS = 15_000;
const MAX_MULTIPART_BYTES = MAX_VOICE_BYTES + 64 * 1024;

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

function recordingFormat(data: ArrayBuffer, mime: string) {
  const bytes = Buffer.from(data);
  const contentType = mime.split(";")[0].trim().toLowerCase();
  if (contentType === "audio/webm" && bytes.readUInt32BE(0) === 0x1a45dfa3) {
    return { contentType, extension: "webm" };
  }
  if (contentType === "audio/mp4" && bytes.toString("ascii", 4, 8) === "ftyp") {
    return { contentType, extension: "m4a" };
  }
  if (contentType === "audio/ogg" && bytes.toString("ascii", 0, 4) === "OggS") {
    return { contentType, extension: "ogg" };
  }
  return null;
}

export async function postVoiceWin(request: Request, userId: string) {
  const multipart = await readBoundedMultipart(request, MAX_MULTIPART_BYTES);
  if (multipart.kind === "too-large") return errorResponse(400, "INVALID_AUDIO", "Record a clip up to 3 MiB.");
  if (multipart.kind !== "ok") return errorResponse(400, "INVALID_AUDIO", "Record a voice clip to save.");

  const { form } = multipart;
  const details = form.getAll("details");
  const recordings = form.getAll("audio");
  const [clip] = recordings;
  if (details.length !== 1 || typeof details[0] !== "string" || recordings.length !== 1 ||
      !(clip instanceof File) || clip.size < 12 || clip.size > MAX_VOICE_BYTES) {
    return errorResponse(400, "INVALID_AUDIO", "Record one voice clip up to 3 MiB.");
  }

  let metadata: unknown;
  try {
    metadata = JSON.parse(details[0]);
  } catch {
    return errorResponse(400, "BAD_JSON", "Win details must be valid JSON.");
  }
  const parsed = CreateVoiceWin.safeParse(metadata);
  if (!parsed.success) {
    return errorResponse(400, "VALIDATION", parsed.error.issues[0]?.message ?? "Invalid input");
  }

  const { submissionId, ...fields } = parsed.data;
  // Each recording draft gets one win ID within the current user's account.
  const id = createHash("sha256").update(JSON.stringify([userId, submissionId])).digest("hex");
  const existing = await getWin({ id, userId });
  if (existing?.audioUrl) return Response.json({ win: existing }, { status: 200 });

  const data = await clip.arrayBuffer();
  const format = recordingFormat(data, clip.type);
  if (!format) return errorResponse(400, "INVALID_AUDIO", "Record a WebM, MP4, or Ogg voice clip.");

  let audioBlobKey: string;
  try {
    audioBlobKey = await uploadAttachment(id, `voice-${randomUUID()}.${format.extension}`,
      format.contentType, data, AbortSignal.timeout(STORAGE_TIMEOUT_MS));
  } catch (err) {
    log.error({ err, route: "POST /api/wins" }, "Win audio storage unavailable");
    return errorResponse(503, "STORAGE_UNAVAILABLE", "Voice storage is unavailable. Your recording is still here. Try saving again.");
  }

  const win = await createVoiceWin({ id, userId, audioBlobKey, ...fields });
  if (win) return Response.json({ win }, { status: 201 });

  // A concurrent request saved the draft first. Only remove this attempt's blob.
  await deleteAttachment(audioBlobKey, AbortSignal.timeout(3000)).catch((err) => {
    log.warn({ err, route: "POST /api/wins" }, "Could not clean up a duplicate voice upload");
  });
  const saved = await getWin({ id, userId });
  if (!saved?.audioUrl) return errorResponse(409, "WIN_UNAVAILABLE", "This voice win is no longer available.");
  return Response.json({ win: saved }, { status: 200 });
}
