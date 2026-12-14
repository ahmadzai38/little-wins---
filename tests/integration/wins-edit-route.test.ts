import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  currentUserId: vi.fn<() => Promise<string | null>>(),
}));

vi.mock("../../packages/auth/src/index.ts", () => ({
  currentUserId: session.currentUserId,
  AuthUnavailableError: class extends Error {},
}));

const origin = "http://localhost";
const input = { reflection: "  Finished my first 10k  ", category: "FITNESS", latitude: 40.72, longitude: -74.01 };
let patch: typeof import("../../apps/web/app/api/wins/[id]/route").PATCH;
let prisma: typeof import("@project/db").prisma;
let owner: string;
let otherUser: string;

beforeAll(async () => {
  process.env.PGLITE_DATA_DIR = "memory://";
  delete process.env.DATABASE_URL;
  ({ prisma } = await import("@project/db"));
  ({ PATCH: patch } = await import("../../apps/web/app/api/wins/[id]/route"));
  owner = (await prisma.user.create({ data: { email: "edit-owner@example.com" } })).id;
  otherUser = (await prisma.user.create({ data: { email: "edit-other@example.com" } })).id;
}, 30_000);

beforeEach(() => {
  session.currentUserId.mockResolvedValue(owner);
});

function editWin(id: string, body = JSON.stringify(input), requestOrigin = origin) {
  return patch(new Request(origin + "/api/wins/" + id, {
    method: "PATCH",
    headers: { Origin: requestOrigin, "Content-Type": "application/json" },
    body,
  }), { params: Promise.resolve({ id }) });
}

function createWin() {
  return prisma.win.create({
    data: {
      userId: owner,
      reflection: "Ran in the park",
      category: "PERSONAL",
      photoBlobKey: "photo-key",
      createdAt: new Date("2026-11-01T12:00:00Z"),
    },
  });
}

describe("PATCH /api/wins/:id", () => {
  it("updates the original row, preserves its photo and date, and can move or clear a location", async () => {
    const original = await createWin();
    const response = await editWin(original.id);

    expect(response.status).toBe(200);
    const { win } = await response.json();
    expect(win).toMatchObject({
      ...input,
      reflection: "Finished my first 10k",
      id: original.id,
      userId: owner,
      createdAt: original.createdAt.toISOString(),
      photoUrl: "/api/wins/" + original.id + "/photo",
    });
    expect(win).not.toHaveProperty("photoBlobKey");

    const moved = await editWin(original.id, JSON.stringify({ ...input, latitude: 0, longitude: 0 }));
    expect(moved.status).toBe(200);
    await expect(moved.json()).resolves.toMatchObject({ win: { latitude: 0, longitude: 0 } });

    const cleared = await editWin(original.id, JSON.stringify({ ...input, latitude: null, longitude: null }));
    expect(cleared.status).toBe(200);
    await expect(prisma.win.findUniqueOrThrow({ where: { id: original.id } })).resolves.toMatchObject({
      latitude: null,
      longitude: null,
      photoBlobKey: original.photoBlobKey,
      createdAt: original.createdAt,
    });
  });

  it("returns the same 404 for foreign and unknown wins", async () => {
    const original = await createWin();
    session.currentUserId.mockResolvedValue(otherUser);
    const foreign = await editWin(original.id);
    const missing = await editWin("missing-win");
    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await foreign.json()).toEqual(await missing.json());
    await expect(prisma.win.findUniqueOrThrow({ where: { id: original.id } })).resolves.toEqual(original);
  });

  it("rejects a missing session and a mismatched origin", async () => {
    const original = await createWin();
    session.currentUserId.mockResolvedValueOnce(null);
    const unsigned = await editWin(original.id);
    const badOrigin = await editWin(original.id, undefined, "https://example.net");
    expect(unsigned.status).toBe(401);
    expect(badOrigin.status).toBe(403);
    await expect(prisma.win.findUniqueOrThrow({ where: { id: original.id } })).resolves.toEqual(original);
  });

  it.each([
    ["malformed JSON", "{", "BAD_JSON"],
    ["blank reflection", JSON.stringify({ ...input, reflection: "   " }), "VALIDATION"],
    ["unknown category", JSON.stringify({ ...input, category: "OTHER" }), "VALIDATION"],
    ["out-of-range location", JSON.stringify({ ...input, latitude: 91 }), "VALIDATION"],
    ["partial location", JSON.stringify({ ...input, longitude: null }), "VALIDATION"],
    ["omitted location", JSON.stringify({ reflection: input.reflection, category: input.category }), "VALIDATION"],
    ["client-supplied owner", JSON.stringify({ ...input, userId: "someone-else" }), "VALIDATION"],
  ])("rejects %s without changing the saved win", async (_label, body, code) => {
    const original = await createWin();
    const response = await editWin(original.id, body);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code } });
    await expect(prisma.win.findUniqueOrThrow({ where: { id: original.id } })).resolves.toEqual(original);
  });
});
