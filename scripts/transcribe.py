#!/usr/bin/env python3
"""
Transcribe a WAV file with faster-whisper; print one JSON object per segment (start, end, text) to stdout.
Usage: pip install faster-whisper && python scripts/transcribe.py <path_to.wav>
Greenroom AI can spawn this from Tauri process_audio_chunk and parse stdout.
"""
import json
import sys
from pathlib import Path


def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: transcribe.py <wav_path>"}), file=sys.stderr)
        sys.exit(1)
    wav_path = Path(sys.argv[1])
    if not wav_path.exists():
        print(json.dumps({"error": f"File not found: {wav_path}"}), file=sys.stderr)
        sys.exit(1)
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print(
            json.dumps({"error": "Install with: pip install faster-whisper"}),
            file=sys.stderr,
        )
        sys.exit(1)
    model = WhisperModel("base", device="cpu", compute_type="int8")
    segments, _ = model.transcribe(str(wav_path), beam_size=1)
    for s in segments:
        out = {"start": s.start, "end": s.end, "text": s.text.strip()}
        print(json.dumps(out), flush=True)


if __name__ == "__main__":
    main()
