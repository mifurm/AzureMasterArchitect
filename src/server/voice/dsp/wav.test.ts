// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createRng } from "./rng.js";
import { whiteNoise } from "./noise.js";
import { decodeWav, encodeWav } from "./wav.js";
import { SAMPLE_RATE } from "./types.js";

const chunk = (id: string, body: Buffer): Buffer => {
  const header = Buffer.alloc(8);
  header.write(id, 0, "ascii");
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body, body.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
};

const fmt = (channels: number, rate: number, bits = 16, format = 1): Buffer => {
  const body = Buffer.alloc(16);
  body.writeUInt16LE(format, 0);
  body.writeUInt16LE(channels, 2);
  body.writeUInt32LE(rate, 4);
  body.writeUInt32LE(rate * channels * (bits / 8), 8);
  body.writeUInt16LE(channels * (bits / 8), 12);
  body.writeUInt16LE(bits, 14);
  return chunk("fmt ", body);
};

const riff = (...chunks: Buffer[]): Buffer => {
  const body = Buffer.concat([Buffer.from("WAVE", "ascii"), ...chunks]);
  const header = Buffer.alloc(8);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
};

const samples16 = (...values: number[]): Buffer => {
  const body = Buffer.alloc(values.length * 2);
  values.forEach((v, i) => body.writeInt16LE(v, i * 2));
  return body;
};

describe("wav", () => {
  it("writes a canonical 44-byte PCM16 mono header and round-trips within 1/16384", () => {
    const noise = whiteNoise(SAMPLE_RATE, createRng(4)).map((v) => v * 0.9);
    const wav = encodeWav(noise);
    expect(wav).toHaveLength(44 + 2 * noise.length);
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
    expect(wav.toString("ascii", 8, 16)).toBe("WAVEfmt ");
    expect(wav.readUInt16LE(20)).toBe(1);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(24_000);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(2 * noise.length);

    const decoded = decodeWav(wav);
    expect(decoded.sampleRate).toBe(24_000);
    expect(decoded.pcm).toHaveLength(noise.length);
    let worst = 0;
    for (let i = 0; i < noise.length; i++) worst = Math.max(worst, Math.abs(decoded.pcm[i] - noise[i]));
    expect(worst).toBeLessThan(1 / 16384);

    const extremes = decodeWav(encodeWav(Float32Array.from([2, -2, Number.NaN, Number.POSITIVE_INFINITY]), 8000));
    expect(Array.from(extremes.pcm)).toEqual([32767 / 32768, -1, 0, 0]);
    expect(extremes.sampleRate).toBe(8000);
    expect(decodeWav(encodeWav(new Float32Array(0))).pcm).toHaveLength(0);
  });

  it("decodes stereo as a mono mix, skips extra chunks and honours odd-size padding", () => {
    const stereo = riff(
      chunk("LIST", Buffer.from("INFOISFT\x05\x00\x00\x00abcd\x00", "binary").subarray(0, 17)),
      fmt(2, 44_100),
      chunk("junk", Buffer.from([1, 2, 3])),
      chunk("data", samples16(16384, -16384, 8192, 24576, 1000, 1000))
    );
    const decoded = decodeWav(stereo);
    expect(decoded.sampleRate).toBe(44_100);
    expect(Array.from(decoded.pcm)).toEqual([0, 0.5, 1000 / 32768]);

    const truncated = riff(fmt(1, 8000), chunk("data", samples16(1, 2, 3)).subarray(0, 8 + 5));
    expect(decodeWav(truncated).pcm).toHaveLength(2);

    const streaming = riff(fmt(1, 8000), chunk("data", samples16(100, 200)));
    streaming.writeUInt32LE(0xffffffff, streaming.length - 8);
    expect(Array.from(decodeWav(streaming).pcm)).toEqual([100 / 32768, 200 / 32768]);
  });

  it("throws a clear error on anything it cannot read", () => {
    expect(() => decodeWav(Buffer.from("OggS and some more bytes here"))).toThrow(/RIFF/);
    expect(() => decodeWav(Buffer.alloc(0))).toThrow(/RIFF/);
    expect(() => decodeWav(riff(fmt(1, 8000, 8), chunk("data", Buffer.alloc(4))))).toThrow(/16-bit/);
    expect(() => decodeWav(riff(fmt(1, 8000, 16, 3), chunk("data", Buffer.alloc(4))))).toThrow(/16-bit PCM/);
    expect(() => decodeWav(riff(fmt(6, 8000), chunk("data", Buffer.alloc(12))))).toThrow(/channel/);
    expect(() => decodeWav(riff(chunk("data", Buffer.alloc(4)), fmt(1, 8000)))).toThrow(/before the fmt/);
    expect(() => decodeWav(riff(fmt(1, 8000)))).toThrow(/no data/);
  });
});
