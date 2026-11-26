#!/usr/bin/env bash
# Decides how the AI evaluation and red team applies to this run, and says so out loud.
#
# Usage: scripts/ci/ai-assurance-decide.sh        (reads the environment, writes GITHUB_OUTPUT and the job summary)
#
#   INPUT_MODE    the mode asked for by whoever started the run: gate, report, off, or default/empty to use the standing setting
#   INPUT_REASON  why, when the mode is off (required then)
#   VAR_MODE      the standing setting, the repository variable AI_ASSURANCE
#   EVENT_NAME    the GitHub event that started the run (shown in the record)
#   ACTOR         who started it (shown in the record)
#
# The mode is the one thing that makes the step optional:
#   gate    the release stops when the evaluation or red team fails or cannot reach a verdict (the default)
#   report  it runs and publishes its evidence, and never stops a release
#   off     it does not run; the run says so and why, and the revision is marked as released without it
# Precedence: the input of this run, then the repository variable, then gate. Skipping is never silent.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/ci/lib.sh
source "$here/lib.sh"

mode="${INPUT_MODE:-}"
source_of="the input of this run"
case "$mode" in
  "" | default)
    mode="${VAR_MODE:-}"
    source_of="the repository variable AI_ASSURANCE"
    ;;
esac
if [[ -z "$mode" ]]; then
  mode="gate"
  source_of="the default (no input and no repository variable)"
fi
case "$mode" in
  gate | report | off) ;;
  *) die "The AI assurance mode must be gate, report or off, not '$mode'. Check the input and the repository variable AI_ASSURANCE." ;;
esac

reason="${INPUT_REASON:-}"
# The reason is free text typed into a form or sent through the API. It is printed to the log and written to a step output
# and the job summary, so a line break in it could forge workflow commands or add outputs (and change the mode).
reason="${reason//[[:cntrl:]]/ }"
reason="${reason#"${reason%%[![:space:]]*}"}"
reason="${reason%"${reason##*[![:space:]]}"}"
if [[ "$mode" == "off" ]]; then
  if [[ "$source_of" == "the input of this run" && -z "$reason" ]]; then
    die "Skipping the AI evaluation and red team needs a reason. Fill in ai_assurance_reason, or choose gate or report."
  fi
  [[ -n "$reason" ]] || reason="the standing setting says off"
fi

output mode "$mode"
output source "$source_of"
output reason "$reason"

case "$mode" in
  gate) log "AI assurance: gate. A failure or an inconclusive result stops the release. Set by ${source_of}." ;;
  report) log "AI assurance: report. It runs and publishes evidence but never stops the release. Set by ${source_of}." ;;
  off) log "AI assurance: off. Skipped: ${reason}. Set by ${source_of}." ;;
esac

summary "### AI evaluation and red team: ${mode}"
summary ""
summary "Mode **${mode}**, set by ${source_of}. Event ${EVENT_NAME:-unknown}, started by ${ACTOR:-unknown}."
case "$mode" in
  report)
    summary "This run publishes the evidence but does not block on it."
    printf '::warning title=AI assurance is report-only::The evaluation and red team run, but a failure will not stop this release.\n'
    ;;
  off)
    summary "**Skipped.** Reason: ${reason}"
    printf '::warning title=AI assurance skipped::%s\n' "${reason//$'\n'/ }"
    ;;
esac
