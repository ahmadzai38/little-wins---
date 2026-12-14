"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_VOICE_BYTES, MAX_VOICE_SECONDS, VOICE_RECORDING_TYPES } from "../voice-clip";

type Phase = "idle" | "requesting" | "recording" | "stopping";
type Clip = { file: File; submissionId: string };

type Session = {
  stream?: MediaStream;
  recorder?: MediaRecorder;
  chunks: Blob[];
  bytes: number;
  timer?: ReturnType<typeof setTimeout>;
  clock?: ReturnType<typeof setInterval>;
};

function stopTracks(stream?: MediaStream) {
  stream?.getTracks().forEach((track) => track.stop());
}

function release(session: Session) {
  clearTimeout(session.timer);
  clearInterval(session.clock);
  const recorder = session.recorder;
  if (recorder) {
    recorder.ondataavailable = null;
    recorder.onstop = null;
    recorder.onerror = null;
    if (recorder.state !== "inactive") recorder.stop();
  }
  stopTracks(session.stream);
}

function recordingType() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return undefined;
  return VOICE_RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

function microphoneError(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") return "Microphone access was blocked. Allow it in your browser and try again.";
  if (name === "NotFoundError") return "No microphone was found. Connect one and try again.";
  return "Couldn't record audio. Check your microphone and try again.";
}

export function useVoiceRecording() {
  const [mime, setMime] = useState<string>();
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [clip, setClip] = useState<Clip | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const current = useRef<Session | null>(null);

  useEffect(() => {
    setMime(recordingType());
    const endSession = () => {
      const session = current.current;
      current.current = null;
      if (session) release(session);
    };
    const pageHidden = () => {
      endSession();
      setPhase("idle");
      setClip(null);
      setError("");
    };
    window.addEventListener("pagehide", pageHidden);
    return () => {
      window.removeEventListener("pagehide", pageHidden);
      endSession();
    };
  }, []);

  useEffect(() => {
    if (!clip) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(clip.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [clip]);

  function end(session: Session) {
    if (current.current !== session) return false;
    current.current = null;
    release(session);
    setPhase("idle");
    return true;
  }

  function fail(session: Session, message: string) {
    if (end(session)) setError(message);
  }

  function stop() {
    const session = current.current;
    if (session?.recorder?.state !== "recording") return;
    clearTimeout(session.timer);
    clearInterval(session.clock);
    setPhase("stopping");
    session.recorder.stop();
    stopTracks(session.stream);
  }

  function reset() {
    if (current.current) end(current.current);
    setElapsed(0);
    setClip(null);
    setError("");
  }

  async function start() {
    if (!mime || current.current || clip) return;
    setError("");
    setElapsed(0);
    setPhase("requesting");
    const session: Session = { chunks: [], bytes: 0 };
    current.current = session;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (current.current !== session) {
        stopTracks(stream);
        return;
      }
      session.stream = stream;
      const recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64_000 });
      session.recorder = recorder;
      recorder.ondataavailable = ({ data }) => {
        if (current.current !== session || !data.size) return;
        session.bytes += data.size;
        if (session.bytes > MAX_VOICE_BYTES) {
          fail(session, "This clip is too large. Record a shorter clip.");
          return;
        }
        session.chunks.push(data);
      };
      recorder.onstop = () => {
        if (!end(session)) return;
        if (!session.bytes) {
          setError("The recording was empty. Try again.");
          return;
        }
        const file = new File(session.chunks, "voice-clip", { type: recorder.mimeType || mime });
        setClip({ file, submissionId: crypto.randomUUID() });
      };
      recorder.onerror = () => fail(session, microphoneError(null));
      recorder.start(250);
      const startedAt = performance.now();
      session.clock = setInterval(() => {
        setElapsed(Math.min(MAX_VOICE_SECONDS, Math.floor((performance.now() - startedAt) / 1000)));
      }, 250);
      session.timer = setTimeout(stop, MAX_VOICE_SECONDS * 1000);
      setPhase("recording");
    } catch (error) {
      fail(session, microphoneError(error));
    }
  }

  return { supported: Boolean(mime), phase, elapsed, clip, previewUrl, error, start, stop, reset };
}
