import { DefaultAzureCredential } from "@azure/identity";
import { writeFileSync } from "node:fs";
import { getScenario } from "../../src/server/data/scenarios.js";
import { agreementOf } from "../../src/shared/voice/agreement.js";
import { recognitionLocale, transcriptionModel } from "../../src/shared/voice/catalogue.js";
import { buildSsml } from "../../src/shared/voice/ssml.js";
import { sceneFor, voicedScenarioIds } from "../../src/shared/voice/scenes.js";
import { voiceQualities, type VoiceChannel, type VoiceQuality } from "../../src/shared/voice/types.js";
import { createSpeechClient, loadSpeechConfig } from "../../src/server/voice/azure.js";
import { callerSlice, renderCall, type ScriptLine } from "../../src/server/voice/render.js";

/**
 * Renders a simulated call to a WAV file with the code the server runs, so a voice or a scene can be tuned and listened to
 * without starting the application, and prints when each voice is heard and what the recogniser made of the caller's lines.
 *
 *   npm run voice:render -- <scenario-id|all> [clear|realistic|poor] [voice|ecall] [--out file.wav] [--recognise]
 *
 * It signs in as you (az login) and needs SPEECH_REGION and SPEECH_ENDPOINT (the Azure AI Speech resource's address),
 * or SPEECH_REGION and SPEECH_KEY. See docs/operator-voice.md.
 */
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const positional = args.filter((value, index) => !value.startsWith("--") && args[index - 1] !== "--out");
const [target, quality = "realistic", channel = "voice"] = positional;

if (!target || !voiceQualities.includes(quality as VoiceQuality) || !["voice", "ecall"].includes(channel)) {
  console.error("Usage: npm run voice:render -- <scenario-id|all> [clear|realistic|poor] [voice|ecall] [--out file.wav] [--recognise]");
  console.error(`Spoken calls: ${voicedScenarioIds.join(", ")}`);
  process.exit(2);
}

const config = loadSpeechConfig(process.env);
if (!config) {
  console.error("Set SPEECH_REGION and SPEECH_ENDPOINT (or SPEECH_KEY).");
  process.exit(2);
}
const client = createSpeechClient(config, new DefaultAzureCredential());

const renderOne = async (scenarioId: string) => {
  const scenario = getScenario(scenarioId);
  const scene = sceneFor(scenarioId, channel as VoiceChannel);
  if (!scenario || !scene) throw new Error(`${scenarioId} has no voice.`);
  const lines: ScriptLine[] = scenario.steps.flatMap(step => step.transcript).map(({ id, atSeconds, speaker, original, language }) => ({ id, atSeconds, speaker, original, language }));
  const started = Date.now();
  const rendered = await renderCall({
    scenarioId, channel: channel as VoiceChannel, quality: quality as VoiceQuality, lines, scene,
    speak: utterance => client.synthesize(buildSsml(utterance))
  });
  const file = option("--out") ?? `${scenarioId}-${quality}.wav`;
  writeFileSync(file, rendered.wav);
  console.log(`\n${scenarioId} (${quality}, ${channel}): ${rendered.durationSec.toFixed(1)} s, ${(rendered.wav.length / 1024).toFixed(0)} KiB, rendered in ${Date.now() - started} ms -> ${file}`);
  console.log(`  voices: ${rendered.voices.join(", ")}   surroundings: ${rendered.environment}`);
  for (const line of rendered.lines) {
    const scripted = lines.find(item => item.id === line.id)?.atSeconds ?? 0;
    console.log(`  ${line.startSec.toFixed(1).padStart(5)}-${line.endSec.toFixed(1).padStart(5)} s  ${line.speaker.padEnd(8)} ${line.id.padEnd(16)} (script ${scripted} s${line.startSec - scripted > 0.05 ? `, delayed ${(line.startSec - scripted).toFixed(1)} s` : ""})`);
  }
  if (rendered.cues.length) console.log(`  sounds: ${rendered.cues.map(cue => `${cue.text} ${cue.fromSec.toFixed(0)}-${cue.toSec.toFixed(0)} s`).join("; ")}`);
  if (flag("--recognise")) {
    const spoken = rendered.lines.filter(item => item.speaker === "Caller");
    for (const [index, line] of spoken.entries()) {
      const neighbours = { previousEnd: spoken[index - 1]?.endSec, nextStart: spoken[index + 1]?.startSec };
      const reference = lines.find(item => item.id === line.id);
      const locale = reference && recognitionLocale[reference.language];
      if (!reference || !locale) continue;
      const [clear, heard] = await Promise.all([rendered.voiceBus, rendered.callerBus].map(bus =>
        client.transcribe(callerSlice(bus, line.startSec, line.endSec, neighbours), locale, transcriptionModel)));
      console.log(`  ${line.id.padEnd(16)} ${(agreementOf(clear.text, heard.text) * 100).toFixed(0).padStart(3)} % of the clear reading, ${(agreementOf(reference.original, heard.text) * 100).toFixed(0).padStart(3)} % of the script`);
      console.log(`      clear: ${clear.text}\n      line:  ${heard.text}`);
    }
  }
};

for (const scenarioId of target === "all" ? voicedScenarioIds : [target]) await renderOne(scenarioId);
