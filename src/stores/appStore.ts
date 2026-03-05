import { create } from "zustand";

export type RecordingState = "idle" | "recording" | "paused";

export interface TranscriptSegment {
  id: number;
  meetingId: string;
  startMs: number;
  endMs: number;
  text: string;
  speaker: string | null;
}

interface AppState {
  recordingState: RecordingState;
  dbInitialized: boolean;
  currentMeetingId: string | null;
  transcriptSegments: TranscriptSegment[];
  setRecordingState: (state: RecordingState) => void;
  setDbInitialized: (value: boolean) => void;
  setCurrentMeetingId: (id: string | null) => void;
  appendTranscriptSegment: (segment: TranscriptSegment) => void;
  clearTranscriptSegments: (meetingId?: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  recordingState: "idle",
  dbInitialized: false,
  currentMeetingId: null,
  transcriptSegments: [],
  setRecordingState: (recordingState) => set({ recordingState }),
  setDbInitialized: (dbInitialized) => set({ dbInitialized }),
  setCurrentMeetingId: (currentMeetingId) => set({ currentMeetingId }),
  appendTranscriptSegment: (segment) =>
    set((s) => ({ transcriptSegments: [...s.transcriptSegments, segment] })),
  clearTranscriptSegments: (meetingId) =>
    set((s) => ({
      transcriptSegments: meetingId
        ? s.transcriptSegments.filter((t) => t.meetingId !== meetingId)
        : [],
    })),
}));
