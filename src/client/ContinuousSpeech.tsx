import { useEffect, useRef, useState } from "react";
import type * as SpeechSdk from "microsoft-cognitiveservices-speech-sdk";
import type { LiveTranscriptInput, SimulationSession } from "../shared/types";
import { api } from "./api";
import { queuePendingTurn, readPendingTurns, removePendingTurn, type OutboxStorage } from "./call-outbox";
import { useI18n } from "./i18n";
import { createSpeechConfig } from "./speech-config";

export interface ContinuousSpeechProps {
  disabled?: boolean;
  session?: SimulationSession;
  onStart: (assistanceMode: "demonstration" | "shadow") => Promise<SimulationSession>;
  onSessionChange: (session: SimulationSession) => void;
  onListeningChange: (active: boolean) => void;
}

const languages = {
  fi: { locale: "fi-FI", name: "Finnish" },
  sv: { locale: "sv-SE", name: "Swedish" },
  pl: { locale: "pl-PL", name: "Polish" },
  en: { locale: "en-US", name: "English" }
} as const;
type LanguageCode = keyof typeof languages;
type Recognizer = SpeechSdk.SpeechRecognizer | SpeechSdk.TranslationRecognizer;
const recordingByteLimit = 20 * 1024 * 1024;
const recordingChunkLimit = 1000;
const recordingChunkBytes = 1024 * 1024;
type AudioUpload = {
  sessionId: string;
  id: string;
  chunks: Blob[];
  next: number;
  totalBytes: number;
  limitReached: boolean;
  stopped: boolean;
  completed: boolean;
  failed?: boolean;
  flight?: Promise<void>;
};
type Capture = {
  sessionId?: string;
  assistanceMode?: "demonstration" | "shadow";
  ready?: Promise<void>;
  finish?: Promise<void>;
  recognizer?: Recognizer;
  audio?: SpeechSdk.AudioConfig;
  auth?: Awaited<ReturnType<typeof createSpeechConfig>>;
  stream?: MediaStream;
  recorder?: MediaRecorder;
  recorderStopped?: Promise<void>;
  upload?: AudioUpload;
  stopping: boolean;
  stopped: boolean;
  endRequested: boolean;
  closed: boolean;
  offsetBasis: number;
  seen: Set<string>;
};
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const seconds = (ticks: number) => Number.isFinite(ticks) ? Math.max(0, ticks / 10_000_000) : 0;

export function ContinuousSpeech(props: ContinuousSpeechProps) {
  const { tr } = useI18n();
  const callbacks = useRef(props);
  callbacks.current = props;
  const mounted = useRef(true);
  const capture = useRef<Capture | undefined>(undefined);
  const upload = useRef<AudioUpload | undefined>(undefined);
  const sendFlight = useRef<Promise<void> | undefined>(undefined);
  const blocked = useRef(false);
  const unsaved = useRef(new Map<string, LiveTranscriptInput>());
  const closedSessions = useRef(new Set<string>());
  const speaker = useRef<"Caller" | "Operator">("Caller");
  const [source, setSource] = useState<LanguageCode>("fi");
  const [working, setWorking] = useState<LanguageCode>("en");
  const [assistanceMode, setAssistanceMode] = useState<"demonstration" | "shadow">("demonstration");
  const [consent, setConsent] = useState(false);
  const [record, setRecord] = useState(false);
  const [phase, setPhase] = useState<"idle" | "starting" | "listening" | "stopping" | "stopped">("idle");
  const [interim, setInterim] = useState("");
  const [finals, setFinals] = useState<LiveTranscriptInput[]>([]);
  const [pending, setPending] = useState(0);
  const [audioPending, setAudioPending] = useState(0);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [recordingLimitReached, setRecordingLimitReached] = useState(false);
  const unloadState = useRef({ pending, audioPending });
  unloadState.current = { pending, audioPending };
  const busy = phase !== "idle";
  const savedOpenCall = props.session?.workflowMode === "live" && !props.session.callClosed &&
    !closedSessions.current.has(props.session.id);
  const notify = (value: unknown) => {
    console.error("Live speech:", value);
    if (mounted.current) setError(message(value));
  };
  const outboxMode = (id: string): OutboxStorage => {
    const mode = capture.current?.sessionId === id ? capture.current.assistanceMode :
      callbacks.current.session?.id === id ? callbacks.current.session.assistanceMode : undefined;
    return mode === "shadow" ? "memory" : "persistent";
  };
  const countPending = (id: string) => {
    const count = readPendingTurns(id, outboxMode(id)).length + unsaved.current.size;
    if (mounted.current) setPending(count);
    return count;
  };
  const apply = (next: SimulationSession) => {
    if (mounted.current) callbacks.current.onSessionChange(next);
  };

  const drain = (id: string): Promise<void> => {
    if (blocked.current) return Promise.resolve();
    if (sendFlight.current) return sendFlight.current;
    sendFlight.current = Promise.resolve().then(async () => {
      try {
        for (const input of unsaved.current.values()) {
          queuePendingTurn(id, input, outboxMode(id));
          unsaved.current.delete(input.id);
        }
        while (!blocked.current) {
          const input = readPendingTurns(id, outboxMode(id))[0];
          if (!input) break;
          const start = performance.now();
          const next = await api.appendLiveTurn(id, input);
          const durationMs = Math.max(0, performance.now() - start);
          removePendingTurn(id, input.id, outboxMode(id));
          apply(next);
          countPending(id);
          try {
            await api.recordLatency(id, input.id, durationMs);
          } catch (caught) {
            console.warn("Transcript acknowledged, but latency logging failed:", caught);
            if (mounted.current) setWarning(tr("Transcript saved; latency logging failed."));
          }
        }
      } catch (caught) {
        blocked.current = true;
        notify(caught);
      } finally {
        sendFlight.current = undefined;
        try { countPending(id); } catch (caught) { notify(caught); }
      }
    });
    return sendFlight.current;
  };

  const uploadAudio = (job: AudioUpload): Promise<void> => {
    if (job.failed) return Promise.resolve();
    if (job.flight) return job.flight;
    job.flight = Promise.resolve().then(async () => {
      try {
        while (job.next < job.chunks.length) {
          await api.appendRecording(job.sessionId, job.id, job.next, job.chunks[job.next]);
          job.chunks[job.next] = new Blob();
          job.next += 1;
        }
        if (job.stopped && !job.completed) {
          await api.completeRecording(job.sessionId, job.id);
          job.completed = true;
        }
      } catch (caught) {
        job.failed = true;
        notify(caught);
      } finally {
        job.flight = undefined;
        if (mounted.current) setAudioPending(job.chunks.length - job.next + (job.stopped && !job.completed ? 1 : 0));
      }
    });
    return job.flight;
  };

  const closeIfReady = async (current: Capture) => {
    if (!current.endRequested || current.closed || !current.sessionId) return;
    await drain(current.sessionId);
    if (countPending(current.sessionId) || (current.upload && !current.upload.completed)) {
      if (mounted.current) setWarning(tr("Call remains open until all pending evidence is saved. Retry explicitly."));
      return;
    }
    apply(await api.closeLiveCall(current.sessionId));
    current.closed = true;
    closedSessions.current.add(current.sessionId);
    if (capture.current === current) capture.current = undefined;
    if (mounted.current) setPhase("idle");
  };

  const finish = (current: Capture, endCall: boolean): Promise<void> => {
    current.endRequested ||= endCall;
    if (current.finish) return current.finish;
    current.stopping = true;
    if (mounted.current) setPhase("stopping");
    current.finish = (async () => {
      await current.ready;
      try {
        if (!current.stopped) {
          if (current.recognizer) {
            try {
              await new Promise<void>((resolve, reject) =>
                current.recognizer!.stopContinuousRecognitionAsync(resolve, reject));
            } catch (caught) { notify(caught); }
            try { current.recognizer.close(); } catch (caught) { notify(caught); }
          }
          try { current.auth?.dispose(); } catch (caught) { notify(caught); }
          try { current.audio?.close(); } catch (caught) { notify(caught); }
          if (current.recorder && current.recorder.state !== "inactive") {
            try { current.recorder.stop(); } catch (caught) { notify(caught); }
          }
          await current.recorderStopped;
          current.stopped = true;
        }
      } finally {
        // Release the physical microphone even if a browser/SDK cleanup operation fails.
        current.stream?.getTracks().forEach((track) => track.stop());
        callbacks.current.onListeningChange(false);
        if (mounted.current) setInterim("");
      }
      if (current.sessionId) await drain(current.sessionId);
      if (current.upload) await uploadAudio(current.upload);
      await closeIfReady(current);
    })().catch(notify).finally(() => {
      current.finish = undefined;
      if (mounted.current && !current.closed) setPhase("stopped");
    });
    return current.finish;
  };

  const fail = (current: Capture, caught: unknown) => {
    notify(caught);
    void finish(current, false);
    if (current.sessionId) {
      void api.reportLiveFailure(current.sessionId, message(caught)).then(apply).catch((failure: unknown) => {
        console.error("Manual fallback could not be logged; call evidence remains pending:", failure);
        if (mounted.current) setWarning(tr("Manual fallback could not be logged. Check connectivity and use manual mode."));
      });
    }
  };

  const endCall = () => {
    if (capture.current) {
      void finish(capture.current, true);
      return;
    }
    const active = callbacks.current.session;
    if (!active || active.workflowMode !== "live" || active.callClosed || closedSessions.current.has(active.id)) return;
    if (upload.current && !upload.current.completed && upload.current.sessionId !== active.id) {
      notify(new Error(tr("Finish the previous capture and retry its pending evidence before starting another.")));
      return;
    }
    // Reloaded calls have no microphone resources, but still use the same evidence/closure gate.
    const current: Capture = {
      sessionId: active.id, assistanceMode: active.assistanceMode, stopping: true, stopped: true, endRequested: true, closed: false,
      offsetBasis: 0, seen: new Set(),
      ...(upload.current?.sessionId === active.id ? { upload: upload.current } : {})
    };
    capture.current = current;
    setError("");
    void finish(current, true);
  };

  const start = () => {
    if (!consent || props.disabled) return;
    try {
      if (capture.current || unsaved.current.size || sendFlight.current ||
          (upload.current && !upload.current.completed) ||
          (props.session && readPendingTurns(props.session.id, outboxMode(props.session.id)).length)) {
        throw new Error(tr("Finish the previous capture and retry its pending evidence before starting another."));
      }
    } catch (caught) { notify(caught); return; }
    const current: Capture = {
      stopping: false, stopped: false, endRequested: false, closed: false, seen: new Set(), offsetBasis: 0
    };
    capture.current = current;
    setPhase("starting");
    setError("");
    setWarning("");
    setFinals([]);
    setRecordingLimitReached(false);
    blocked.current = false;
    callbacks.current.onListeningChange(true);
    current.ready = (async () => {
      try {
        const active = props.session?.workflowMode === "live" && !props.session.callClosed &&
          !closedSessions.current.has(props.session.id)
          ? props.session : await callbacks.current.onStart(assistanceMode);
        current.sessionId = active.id;
        current.assistanceMode = active.assistanceMode;
        if (active.workflowMode !== "live" || active.callClosed) throw new Error(tr("An open live call is required."));
        if (readPendingTurns(active.id, outboxMode(active.id)).length) {
          throw new Error(tr("Finish the previous capture and retry its pending evidence before starting another."));
        }
        current.offsetBasis = active.transcript.reduce((lastEnd, turn) => {
          const start = Number.isFinite(turn.atSeconds) ? Math.max(0, turn.atSeconds) : 0;
          const duration = typeof turn.durationSeconds === "number" && Number.isFinite(turn.durationSeconds)
            ? Math.max(0, turn.durationSeconds) : 0;
          return Math.max(lastEnd, start + duration);
        }, 0);
        apply(active);
        countPending(active.id);
        if (current.stopping) return;
        const sdk = await import("microsoft-cognitiveservices-speech-sdk");
        current.auth = await createSpeechConfig(sdk, languages[source].locale, source === working ? undefined : working);
        current.auth.config.outputFormat = sdk.OutputFormat.Detailed;
        if (current.stopping) return;
        if (record) {
          if (!globalThis.MediaRecorder) throw new Error(tr("Audio recording is not supported in this browser."));
          const mime = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/ogg"]
            .find((candidate) => MediaRecorder.isTypeSupported(candidate));
          if (!mime) throw new Error(tr("Audio recording is not supported in this browser."));
          const metadata = await api.createRecording(active.id, mime);
          const job: AudioUpload = {
            sessionId: active.id, id: metadata.id, chunks: [], next: 0, totalBytes: 0,
            stopped: false, completed: false, limitReached: false
          };
          current.upload = job;
          upload.current = job;
          if (current.stopping) { job.stopped = true; return; }
          current.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (current.stopping) { job.stopped = true; return; }
          current.audio = sdk.AudioConfig.fromStreamInput(current.stream);
          current.recorder = new MediaRecorder(current.stream, { mimeType: mime });
          current.recorderStopped = new Promise<void>((resolve) => {
            current.recorder!.onstop = () => { job.stopped = true; resolve(); };
          });
          current.recorder.ondataavailable = ({ data }) => {
            if (!data.size || job.limitReached) return;
            for (let offset = 0; offset < data.size;) {
              const size = Math.min(recordingChunkBytes, data.size - offset, recordingByteLimit - job.totalBytes);
              if (size <= 0 || job.chunks.length >= recordingChunkLimit) break;
              job.chunks.push(data.slice(offset, offset + size, mime));
              job.totalBytes += size;
              offset += size;
            }
            if (mounted.current) setAudioPending(job.chunks.length - job.next);
            if (job.totalBytes >= recordingByteLimit || job.chunks.length >= recordingChunkLimit) {
              job.limitReached = true;
              if (mounted.current) setRecordingLimitReached(true);
              fail(current, new Error(tr("Audio capture stopped at the 20 MiB or 1000-chunk limit. Existing audio is retained for retry; any audio beyond the limit is not saved.")));
            }
            if (!job.failed) void uploadAudio(job);
          };
          current.recorder.onerror = () => fail(current, new Error(tr("Audio recording failed.")));
          try { current.recorder.start(1000); }
          catch (caught) { current.recorderStopped = undefined; throw caught; }
        } else {
          // Sharing an explicit stream makes permission denial and track cleanup observable.
          current.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (current.stopping) return;
          current.audio = sdk.AudioConfig.fromStreamInput(current.stream);
        }
        current.recognizer = source === working
          ? new sdk.SpeechRecognizer(current.auth.config, current.audio)
          : new sdk.TranslationRecognizer(current.auth.config as SpeechSdk.SpeechTranslationConfig, current.audio);
        current.auth.bindRecognizer(current.recognizer, (caught) => fail(current, caught));
        current.recognizer.recognizing = (_sender: unknown, event: SpeechSdk.SpeechRecognitionEventArgs | SpeechSdk.TranslationRecognitionEventArgs) => {
          if (mounted.current) setInterim(event.result.text);
        };
        current.recognizer.recognized = (_sender: unknown, event: SpeechSdk.SpeechRecognitionEventArgs | SpeechSdk.TranslationRecognitionEventArgs) => {
          if (current.stopped || current.closed) return;
          const result = event.result;
          if (!result.text.trim() ||
              (result.reason !== sdk.ResultReason.RecognizedSpeech && result.reason !== sdk.ResultReason.TranslatedSpeech)) return;
          const providerId = result.resultId || `${result.offset}:${result.duration}:${result.text}`;
          if (current.seen.has(providerId)) return;
          current.seen.add(providerId);
          let confidence = 0;
          let confidenceSupplied = false;
          try {
            const detail = JSON.parse(result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult));
            const supplied: unknown = detail.NBest?.[0]?.Confidence;
            if (typeof supplied === "number" && Number.isFinite(supplied) && supplied >= 0 && supplied <= 1) {
              confidence = supplied;
              confidenceSupplied = true;
            }
          } catch { /* Translation responses do not always supply a confidence score. */ }
          const translated = "translations" in result
            ? (result as SpeechSdk.TranslationRecognitionResult).translations?.get(working)?.trim() : undefined;
          const input: LiveTranscriptInput = {
            id: crypto.randomUUID(), original: result.text,
            ...(translated ? { translated, translationLanguage: languages[working].name } : {}),
            language: languages[source].name, speaker: speaker.current, confidence,
            atSeconds: current.offsetBasis + seconds(result.offset), durationSeconds: seconds(result.duration),
            ...(current.upload ? { recordingId: current.upload.id } : {}),
            translationStatus: source === working ? "not-required" : translated ? "translated" : "unavailable"
          };
          if (mounted.current) {
            setInterim("");
            setFinals((previous) => [...previous, input]);
            if (!confidenceSupplied) setWarning(tr("No provider confidence supplied: manual verification required."));
          }
          try {
            queuePendingTurn(active.id, input, outboxMode(active.id));
            countPending(active.id);
            void drain(active.id);
          } catch (caught) {
            unsaved.current.set(input.id, input);
            if (mounted.current) setPending((count) => count + 1);
            blocked.current = true;
            fail(current, caught);
          }
        };
        current.recognizer.canceled = (_sender: unknown, event: SpeechSdk.SpeechRecognitionCanceledEventArgs | SpeechSdk.TranslationRecognitionCanceledEventArgs) => {
          if (!current.stopping) fail(current, new Error(event.errorDetails || tr("Live speech provider canceled recognition.")));
        };
        current.recognizer.sessionStopped = () => {
          if (!current.stopping) fail(current, new Error(tr("Live speech provider stopped unexpectedly.")));
        };
        await new Promise<void>((resolve, reject) =>
          current.recognizer!.startContinuousRecognitionAsync(resolve, reject));
        if (mounted.current && !current.stopping) setPhase("listening");
      } catch (caught) { fail(current, caught); }
    })();
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (capture.current) void finish(capture.current, false);
    };
  }, []);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      let outstanding = Boolean(capture.current && !capture.current.closed) ||
        unsaved.current.size > 0 || unloadState.current.pending > 0 || unloadState.current.audioPending > 0 ||
        Boolean(upload.current && !upload.current.completed);
      const id = callbacks.current.session?.id;
      if (!outstanding && id) {
        try { outstanding = readPendingTurns(id, outboxMode(id)).length > 0; }
        catch { outstanding = true; }
      }
      if (!outstanding) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);
  useEffect(() => {
    if (!props.session || capture.current) return;
    try { countPending(props.session.id); } catch (caught) { notify(caught); }
  }, [props.session?.id]);

  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    setError("");
    blocked.current = false;
    try {
      const id = capture.current?.sessionId ?? props.session?.id;
      if (id) await drain(id);
      if (upload.current) {
        upload.current.failed = false;
        await uploadAudio(upload.current);
      }
      if (capture.current?.stopped) await closeIfReady(capture.current);
    } catch (caught) { notify(caught); }
    finally { if (mounted.current) setRetrying(false); }
  };

  return (
    <section className="panel speech-demo continuous-speech" aria-label={tr("Continuous live speech")}>
      <h3>{tr("Continuous live speech")}</h3>
      <p>{tr("Synthetic demonstrations only. Speaker selection is manual, not automatic diarization.")}</p>
      <p>{tr("Transcript times concatenate recognition segments after the previous saved turn; they are not wall-clock timestamps.")}</p>
      <label>{tr("Capture mode")}
        <select value={savedOpenCall ? props.session?.assistanceMode ?? "demonstration" : assistanceMode}
          disabled={busy || !!savedOpenCall} onChange={(event) => {
            if (event.target.value === "demonstration" || event.target.value === "shadow") setAssistanceMode(event.target.value);
          }}>
          <option value="demonstration">{tr("Demonstration")}</option>
          <option value="shadow">{tr("Synthetic shadow evaluation")}</option>
        </select>
      </label>
      {(savedOpenCall ? props.session?.assistanceMode === "shadow" : assistanceMode === "shadow") &&
        <>
          <p>{tr("Shadow capture is synthetic only. Outputs are for evaluator review and cannot dispatch, guide a caller, or change ERICA.")}</p>
          <p>{tr("Unsaved shadow transcript turns stay in page memory and are lost on reload. Saved turns remain on the server.")}</p>
        </>}
      <label>
        <input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />
        {tr("I confirm that all spoken content is synthetic and contains no real personal data.")}
      </label>
      <label>
        <input type="checkbox" checked={record} disabled={busy} onChange={(event) => setRecord(event.target.checked)} />
        {tr("Opt in to synthetic audio recording")}
      </label>
      {record && <p>{tr("Recording requires server enablement. Pending audio is memory-only and is lost on reload; this is not production offline recording.")}</p>}
      <label>{tr("Source recognition language")}
        <select value={source} disabled={busy} onChange={(event) => setSource(event.target.value as LanguageCode)}>
          {Object.entries(languages).map(([code, option]) => <option key={code} value={code}>{tr(option.name)}</option>)}
        </select>
      </label>
      <label>{tr("Operator working language")}
        <select value={working} disabled={busy} onChange={(event) => setWorking(event.target.value as LanguageCode)}>
          {Object.entries(languages).map(([code, option]) => <option key={code} value={code}>{tr(option.name)}</option>)}
        </select>
      </label>
      <label>{tr("Current microphone speaker")}
        <select defaultValue="Caller" disabled={phase === "stopping"} onChange={(event) => { speaker.current = event.target.value as "Caller" | "Operator"; }}>
          <option value="Caller">{tr("Caller")}</option>
          <option value="Operator">{tr("Operator")}</option>
        </select>
      </label>
      <button type="button" disabled={props.disabled || !consent || busy || retrying || pending > 0 || audioPending > 0} onClick={start}>
        {tr("Start continuous microphone")}
      </button>
      <button type="button" disabled={(!busy && !savedOpenCall) || phase === "starting" || phase === "stopping" || retrying}
        onClick={endCall}>
        {tr("End live call")}
      </button>
      <p role="status">{tr("Live capture status")}: {tr({
        idle: "Microphone idle", starting: "Microphone starting", listening: "Microphone listening",
        stopping: "Microphone stopping", stopped: "Microphone stopped"
      }[phase])}</p>
      <p>{tr("Provisional recognition (not saved)")}</p>
      <output aria-live="polite" aria-label={tr("Provisional recognition (not saved)")}>{interim}</output>
      <ul aria-label={tr("Final microphone turns")}>
        {finals.map((turn) => <li key={turn.id}>
          <strong>{tr(turn.speaker)} · {tr(turn.language)}</strong>: {turn.original}
          {turn.translated && <p>{turn.translated}</p>}
          {turn.translationStatus === "unavailable" && <p>{tr("Translation unavailable; original preserved for manual handling.")}</p>}
        </li>)}
      </ul>
      <p>{tr("Pending transcript turns")}: {pending} · {tr("Pending audio uploads")}: {audioPending}</p>
      <button type="button" disabled={retrying || phase === "starting" || phase === "stopping"}
        onClick={() => void retry()}>{tr("Retry pending evidence")}</button>
      {warning && <p role="status">{tr(warning)}</p>}
      {recordingLimitReached && <p role="alert">{tr("Recording limit reached. Capture stopped; retry existing audio before ending the call. Audio beyond the limit is not saved.")}</p>}
      {error && <p role="alert">{tr(error)}</p>}
    </section>
  );
}
