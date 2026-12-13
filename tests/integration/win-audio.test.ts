import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_VOICE_BYTES } from "../../apps/web/voice-clip";

const mocks = vi.hoisted(() => ({
  currentUserId: vi.fn<() => Promise<string | null>>(),
  uploadAttachment: vi.fn(),
  downloadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("../../packages/auth/src/index.ts", () => ({
  currentUserId: mocks.currentUserId,
  AuthUnavailableError: class extends Error {},
}));
vi.mock("../../packages/services/src/index.ts", () => ({
  uploadAttachment: mocks.uploadAttachment,
  downloadAttachment: mocks.downloadAttachment,
  deleteAttachment: mocks.deleteAttachment,
}));
vi.mock("../../packages/log/src/index.ts", () => ({
  log: { error: mocks.logError, warn: vi.fn() },
}));

const origin = "http://localhost";
const webm = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 1, 0x42, 0xf7, 0x81);
const blobs = new Map<string, { data: Uint8Array<ArrayBuffer>; contentType: string }>();
let wins: typeof import("../../apps/web/app/api/wins/route");
let winDetails: typeof import("../../apps/web/app/api/wins/[id]/route");
let audio: typeof import("../../apps/web/app/api/wins/[id]/audio/route");
let owner: string;
let stranger: string;

beforeAll(async () => {
  process.env.PGLITE_DATA_DIR = "memory://";
  delete process.env.DATABASE_URL;
  const { prisma } = await import("@project/db");
  owner = (await prisma.user.create({ data: { email: "audio-owner@example.com" } })).id;
  stranger = (await prisma.user.create({ data: { email: "audio-stranger@example.com" } })).id;
  wins = await import("../../apps/web/app/api/wins/route");
  winDetails = await import("../../apps/web/app/api/wins/[id]/route");
  audio = await import("../../apps/web/app/api/wins/[id]/audio/route");
}, 30_000);

beforeEach(() => {
  vi.resetAllMocks();
  blobs.clear();
  mocks.currentUserId.mockResolvedValue(owner);
  mocks.uploadAttachment.mockImplementation(async (id, filename, contentType, data) => {
    const key = id + "/" + filename;
    blobs.set(key, { data: new Uint8Array(data), contentType });
    return key;
  });
  mocks.downloadAttachment.mockImplementation(async (key) => blobs.get(key) ?? null);
  mocks.deleteAttachment.mockImplementation(async (key) => { blobs.delete(key); });
});

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

function details() {
  return { submissionId: randomUUID(), category: "PERSONAL", reflection: "", latitude: 0, longitude: 0 };
}

async function saveVoice(fields = details(), clip = new File([webm], "recording.webm", { type: "audio/webm" }), requestOrigin = origin) {
  const form = new FormData();
  form.set("details", JSON.stringify(fields));
  form.set("audio", clip);
  const multipart = new Response(form);
  return wins.POST(new Request(origin + "/api/wins", {
    method: "POST",
    headers: { Origin: requestOrigin, "Content-Type": multipart.headers.get("content-type")! },
    body: await multipart.arrayBuffer(),
  }));
}

function play(id: string, range?: string) {
  return audio.GET(new Request(origin + "/api/wins/" + id + "/audio", {
    headers: range ? { Range: range } : undefined,
  }), context(id));
}

function patch(id: string, reflection: string) {
  return winDetails.PATCH(new Request(origin + "/api/wins/" + id, {
    method: "PATCH",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ category: "CAREER", reflection, latitude: null, longitude: null }),
  }), context(id));
}

describe("voice wins", () => {
  it("creates a voice-only win, keeps the blob key private, and serves exact bytes and ranges", async () => {
    const response = await saveVoice();
    expect(response.status).toBe(201);
    const { win } = await response.json();
    expect(win).toMatchObject({ reflection: "", audioUrl: "/api/wins/" + win.id + "/audio", latitude: 0 });
    expect(win).not.toHaveProperty("audioBlobKey");

    const playback = await play(win.id);
    expect(playback.status).toBe(200);
    expect(playback.headers.get("Content-Type")).toBe("audio/webm");
    expect(playback.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await playback.bytes()).toEqual(webm);

    const range = await play(win.id, "bytes=0-3");
    expect(range.status).toBe(206);
    expect(range.headers.get("Content-Range")).toBe("bytes 0-3/12");
    expect(await range.bytes()).toEqual(webm.subarray(0, 4));
    expect((await play(win.id, "bytes=-4")).status).toBe(206);
    expect((await play(win.id, "bytes=12-")).status).toBe(416);
  });

  it("rejects anonymous or foreign playback and removes access when a win is deleted", async () => {
    const { win } = await (await saveVoice()).json();
    mocks.currentUserId.mockResolvedValueOnce(null).mockResolvedValueOnce(stranger);
    expect((await play(win.id)).status).toBe(401);
    expect((await play(win.id)).status).toBe(404);
    expect(mocks.downloadAttachment).not.toHaveBeenCalled();

    const deleted = await winDetails.DELETE(new Request(origin + "/api/wins/" + win.id, {
      method: "DELETE", headers: { Origin: origin },
    }), context(win.id));
    expect(deleted.status).toBe(204);
    expect((await play(win.id)).status).toBe(404);
  });

  it("keeps failed uploads off the Timeline and returns the same win when a saved draft is retried", async () => {
    const fields = details();
    const before = await (await wins.GET(new Request(origin + "/api/wins"))).json();
    mocks.uploadAttachment.mockRejectedValueOnce(new Error("storage unavailable"));
    expect((await saveVoice(fields)).status).toBe(503);
    const after = await (await wins.GET(new Request(origin + "/api/wins"))).json();
    expect(after.wins).toHaveLength(before.wins.length);

    const initial = await saveVoice(fields);
    expect(initial.status).toBe(201);
    const { win } = await initial.json();
    const retry = await saveVoice(fields);
    expect(retry.status).toBe(200);
    expect((await retry.json()).win.id).toBe(win.id);
    expect(mocks.uploadAttachment).toHaveBeenCalledTimes(2);
  });

  it("converges concurrent saves for one recording and scopes idempotency to the owner", async () => {
    const fields = details();
    const responses = await Promise.all([saveVoice(fields), saveVoice(fields)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    const [first, second] = await Promise.all(responses.map((response) => response.json()));
    expect(first.win.id).toBe(second.win.id);
    expect(blobs.size).toBe(1);

    mocks.currentUserId.mockResolvedValue(stranger);
    const other = await saveVoice(fields);
    expect(other.status).toBe(201);
    expect((await other.json()).win.id).not.toBe(first.win.id);
  });

  it("rejects unauthenticated, cross-origin, oversized and mislabeled audio before storage", async () => {
    mocks.currentUserId.mockResolvedValueOnce(null);
    expect((await saveVoice()).status).toBe(401);
    expect((await saveVoice(details(), undefined, "https://other.example")).status).toBe(403);
    const oversized = new File([new Uint8Array(MAX_VOICE_BYTES + 80_000)], "large.webm", { type: "audio/webm" });
    expect((await saveVoice(details(), oversized)).status).toBe(400);
    expect((await saveVoice(details(), new File([webm], "wrong.mp4", { type: "audio/mp4" }))).status).toBe(400);
    expect(mocks.uploadAttachment).not.toHaveBeenCalled();
  });

  it("lets a voice win have an empty caption and keeps text-only validation in place", async () => {
    const { win } = await (await saveVoice({ ...details(), reflection: "A recorded win" })).json();
    const edited = await patch(win.id, "");
    expect(edited.status).toBe(200);
    expect((await edited.json()).win).toMatchObject({ reflection: "", audioUrl: win.audioUrl });

    const typed = (reflection: string) => wins.POST(new Request(origin + "/api/wins", {
      method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ category: "PERSONAL", reflection }),
    }));
    expect((await typed("")).status).toBe(400);
    const created = await typed("A typed win");
    expect(created.status).toBe(201);
    const typedWin = (await created.json()).win;
    expect(typedWin.audioUrl).toBeNull();
    expect((await patch(typedWin.id, "")).status).toBe(400);
  });
});
