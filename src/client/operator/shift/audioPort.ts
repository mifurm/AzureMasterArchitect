import type { LineTiming } from "../../../shared/voice/types";
import type { CallTemplate } from "./model";

/** When each line of a call is spoken in its audio. While the voice is heard the script follows it. */
export interface AudioTimeline {
  lines: readonly LineTiming[];
}

/** Only calls that ring are spoken; a text message or an app contact is written. */
export const hasVoice = (template: Pick<CallTemplate, "channel">): boolean => template.channel === "voice" || template.channel === "ecall";

/**
 * What the shift asks of the sound of its calls. The shift owns no audio: it tells this port when a call arrives, is
 * answered, held or ended, and the port plays the voice. While a voice is playing it leads and the script's clock follows it.
 */
export interface CallAudioPort {
  /** A call has arrived: get its voice ready while it rings. */
  prepare(callId: string, template: CallTemplate): void;
  /** Called inside the operator's own gesture, the only moment a browser lets a page start sound. */
  unlock(): void;
  /** The call is on the line. Resolves with its timeline once the voice can play, or nothing; a voice that comes later goes to `attach`. */
  start(callId: string, template: CallTemplate, attach: (timeline: AudioTimeline) => void): Promise<AudioTimeline | undefined>;
  /** Seconds into the call's voice while it is playing, otherwise nothing. */
  position(callId: string): number | undefined;
  /** Plays or pauses the call's voice. `at` is where the script is, for a voice that has to catch up with it. */
  setPlaying(callId: string, playing: boolean, at?: number): void;
  end(callId: string): void;
  endAll(): void;
}
