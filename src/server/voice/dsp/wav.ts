import { SAMPLE_RATE, type Pcm } from "./types.js";

const HEADER_BYTES = 44;

/** RIFF PCM16 mono. */
export function encodeWav(x: Pcm, sampleRate = SAMPLE_RATE): Buffer {
  if (!Number.isInteger(sampleRate) || sampleRate <= 0 || sampleRate > 0x7fffffff) {
    throw new RangeError(`WAV sample rate must be a positive integer, got ${sampleRate}`);
  }
  const dataBytes = x.length * 2;
  const buf = Buffer.alloc(HEADER_BYTES + dataBytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(HEADER_BYTES - 8 + dataBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const scaled = v - v === 0 ? Math.round(v * 32768) : 0;
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, scaled)), HEADER_BYTES + 2 * i);
  }
  return buf;
}

/** Reads PCM16 WAV, mono or stereo (averaged to mono). Skips unknown chunks such as LIST and honours odd-size padding. */
export function decodeWav(buf: Buffer): { pcm: Pcm; sampleRate: number } {
  if (buf.length < 12 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Not a RIFF/WAVE file");
  }
  let channels = 0;
  let sampleRate = 0;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      if (size < 16 || body + 16 > buf.length) throw new Error("WAV fmt chunk is truncated");
      let format = buf.readUInt16LE(body);
      if (format === 0xfffe && size >= 26 && body + 26 <= buf.length) format = buf.readUInt16LE(body + 24);
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      const bits = buf.readUInt16LE(body + 14);
      if (format !== 1 || bits !== 16) throw new Error(`Unsupported WAV encoding: only 16-bit PCM is supported (format ${format}, ${bits} bits)`);
      if (channels !== 1 && channels !== 2) throw new Error(`Unsupported WAV channel count: ${channels}`);
      if (sampleRate <= 0) throw new Error("WAV sample rate is zero");
    } else if (id === "data") {
      if (channels === 0) throw new Error("WAV data chunk appears before the fmt chunk");
      const available = Math.min(size, buf.length - body);
      const frames = Math.floor(available / (2 * channels));
      const pcm = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const at = body + i * 2 * channels;
        pcm[i] = channels === 1
          ? buf.readInt16LE(at) / 32768
          : (buf.readInt16LE(at) + buf.readInt16LE(at + 2)) / 65536;
      }
      return { pcm, sampleRate };
    }
    offset = body + size + (size % 2);
  }
  throw new Error("WAV file has no data chunk");
}
