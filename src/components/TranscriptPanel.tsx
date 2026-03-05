import { useCallback, useState } from "react";
import { useAppStore, type RecordingState, type TranscriptSegment } from "@/stores/appStore";
import { useRecording } from "@/hooks/useRecording";

export function TranscriptPanel() {
  const recordingState = useAppStore((s) => s.recordingState);
  const setRecordingState = useAppStore((s) => s.setRecordingState);
  const currentMeetingId = useAppStore((s) => s.currentMeetingId);
  const setCurrentMeetingId = useAppStore((s) => s.setCurrentMeetingId);
  const transcriptSegments = useAppStore((s) => s.transcriptSegments);
  const appendTranscriptSegment = useAppStore((s) => s.appendTranscriptSegment);
  const clearTranscriptSegments = useAppStore((s) => s.clearTranscriptSegments);

  const onSegment = useCallback(
    (payload: { id: number; meeting_id: string; start_ms: number; end_ms: number; text: string; speaker: string | null }) => {
      // Map backend snake_case to store camelCase
      appendTranscriptSegment({
        id: payload.id,
        meetingId: payload.meeting_id,
        startMs: payload.start_ms,
        endMs: payload.end_ms,
        text: payload.text,
        speaker: payload.speaker,
      });
    },
    [appendTranscriptSegment]
  );

  const [captureScreen, setCaptureScreen] = useState(false);
  const [browserMessage, setBrowserMessage] = useState<string | null>(null);
  const { start, startCapture, stop, stopCapture } = useRecording(currentMeetingId, onSegment);

  const handleToggleRecording = useCallback(async () => {
    setBrowserMessage(null);
    if (recordingState === "idle") {
      const meetingId = await start();
      if (!meetingId) {
        setBrowserMessage("Recording only works in the desktop app. Run: npm run tauri dev");
        return;
      }
      setCurrentMeetingId(meetingId);
      const ok = await startCapture({ captureScreen });
      if (!ok) {
        setCurrentMeetingId(null);
        return;
      }
      clearTranscriptSegments();
      setRecordingState("recording");
    } else if (recordingState === "recording") {
      if (!currentMeetingId) {
        setRecordingState("idle");
        return;
      }
      setRecordingState("idle");
      stopCapture();
      await stop(currentMeetingId);
      setCurrentMeetingId(null);
    }
  }, [recordingState, currentMeetingId, captureScreen, start, startCapture, stop, stopCapture, setRecordingState, setCurrentMeetingId, clearTranscriptSegments]);

  return (
    <div className="flex flex-col h-full">
      <header className="shrink-0 px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-medium text-zinc-200">Live transcript</h2>
          <p className="text-sm text-zinc-500 mt-0.5">
            Real-time transcription appears here. Start recording to begin.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-4">
            {recordingState === "idle" && (
              <label className="flex items-center gap-2 text-sm text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={captureScreen}
                  onChange={(e) => setCaptureScreen(e.target.checked)}
                  className="rounded border-zinc-600"
                />
                Include screen
              </label>
            )}
            <RecordButton state={recordingState} onToggle={handleToggleRecording} />
          </div>
          {browserMessage && (
            <p className="text-sm text-amber-400/90 max-w-md text-right">{browserMessage}</p>
          )}
        </div>
      </header>
      <div className="flex-1 overflow-auto p-6">
        <TranscriptList segments={transcriptSegments} />
      </div>
    </div>
  );
}

function RecordButton({
  state,
  onToggle,
}: {
  state: RecordingState;
  onToggle: () => void;
}) {
  const isRecording = state === "recording";

  return (
    <button
      type="button"
      onClick={onToggle}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
        isRecording
          ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
          : "bg-zinc-700 text-zinc-200 hover:bg-zinc-600"
      }`}
      aria-pressed={isRecording}
    >
      <span
        className={`w-3 h-3 rounded-full ${isRecording ? "bg-red-400 animate-pulse" : "bg-zinc-400"}`}
        aria-hidden
      />
      {isRecording ? "Stop recording" : "Start recording"}
    </button>
  );
}

function TranscriptList({ segments }: { segments: TranscriptSegment[] }) {
  if (segments.length === 0) {
    return (
      <div className="max-w-3xl mx-auto text-zinc-400 text-sm">
        <p>No transcript yet.</p>
        <p className="mt-2">Use the record button to capture meeting audio. Chunks are sent for transcription when Whisper is configured.</p>
      </div>
    );
  }
  return (
    <div className="max-w-3xl mx-auto space-y-3">
      {segments.map((seg) => (
        <div
          key={seg.id}
          className="text-zinc-200 text-sm py-1 border-b border-zinc-800/50 last:border-0"
        >
          {seg.speaker && (
            <span className="text-zinc-500 text-xs mr-2">{seg.speaker}</span>
          )}
          {seg.text}
        </div>
      ))}
    </div>
  );
}
