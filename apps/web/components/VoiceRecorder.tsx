"use client";

import type { useVoiceRecording } from "./useVoiceRecording";

type Recording = ReturnType<typeof useVoiceRecording>;

const CONTROL = "inline-flex min-h-11 items-center gap-2 rounded-full border border-[#5e6b5a]/60 bg-[#e9f0e2] px-4 text-sm font-semibold text-[#2b4a27] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b4a27] aria-disabled:opacity-60";

export default function VoiceRecorder({ recording }: { recording: Recording }) {
  const { supported, phase, elapsed, clip, previewUrl, error, start, stop, reset } = recording;
  if (!supported) return null;

  const recordingNow = phase === "recording";
  const waiting = phase === "requesting" || phase === "stopping";
  const timer = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
  const status = {
    idle: clip ? "Voice recording ready." : "",
    requesting: "Waiting for microphone access.",
    recording: "Recording voice.",
    stopping: "Finishing the recording.",
  }[phase];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        {previewUrl && clip && (
          <audio controls src={previewUrl} preload="metadata" aria-label="Play your recording" className="h-12 w-full max-w-64" />
        )}
        <button
          type="button"
          aria-disabled={waiting || undefined}
          onClick={() => {
            if (waiting) return;
            if (clip) reset();
            else if (recordingNow) stop();
            else void start();
          }}
          className={CONTROL}
        >
          {clip ? "Remove recording" : recordingNow ? "Stop recording" : "Record voice"}
        </button>
        {recordingNow && <span aria-label="Elapsed time" className="text-sm tabular-nums text-[#556251]">{timer}</span>}
      </div>
      <p role="status" className={waiting ? "text-sm text-[#556251]" : "sr-only"}>{status}</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
