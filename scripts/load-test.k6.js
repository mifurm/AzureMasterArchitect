// Throughput/latency load test for the Northstar 112 POC API, intended to
// validate SEC-009/SEC-010-style resilience evidence (docs/regulatory-requirements.md)
// and the "high-scale" claims in docs/resilience-scale-roadmap.md before any
// of those claims are made operationally. This script is NOT executed by
// this repository's automated test suite or CI; it requires a separately
// installed k6 binary (https://k6.io) and a running instance of the
// application pointed at by BASE_URL.
//
// Usage:
//   k6 run --vus 20 --duration 2m scripts/load-test.k6.js
//   BASE_URL=https://your-test-instance scripts/load-test.k6.js
//
// This exercises only synthetic, already-public scenario IDs; it creates
// real sessions against whatever store the target instance is configured
// with. Do not point this at a shared or production-labelled environment.
import http from "k6/http";
import { check, sleep } from "k6";
import { Trend } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3001";
const sessionCreateDuration = new Trend("session_create_duration_ms", true);
const liveTurnDuration = new Trend("live_turn_duration_ms", true);

export const options = {
  scenarios: {
    steady_state: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: Number(__ENV.TARGET_VUS || 20) },
        { duration: "90s", target: Number(__ENV.TARGET_VUS || 20) },
        { duration: "30s", target: 0 }
      ]
    }
  },
  thresholds: {
    // Tune these against an approved latency budget before treating them as
    // a pass/fail SLA; these are placeholder starting points, not an
    // approved operational target.
    http_req_failed: ["rate<0.01"],
    session_create_duration_ms: ["p(95)<1000"],
    live_turn_duration_ms: ["p(95)<800"]
  }
};

export default function run() {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, { "health is 200": (response) => response.status === 200 });

  const createStart = Date.now();
  const created = http.post(
    `${BASE_URL}/api/sessions`,
    JSON.stringify({ scenarioId: "fi-chest-pain", mode: "live", syntheticOnly: true }),
    { headers: { "Content-Type": "application/json" } }
  );
  sessionCreateDuration.add(Date.now() - createStart);
  const ok = check(created, { "session created": (response) => response.status === 201 });
  if (!ok) return;
  const sessionId = created.json("id");

  for (let turn = 0; turn < 3; turn += 1) {
    const turnStart = Date.now();
    const response = http.post(
      `${BASE_URL}/api/sessions/${sessionId}/transcript/live`,
      JSON.stringify({
        id: `${sessionId}-${turn}-${Date.now()}`,
        original: "Load test synthetic transcript turn.",
        speaker: "Caller",
        language: "English",
        confidence: 0.9,
        atSeconds: turn,
        translationStatus: "not-required"
      }),
      { headers: { "Content-Type": "application/json" } }
    );
    liveTurnDuration.add(Date.now() - turnStart);
    check(response, { "live turn accepted or backpressured": (r) => r.status === 200 || r.status === 503 });
    sleep(0.2);
  }

  http.del(`${BASE_URL}/api/sessions/${sessionId}`);
}
