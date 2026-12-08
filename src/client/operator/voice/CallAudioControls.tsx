import type { TranscriptLine } from "../../../shared/types";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { useShiftState } from "../shift/ShiftProvider";
import { percent } from "../ui/format";
import { LetterKbd } from "../ui/LetterKbd";
import { MenuButton, type MenuEntry } from "../ui/Menu";
import { useHotkeys } from "../useHotkeys";
import type { VolumeLevel } from "./callAudio";
import { useAudioSnapshot, useCallAudio } from "./CallAudioProvider";

const volumeLabels = { low: "Quiet", medium: "Normal", high: "Loud" } as const satisfies Record<VolumeLevel, string>;
const qualityLabels = { clear: "Clear voices", realistic: "Realistic line", poor: "Poor line" } as const;

/** A recognised line is shown only where the recogniser and the script disagree enough for the operator to listen again. */
const heardThreshold = 0.8;

/** The call-audio button of the call controls: on or off (M), how loud, and how good the line is. */
export function AudioMenu({ live }: { live: boolean }) {
  const { t } = useI18n();
  const audio = useCallAudio();
  const snapshot = useAudioSnapshot();
  useHotkeys([{ key: "m", when: Boolean(audio) && live, handler: () => { if (audio) audio.setEnabled(!audio.getSnapshot().preferences.enabled); } }]);
  if (!audio || !snapshot) return null;
  const { preferences } = snapshot;
  const items: MenuEntry[] = [
    { kind: "heading", label: t("Call audio") },
    { id: "hear", label: t("Hear the call"), icon: preferences.enabled ? "volume" : "volume-off", hint: "M", checked: preferences.enabled, onSelect: () => audio.setEnabled(!preferences.enabled) },
    { kind: "separator" },
    { kind: "heading", label: t("Volume") },
    ...(Object.keys(volumeLabels) as VolumeLevel[]).map((level): MenuEntry => ({
      id: `volume-${level}`, label: t(volumeLabels[level]), checked: preferences.volume === level, onSelect: () => audio.setVolume(level)
    })),
    { kind: "separator" },
    { kind: "heading", label: `${t("Line quality")} · ${t("Applies to the next call.")}` },
    ...(Object.keys(qualityLabels) as (keyof typeof qualityLabels)[]).map((quality): MenuEntry => ({
      id: `quality-${quality}`, label: t(qualityLabels[quality]), checked: preferences.quality === quality, onSelect: () => audio.setQuality(quality)
    })),
    { kind: "separator" },
    { kind: "heading", label: t("Calls can contain simulated screams and loud sounds.") }
  ];
  return (
    <MenuButton label={t("Call audio")} items={items} className="op-btn op-audio-btn">
      <Icon name={preferences.enabled ? "volume" : "volume-off"} size={16} />{t("Audio")}<LetterKbd>M</LetterKbd>
    </MenuButton>
  );
}

/** What the operator is told they hear besides the words: where the caller is, and the sounds around them while they last. */
export function SoundLine({ callId }: { callId: string }) {
  const { t, tr } = useI18n();
  const snapshot = useAudioSnapshot();
  const { speed } = useShiftState();
  if (!snapshot || snapshot.callId !== callId || !snapshot.preferences.enabled) return null;
  const { status, environment, cues } = snapshot;
  const note = status === "blocked" ? t("Your browser blocked the sound. Press a key or click to hear the call.")
    : status === "unavailable" ? t("The voice is not available. The call is shown as text.")
      : status === "preparing" ? t("Preparing the voice…")
        : speed !== 1 && (status === "playing" || status === "paused" || status === "ready") ? t("Voice plays at 1× speed only.") : undefined;
  const heard = status === "playing" || status === "paused" || status === "ready";
  const read = Object.values(snapshot.recognition);
  if (!note && !(heard && (environment || cues.length || read.length))) return null;
  return (
    <div className="op-tx-sound" data-status={status}>
      <Icon name="volume" size={13} />
      {note ? <span className="op-snd-note">{note}</span> : (
        <>
          {environment && <strong className="op-snd-env">{tr(environment)}</strong>}
          {cues.length > 0 && <span className="op-snd-cues">{cues.map(cue => tr(cue)).join(" · ")}</span>}
          {read.length > 0 && (
            <span className="op-snd-rec" title={snapshot.recogniser}>
              {t("Recogniser: {same} of {total} caller lines read as in a clear voice", { same: read.filter(line => line.agreement >= heardThreshold).length, total: read.length })}
            </span>
          )}
        </>
      )}
    </div>
  );
}

/** What the speech recogniser (MAI-Transcribe) wrote down for a caller's line, when it is not what the line says. */
export function HeardNote({ line, lang }: { line: TranscriptLine; lang?: string }) {
  const { t, locale } = useI18n();
  const snapshot = useAudioSnapshot();
  const heard = snapshot?.recognition[line.id];
  if (!heard || line.speaker !== "Caller" || heard.agreement >= heardThreshold) return null;
  return (
    <p className="op-heard" title={snapshot?.recogniser}>
      <Icon name="mic" size={12} />
      <span className="op-heard-k">{t("Recogniser heard")}</span>
      <q lang={lang} dir="auto">{heard.heard.trim() || t("nothing")}</q>
      <b>{percent(heard.agreement * 100, locale)}</b>
    </p>
  );
}
