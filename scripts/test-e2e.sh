#!/usr/bin/env bash
set -euo pipefail

if ! docker info >/dev/null 2>&1; then
  printf 'Docker daemon is not running. Start Docker and retry pnpm test:e2e.\n' >&2
  exit 1
fi

if [[ -n "${COMPOSE_PROJECT_NAME:-}" ]]; then
  compose_project=$COMPOSE_PROJECT_NAME
else
  checkout_path=$(pwd -P)
  checkout_slug=$(basename "$checkout_path" | tr '[:upper:]' '[:lower:]' | \
    sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//')
  checkout_slug=${checkout_slug:-checkout}
  checkout_hash=$(printf '%s' "$checkout_path" | git hash-object --stdin)
  compose_project="weldall-${checkout_slug:0:29}-${checkout_hash:0:12}-$$"
fi
artifact_dir="apps/e2e/test-results/$compose_project"
setup_artifact_dir="$artifact_dir/setup"
export E2E_ARTIFACTS_DIR="./$artifact_dir"
export E2E_SETUP_ARTIFACTS_DIR="./$setup_artifact_dir"
mkdir -p "$artifact_dir" "$setup_artifact_dir"
compose=(docker compose -f docker-compose.e2e.yml -p "$compose_project")
# The fresh-installation stack is a separate compose project with its own volumes,
# so the seeded database it would otherwise reuse can never leak into it.
setup_project="${compose_project}-setup"
setup_compose=(docker compose -f docker-compose.e2e-setup.yml -p "$setup_project")
log_file=$(mktemp "${TMPDIR:-/tmp}/weldall-e2e.XXXXXX")
chmod 0600 "$log_file"
cleanup() {
  "${setup_compose[@]}" down --volumes --remove-orphans || true
  "${compose[@]}" down --volumes --remove-orphans || true
  rm -f "$log_file"
  if [[ "${KEEP_E2E_ARTIFACTS:-0}" != "1" ]]; then
    rm -rf "$artifact_dir"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# Stage 1: build and start the application stack and block until every healthcheck
# reports ready. Compose expresses this as dependency conditions, so a service that
# never comes up fails here instead of leaving the test container waiting on it
# until the job times out.
set +e
"${compose[@]}" up --build --wait --wait-timeout 900 \
  postgres bootstrap caddy trust dev-idp expenses reports catcher weldall 2>&1 | tee "$log_file"
stack_status=${PIPESTATUS[0]}
set -e
if (( stack_status != 0 )); then
  printf 'E2E dependency stack never became healthy (compose up --wait exited %d).\n' \
    "$stack_status" >&2
  printf 'Container state at failure:\n' >&2
  "${compose[@]}" ps --all >&2 || true
  printf 'Seed/bootstrap logs are above; the readiness gate reports the URL under test.\n' >&2
  exit "$stack_status"
fi

# Stage 2: run the Playwright suite against the stack that just reported ready.
# --build matters here: the e2e image is not part of the stage 1 service list, so
# without it a cached image would run the previous checkout's test code.
set +e
"${compose[@]}" up --build --abort-on-container-exit --exit-code-from e2e e2e 2>&1 | tee -a "$log_file"
compose_status=${PIPESTATUS[0]}
set -e

# Stage 3: the same image against a database that is migrated but never seeded.
# Migrations leave the installation UNINITIALIZED, which is the first-run state
# apps/e2e/test/setup.spec.ts asserts; the seeded stack can never reach it.
set +e
"${setup_compose[@]}" up --build --wait --wait-timeout 900 \
  postgres bootstrap caddy trust weldall 2>&1 | tee -a "$log_file"
setup_stack_status=${PIPESTATUS[0]}
set -e
if (( setup_stack_status != 0 )); then
  printf 'Fresh-installation E2E stack never became healthy (compose up --wait exited %d).\n' \
    "$setup_stack_status" >&2
  printf 'Container state at failure:\n' >&2
  "${setup_compose[@]}" ps --all >&2 || true
  printf 'If the published host port is taken, set E2E_SETUP_HTTPS_PORT to a free one.\n' >&2
  exit "$setup_stack_status"
fi

set +e
"${setup_compose[@]}" up --build --abort-on-container-exit --exit-code-from e2e e2e 2>&1 | \
  tee -a "$log_file"
setup_compose_status=${PIPESTATUS[0]}
set -e

# Coverage gate: the suites are exactly the three seeded system scenarios plus the
# first-run installer scenario, and none may be skipped or lost. A run that is
# green only because assertions were narrowed away produces the same exit code, so
# the report shape is checked as well.
report_status=0
seeded_report="$artifact_dir/junit.xml"
setup_report="$setup_artifact_dir/junit.xml"
for report in "$seeded_report" "$setup_report"; do
  if [[ ! -f "$report" ]]; then
    printf 'E2E test report is missing: %s\n' "$report" >&2
    report_status=1
  fi
done
if (( report_status == 0 )); then
  seeded_cases=$(grep -c "<testcase" "$seeded_report" || true)
  setup_cases=$(grep -c "<testcase" "$setup_report" || true)
  skipped_cases=$(cat "$seeded_report" "$setup_report" | grep -c "<skipped" || true)
  failed_cases=$(cat "$seeded_report" "$setup_report" | grep -c "<failure\|<error" || true)
  if (( seeded_cases != 3 )); then
    printf 'The seeded E2E suite must stay at 3 scenarios: found %d in %s.\n' \
      "$seeded_cases" "$seeded_report" >&2
    report_status=1
  fi
  if (( seeded_cases + setup_cases != 4 )); then
    printf 'E2E coverage changed: expected 4 test cases across both stacks, found %d.\n' \
      "$((seeded_cases + setup_cases))" >&2
    report_status=1
  fi
  if (( skipped_cases != 0 )); then
    printf 'E2E coverage changed: %d skipped test case(s) are not allowed.\n' \
      "$skipped_cases" >&2
    report_status=1
  fi
  if (( failed_cases != 0 )); then
    printf 'E2E report contains %d failure or error element(s).\n' "$failed_cases" >&2
    report_status=1
  fi
fi
if (( compose_status != 0 )); then
  exit "$compose_status"
fi
if (( setup_compose_status != 0 )); then
  exit "$setup_compose_status"
fi
exit "$report_status"
