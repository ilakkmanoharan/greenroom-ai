/**
 * Build a WAV file (44-byte header + 16-bit PCM mono) from Int16Array.
 * Sample rate 16000 (Whisper-friendly).
 */
export function encodeWav(pcm: Int16Array, sampleRate = 16000): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  let offset = 0;

  function writeU32(v: number) {
    view.setUint32(offset, v, true);
    offset += 4;
  }
  function writeU16(v: number) {
    view.setUint16(offset, v, true);
    offset += 2;
  }

  // RIFF header
  view.setUint8(offset++, 0x52); // "RIFF"
  view.setUint8(offset++, 0x49);
  view.setUint8(offset++, 0x46);
  view.setUint8(offset++, 0x46);
  writeU32(36 + dataSize); // chunk size
  view.setUint8(offset++, 0x57); // "WAVE"
  view.setUint8(offset++, 0x41);
  view.setUint8(offset++, 0x56);
  view.setUint8(offset++, 0x45);
  view.setUint8(offset++, 0x66); // "fmt "
  view.setUint8(offset++, 0x6d);
  view.setUint8(offset++, 0x74);
  view.setUint8(offset++, 0x20);
  writeU32(16); // subchunk1 size (PCM)
  writeU16(1); // audio format (PCM)
  writeU16(numChannels);
  writeU32(sampleRate);
  writeU32(byteRate);
  writeU16(blockAlign);
  writeU16(bitsPerSample);
  view.setUint8(offset++, 0x64); // "data"
  view.setUint8(offset++, 0x61);
  view.setUint8(offset++, 0x74);
  view.setUint8(offset++, 0x61);
  writeU32(dataSize);

  const pcmView = new Int16Array(buffer, 44, pcm.length);
  pcmView.set(pcm);
  return buffer;
}
