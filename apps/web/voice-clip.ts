export const MAX_VOICE_SECONDS = 60;
export const MAX_VOICE_BYTES = 3 * 1024 * 1024;

export const VOICE_RECORDING_TYPES = [
  "audio/webm;codecs=opus",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;
