import { useCallback, useRef } from "react";
import { encodeWav } from "@/utils/wavEncoder";

const SAMPLE_RATE = 16000;
const CHUNK_DURATION_MS = 8000; // 8s chunks for transcription
const BUFFER_SIZE = 4096;

function isTauri(): boolean {
  return typeof window !== "undefined" && !!(window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
}

/** Payload from Tauri event (snake_case). */
export interface TranscriptSegmentPayload {
  id: number;
  meeting_id: string;
  start_ms: number;
  end_ms: number;
  text: string;
  speaker: string | null;
}

export function useRecording(
  meetingId: string | null,
  onSegment: (segment: TranscriptSegmentPayload) => void
) {
  const meetingIdRef = useRef(meetingId);
  meetingIdRef.current = meetingId;
  const onSegmentRef = useRef(onSegment);
  onSegmentRef.current = onSegment;
  const streamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const bufferRef = useRef<Int16Array>(new Int16Array(0));
  const bufferLengthRef = useRef(0);
  const chunkStartMsRef = useRef(0);

  const processChunk = useCallback(async () => {
    const mid = meetingIdRef.current;
    if (!mid || bufferLengthRef.current === 0) return;
    const pcm = bufferRef.current.slice(0, bufferLengthRef.current);
    bufferRef.current = new Int16Array(0);
    bufferLengthRef.current = 0;
    const wav = encodeWav(pcm, SAMPLE_RATE);
    const bytes = new Uint8Array(wav);
    let binary = "";
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    if (!isTauri()) {
      console.warn("Recording: Tauri not available, chunk not sent.");
      return;
    }
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const { listen } = await import("@tauri-apps/api/event");
      const unlisten = await listen<TranscriptSegmentPayload>("transcript-segment", (e) => {
        onSegmentRef.current(e.payload);
      });
      await invoke("process_audio_chunk", { meetingId: mid, base64Wav: base64 });
      unlisten();
    } catch (e) {
      console.error("process_audio_chunk failed:", e);
    }
  }, []);

  const start = useCallback(async (): Promise<string | null> => {
    if (!isTauri()) {
      return null; // Recording requires Tauri desktop app
    }
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const id = await invoke("start_meeting") as string;
      return id;
    } catch (e) {
      console.error("start_meeting failed:", e);
      return null;
    }
  }, []);

  const startCapture = useCallback(async (options?: { captureScreen?: boolean }): Promise<boolean> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      if (options?.captureScreen) {
        try {
          const screenStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: false,
          });
          screenStreamRef.current = screenStream;
        } catch (_) {
          // User cancelled or not supported
        }
      }
      const context = new AudioContext({ sampleRate: SAMPLE_RATE });
      contextRef.current = context;
      const source = context.createMediaStreamSource(stream);
      sourceRef.current = source;
      const processor = context.createScriptProcessor(BUFFER_SIZE, 1, 1);
      processorRef.current = processor;

      const samplesPerChunk = (CHUNK_DURATION_MS / 1000) * SAMPLE_RATE;
      bufferRef.current = new Int16Array(samplesPerChunk);
      bufferLengthRef.current = 0;
      chunkStartMsRef.current = Date.now();

      processor.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        const len = input.length;
        const buf = bufferRef.current;
        let blen = bufferLengthRef.current;
        for (let i = 0; i < len; i++) {
          const s = Math.max(-1, Math.min(1, input[i]));
          buf[blen++] = s * 32767;
        }
        bufferLengthRef.current = blen;
        if (blen >= samplesPerChunk) {
          processChunk();
          bufferRef.current = new Int16Array(samplesPerChunk);
          bufferLengthRef.current = 0;
          chunkStartMsRef.current = Date.now();
        }
      };
      source.connect(processor);
      processor.connect(context.destination);
      return true;
    } catch (e) {
      console.error("getUserMedia failed:", e);
      return false;
    }
  }, [processChunk]);

  const stop = useCallback(async (mid: string) => {
    if (!isTauri()) return;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("end_meeting", { meetingId: mid });
    } catch (e) {
      console.error("end_meeting failed:", e);
    }
  }, []);

  const stopCapture = useCallback(() => {
    if (processorRef.current && sourceRef.current && contextRef.current) {
      try {
        sourceRef.current.disconnect();
        processorRef.current.disconnect();
      } catch (_) {}
      processorRef.current = null;
      sourceRef.current = null;
      contextRef.current.close();
      contextRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (bufferLengthRef.current > 0 && meetingIdRef.current) {
      processChunk();
    }
  }, [processChunk]);

  return { start, startCapture, stop, stopCapture };
}
