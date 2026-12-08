import type { VoiceProfile } from "./types.js";

export type UtteranceRole = "operator" | "caller" | "bystander" | "vocal";

export interface Utterance {
  voice: VoiceProfile;
  text: string;
  role: UtteranceRole;
  /** How strained the delivery is, 0 to 1. */
  intensity?: number;
  /** The express-as style asked for; it is sent only when the voice has it. */
  style?: string;
  /** The locale of the words when it is not the voice's own, for a voice speaking another language. */
  textLocale?: string;
  pitchPercent?: number;
  ratePercent?: number;
}

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const percent = (value: number): string => `${value < 0 ? "-" : "+"}${Math.abs(Math.round(value))}%`;

const xmlText = (text: string): string => text
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .slice(0, 600)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll("\"", "&quot;");

/** The style to send: the one asked for if the voice has it, else the voice's natural register for the role, else none. */
export const chooseStyle = (voice: VoiceProfile, role: UtteranceRole, intensity: number, requested?: string): string | undefined => {
  if (requested && voice.styles.includes(requested)) return requested;
  if (role === "operator" && voice.styles.includes("customer_call_center")) return "customer_call_center";
  if (role === "caller" && intensity >= 0.45 && voice.styles.includes("fearful")) return "fearful";
  return undefined;
};

const emotional = new Set(["fearful", "shouting", "terrified", "angry", "sad", "excited", "whispering"]);

/** How much faster and higher a strained voice speaks. An emotional style already carries most of it. */
export const prosodyFor = (role: UtteranceRole, intensity: number, style?: string): { ratePercent: number; pitchPercent: number } => {
  const strain = clamp(intensity, 0, 1);
  if (role === "operator") return { ratePercent: -2, pitchPercent: 0 };
  if (role === "vocal") return { ratePercent: 0, pitchPercent: 0 };
  const styled = style !== undefined && emotional.has(style);
  if (role === "bystander") return { ratePercent: 14 + strain * 8, pitchPercent: 0 };
  return styled
    ? { ratePercent: strain * 6, pitchPercent: strain * 2 }
    : { ratePercent: strain * 20, pitchPercent: strain * 10 };
};

export const buildSsml = (utterance: Utterance): string => {
  const { voice, role } = utterance;
  const intensity = clamp(utterance.intensity ?? 0, 0, 1);
  const style = chooseStyle(voice, role, intensity, utterance.style);
  const base = prosodyFor(role, intensity, style);
  const rate = clamp(base.ratePercent + (utterance.ratePercent ?? 0), -20, 40);
  const pitch = clamp(base.pitchPercent + (utterance.pitchPercent ?? 0), -30, 60);
  let inner = xmlText(utterance.text);
  if (utterance.textLocale && utterance.textLocale !== voice.locale) inner = `<lang xml:lang="${utterance.textLocale}">${inner}</lang>`;
  if (Math.round(rate) !== 0 || Math.round(pitch) !== 0) {
    const attributes = [Math.round(rate) !== 0 ? `rate="${percent(rate)}"` : "", Math.round(pitch) !== 0 ? `pitch="${percent(pitch)}"` : ""].filter(Boolean).join(" ");
    inner = `<prosody ${attributes}>${inner}</prosody>`;
  }
  if (style) inner = `<mstts:express-as style="${style}">${inner}</mstts:express-as>`;
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts" xml:lang="${voice.locale}"><voice name="${voice.name}">${inner}</voice></speak>`;
};
