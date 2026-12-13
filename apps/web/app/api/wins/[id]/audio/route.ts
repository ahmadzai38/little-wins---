import { AuthUnavailableError, currentUserId } from "#auth";
import { getWinAudio } from "#domain";
import { log } from "#log";
import { downloadAttachment } from "#services";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };
const STORAGE_TIMEOUT_MS = 15_000;

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status, headers: PRIVATE_HEADERS });
}

function audioRange(range: string, length: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), length - 1) : length - 1;
  if (start >= length || start > end) return null;
  return { start, end };
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await currentUserId(request);
    if (!userId) return errorResponse(401, "UNAUTHENTICATED", "Sign in required");

    const { id } = await params;
    const win = await getWinAudio({ id, userId });
    if (!win?.audioBlobKey) return errorResponse(404, "NOT_FOUND", "Recording not found");

    let audio;
    try {
      audio = await downloadAttachment(win.audioBlobKey, AbortSignal.timeout(STORAGE_TIMEOUT_MS));
    } catch (err) {
      log.error({ err, route: "GET /api/wins/:id/audio" }, "Win audio storage unavailable");
      return errorResponse(503, "STORAGE_UNAVAILABLE", "Voice playback is temporarily unavailable.");
    }
    if (!audio) return errorResponse(404, "NOT_FOUND", "Recording not found");

    const length = audio.data.byteLength;
    const headers = new Headers({
      ...PRIVATE_HEADERS,
      "Content-Type": audio.contentType,
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
    });
    const range = request.headers.get("range");
    if (!range) {
      headers.set("Content-Length", String(length));
      return new Response(audio.data, { headers });
    }

    const bytes = audioRange(range, length);
    if (!bytes) {
      headers.set("Content-Range", `bytes */${length}`);
      headers.delete("Content-Type");
      return new Response(null, { status: 416, headers });
    }
    const { start, end } = bytes;
    headers.set("Content-Range", `bytes ${start}-${end}/${length}`);
    headers.set("Content-Length", String(end - start + 1));
    return new Response(audio.data.subarray(start, end + 1), { status: 206, headers });
  } catch (err) {
    if (err instanceof AuthUnavailableError) return errorResponse(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable");
    log.error({ err, route: "GET /api/wins/:id/audio" }, "Failed to load win recording");
    return errorResponse(500, "INTERNAL_ERROR", "Unable to load win recording");
  }
}
