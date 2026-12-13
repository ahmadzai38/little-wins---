import { Category, prisma } from "@project/db";
import { z } from "zod";

export { RegisterInput, LoginInput, validateAuthInput } from "./auth-input";
export { MAX_WIN_PHOTO_BYTES, WinPhoto, winPhotoFormat } from "./win-photo";
export { getProfile, getProfilePhoto, getWinsRecap, ProfileName, RecapTimeZone, setProfilePhoto, updateProfileName } from "./profile";
export type { ProfileDetails, WinsRecap } from "./profile";

// Authentication-only lookup; never grants access or attaches a credential.
export async function registrationEmailExists(email: string) {
  return (await prisma.user.count({ where: { email: { equals: email, mode: "insensitive" } } })) > 0;
}

export const categorySchema = z.nativeEnum(Category);
export type WinCategory = z.infer<typeof categorySchema>;

// Derive private attachment URLs from the win ID and keep storage keys server-side.
function publicWin<T extends { id: string; photoUrl: string | null; photoBlobKey: string | null; audioBlobKey: string | null }>({
  photoBlobKey,
  audioBlobKey,
  ...win
}: T) {
  const url = `/api/wins/${encodeURIComponent(win.id)}`;
  return {
    ...win,
    photoUrl: photoBlobKey ? `${url}/photo` : null,
    audioUrl: audioBlobKey ? `${url}/audio` : null,
  };
}

export async function listWins(input: {
  userId: string;
  category?: WinCategory;
}) {
  const wins = await prisma.win.findMany({
    where: {
      userId: input.userId,
      ...(input.category === undefined ? {} : { category: input.category }),
    },
    orderBy: { createdAt: "desc" },
  });
  return wins.map(publicWin);
}

export async function getWin(input: { userId: string; id: string }) {
  const win = await prisma.win.findFirst({
    where: { id: input.id, userId: input.userId },
  });
  return win && publicWin(win);
}

export async function getWinPhoto(input: { userId: string; id: string }) {
  return prisma.win.findFirst({
    where: input,
    select: { photoBlobKey: true },
  });
}

export async function getWinAudio(input: { userId: string; id: string }) {
  return prisma.win.findFirst({
    where: input,
    select: { audioBlobKey: true },
  });
}

export async function attachWinPhoto(input: { userId: string; id: string; photoBlobKey: string }) {
  const result = await prisma.win.updateMany({
    where: { id: input.id, userId: input.userId, photoBlobKey: null },
    data: { photoBlobKey: input.photoBlobKey },
  });
  return result.count === 1;
}

const winFields = z.object({
  reflection: z.string().trim().max(500, "Keep it under 500 characters"),
  category: categorySchema,
  latitude: z.number().min(-90, "Latitude must be between -90 and 90").max(90, "Latitude must be between -90 and 90").nullable(),
  longitude: z.number().min(-180, "Longitude must be between -180 and 180").max(180, "Longitude must be between -180 and 180").nullable(),
});

function hasLocationPair({ latitude, longitude }: { latitude?: number | null; longitude?: number | null }) {
  return (latitude == null) === (longitude == null);
}

const locationPairError = {
  message: "Send both latitude and longitude, or neither",
  path: ["longitude"],
};

const newWinFields = winFields.partial({ latitude: true, longitude: true });

export const CreateWin = newWinFields
  .extend({ reflection: winFields.shape.reflection.min(1, "Reflection is required") })
  .refine(hasLocationPair, locationPairError);

export const CreateVoiceWin = newWinFields.extend({ submissionId: z.string().uuid() })
  .strict()
  .refine(hasLocationPair, locationPairError);

export const EditWin = winFields.strict().refine(hasLocationPair, locationPairError);

export type CreateWinInput = z.infer<typeof CreateWin>;

export async function createWin(input: { userId: string } & CreateWinInput) {
  const win = await prisma.win.create({
    data: {
      userId: input.userId,
      reflection: input.reflection,
      category: input.category,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
    },
  });
  return publicWin(win);
}

export async function createVoiceWin({
  id, userId, audioBlobKey, reflection, category, latitude, longitude,
}: { id: string; userId: string; audioBlobKey: string } & CreateWinInput) {
  const [win] = await prisma.win.createManyAndReturn({
    data: { id, userId, audioBlobKey, reflection, category, latitude, longitude },
    skipDuplicates: true,
  });
  return win ? publicWin(win) : null;
}

export async function updateWin({ id, userId, reflection, category, latitude, longitude }: {
  id: string;
  userId: string;
} & z.infer<typeof EditWin>) {
  const [win] = await prisma.win.updateManyAndReturn({
    where: { id, userId, ...(reflection ? {} : { audioBlobKey: { not: null } }) },
    data: { reflection, category, latitude, longitude },
  });
  return win ? publicWin(win) : null;
}

export async function deleteWin(input: { userId: string; id: string }) {
  const result = await prisma.win.deleteMany({
    where: { id: input.id, userId: input.userId },
  });

  return result.count === 1;
}
