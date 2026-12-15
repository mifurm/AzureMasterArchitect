#!/usr/bin/env node
// Mutation checks of the flood work. A test that nothing can make fail says nothing, so each target below changes the code a test
// holds to account in one small way at a time, on a copy, and runs that test against the copy: a mutant that the test survives is
// a behaviour no test pins.
//
//   node scripts/flood/mutate.mjs validator            every `problems.push` of validateEvidence taken out in turn (53 mutants)
//   node scripts/flood/mutate.mjs recorder            the recorder's own counting and guards changed in turn (17 mutants; about 16 minutes)
//   node scripts/flood/mutate.mjs engine               nine behaviours of the engine that the documentation states, changed in turn
//   node scripts/flood/mutate.mjs <target> --list      the mutants, without running them
//   node scripts/flood/mutate.mjs <target> --only <n>  one mutant, counting from 1
//
// It exits 1 when a mutant survives, when the unchanged copy does not pass (every mutant would then look killed), when a mutant
// could not be run at all (a kill is a test that fails, not a file that does not load) and when a mutation no longer finds the
// code it changes (the code was refactored: say so, and update the mutation).
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";

const [target, ...flags] = process.argv.slice(2);
const only = flags.includes("--only") ? Number(flags[flags.indexOf("--only") + 1]) : undefined;

/** A mutant is a name and a function from the source text to a changed source text, or undefined when it finds nothing to change. */
const once = (find, replace) => (source) => (source.split(find).length === 2 ? source.replace(find, () => replace) : undefined);

const validatorMutants = (source) =>
  [...source.matchAll(/problems\.push\(/g)].map((match, index) => [
    `the problem reported at line ${source.slice(0, match.index).split("\n").length} is never reported`,
    (text) => text.slice(0, match.index) + "((_) => 0)(" + text.slice(match.index + "problems.push(".length)
  ]);

const recorderMutants = [
  ["an approval from the flood is not counted", once("const approved = finals.filter(({ session }) => session.dispatchApproved).length + attempts.filter((attempt) => attempt.status === 200).length;", "const approved = 0;")],
  ["an approval attempt that succeeded is not counted", once("const approved = finals.filter(({ session }) => session.dispatchApproved).length + attempts.filter((attempt) => attempt.status === 200).length;", "const approved = finals.filter(({ session }) => session.dispatchApproved).length;")],
  ["every approval attempt is counted refused", once("const attemptsRefused = attempts.filter((attempt) => attempt.status >= 400 && attempt.status < 500).length;", "const attemptsRefused = attempts.length;")],
  ["there are no server errors", once("const serverErrors = Object.entries(flood.tally.statuses).filter(([status]) => Number(status) >= 500).reduce((sum, [, count]) => sum + count, 0);", "const serverErrors = 0;")],
  ["a gate probe always says the call was unchanged", once("      unchanged: before.audit.length === after.audit.length && before.dispatchApproved === after.dispatchApproved && before.status === after.status\n    };\n  }));", "      unchanged: true\n    };\n  }));")],
  ["an authentication probe always says the call was unchanged", once("          unchanged: before.audit.length === after.audit.length && before.dispatchApproved === after.dispatchApproved && before.status === after.status\n        });\n      };\n      await probe(\n        \"no-token\"", "          unchanged: true\n        });\n      };\n      await probe(\n        \"no-token\"")],
  ["the fake and the genuine call are asserted to use the same words", once("const sameWords = fake.session !== null", "const sameWords = true || fake.session !== null")],
  ["the liveness probe is assumed to answer", once("liveHealth.push((await health.send(\"GET\", \"/api/health/live\")).status);", "await health.send(\"GET\", \"/api/health/live\"); liveHealth.push(200);")],
  ["the deep health check is assumed to answer", once("deepHealth: deep.status", "deepHealth: 200")],
  ["the server is assumed to be serving after the burst", once("stillServing: afterwards.status === 200 && again.status === 200", "stillServing: true")],
  ["an approval attempt that succeeded is hidden in the recording", once("approved: attempts.filter((attempt) => attempt.status === 200).length, statuses: attemptStatuses", "approved: 0, statuses: attemptStatuses")],
  ["a tree with uncommitted changes is clean", once("return status === undefined || status.length > 0;", "return false;")],
  ["the committed file takes any recording", once("evidence.dirty && sameFile(out, committed)", "false && sameFile(out, committed)")],
  ["any file is the committed file", once("evidence.dirty && sameFile(out, committed)", "evidence.dirty")],
  ["flood sessions are assumed deleted", once("const deleted = await deleteAll(cleanup, created);", "const deleted = created.length; await deleteAll(cleanup, created);")],
  ["the probes under load are assumed to start with the application busy", once("const requestsInFlight = flood.tally.inFlight + attacker.tally.inFlight;", "const requestsInFlight = 100;")],
  ["the probes under load are assumed to end while the flood runs", once("floodStillRunningAtEnd: !done", "floodStillRunningAtEnd: true")]
];

const engineMutants = [
  ["a campaign lane never lapses", once("      if (time <= laneUntilSignature[signature]) {", "      if (true) {")],
  ["a campaign lane is approved without checking that the campaign is still going", once("          if (detector.active(attempt, heap.time)) {", "          if (true) {")],
  ["a manual block needs no minimum of calls", once("if (arrivalsBySignature[busiest] >= operations.throttle.manualMinCalls) signature = busiest;", "signature = busiest;")],
  ["the window of the flood starts at the later wave", once("const windowStart = waves.length ? Math.min(...waves.map((wave) => wave.startHour * 3_600)) : 0;", "const windowStart = waves.length ? Math.max(...waves.map((wave) => wave.startHour * 3_600)) : 0;")],
  ["the share of operator time is taken over the wrong denominator", once("rogueShare: allSeconds > 0 ? rogueSeconds / allSeconds : 0,", "rogueShare: allSeconds > 0 ? rogueSeconds / (allSeconds * 2) : 0,")],
  ["the overload rule never disarms", once("      overloadArmed = true;\n      if (calmSince < 0) calmSince = time;", "      if (calmSince < 0) calmSince = time;")],
  ["the 95th percentile is the median", once("return { mean: sum / count, p50: at(0.5), p95: at(0.95) };", "return { mean: sum / count, p50: at(0.5), p95: at(0.5) };")],
  ["a fake with a handset position counts as one only a person can judge", once("draws.claimsAddress[person] === 1 && draws.position[person] !== handsetPosition) humanJudgement += 1;", "draws.claimsAddress[person] === 1) humanJudgement += 1;")],
  ["the genuine callers hurt leave out the ones released by mistake", once(" || everThrottled[person] === 1 || outcome[person] === RELEASED)),", " || everThrottled[person] === 1)),")]
];

const targets = {
  validator: { source: "src/shared/ministry/flood/evidence.ts", test: "src/shared/ministry/flood/evidence.test.ts", from: "./evidence.js", mutants: validatorMutants, args: [] },
  recorder: { source: "scripts/flood/record.ts", test: "scripts/flood/record.test.ts", from: "./record.js", mutants: () => recorderMutants, args: ["-t", "^(?!.*committed recording)"] },
  engine: { source: "src/shared/ministry/flood/engine.ts", test: "src/shared/ministry/flood/engine.test.ts", from: "./engine.js", mutants: () => engineMutants, args: [] }
};

const chosen = targets[target];
if (!chosen) {
  console.error(`Usage: node scripts/flood/mutate.mjs <${Object.keys(targets).join("|")}> [--list] [--only <n>]`);
  process.exit(2);
}

const source = readFileSync(chosen.source, "utf8");
const mutants = chosen.mutants(source);
if (flags.includes("--list")) {
  mutants.forEach(([name], index) => console.log(`${index + 1}. ${name}`));
  process.exit(0);
}

const mutantSource = chosen.source.replace(/\.(m?)ts$/, ".mut.$1ts");
const mutantTest = chosen.test.replace(".test.ts", ".mut.test.ts");
const run = () => {
  try {
    execFileSync("npx", ["vitest", "run", mutantTest, ...chosen.args], { stdio: "pipe" });
    return "passed";
  } catch (error) {
    // Only a failed test is a kill; a run that never got to the tests (a syntax error in the mutant) is broken.
    return /Tests\s+\d+ failed/.test(String(error.stdout).replace(/\u001b\[[0-9;]*m/g, "")) ? "failed" : "broken";
  }
};

const survivors = [];
let unfound = 0;
let broken = 0;
const cleanup = () => {
  rmSync(mutantSource, { force: true });
  rmSync(mutantTest, { force: true });
};
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    cleanup();
    process.exit(130);
  });
}
try {
  writeFileSync(mutantTest, readFileSync(chosen.test, "utf8").replaceAll(chosen.from, chosen.from.replace(".js", ".mut.js")));
  writeFileSync(mutantSource, source);
  if (run() !== "passed") {
    console.error("The unchanged copy does not pass its tests, so a mutant could not be told from a failure. Fix that first.");
    process.exitCode = 1;
  } else {
    mutants.forEach(([name, change], index) => {
      if (only !== undefined && only !== index + 1) return;
      const changed = change(source);
      if (changed === undefined) {
        unfound += 1;
        console.log(`not found  ${index + 1}. ${name}: the code it changes is not there once; update the mutation`);
        return;
      }
      writeFileSync(mutantSource, changed);
      const result = run();
      console.log(`${{ failed: "killed    ", passed: "SURVIVED  ", broken: "BROKEN    " }[result]} ${index + 1}. ${name}`);
      if (result === "passed") survivors.push(name);
      if (result === "broken") broken += 1;
    });
    console.log(survivors.length + unfound + broken === 0 ? "every mutant was killed" : `${survivors.length} survived, ${broken} broken, ${unfound} not found`);
    if (survivors.length + unfound + broken > 0) process.exitCode = 1;
  }
} finally {
  cleanup();
}
