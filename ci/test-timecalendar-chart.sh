#!/usr/bin/env bash

set -euo pipefail

readonly CHART_DIR="${1:-k8s/timecalendar}"

assert_server_probe_paths() {
  local rendered
  rendered="$(helm template timecalendar "$CHART_DIR" --show-only templates/server-deployment.yaml)"

  local liveness_block
  liveness_block="$(awk '
    /^[[:space:]]*livenessProbe:/ { capture = 1; next }
    /^[[:space:]]*readinessProbe:/ { capture = 0 }
    capture
  ' <<<"$rendered")"

  local readiness_block
  readiness_block="$(awk '
    /^[[:space:]]*readinessProbe:/ { capture = 1; next }
    /^[[:space:]]*envFrom:/ { capture = 0 }
    capture
  ' <<<"$rendered")"

  assert_probe_path "livenessProbe" "/health/live" "$liveness_block"
  assert_probe_path "readinessProbe" "/health" "$readiness_block"
}

assert_probe_path() {
  local probe_name="$1"
  local expected_path="$2"
  local probe_block="$3"

  local path_count
  path_count="$(grep -c '^[[:space:]]*path:' <<<"$probe_block" || true)"
  if [[ "$path_count" -ne 1 ]]; then
    echo "Expected exactly one path in $probe_name, found $path_count" >&2
    return 1
  fi

  if ! grep -q "^[[:space:]]*path: ${expected_path}$" <<<"$probe_block"; then
    echo "Expected $probe_name path to render as $expected_path" >&2
    return 1
  fi
}

assert_queue_concurrency() {
  local expected="$1"
  shift

  local rendered
  rendered="$(helm template timecalendar "$CHART_DIR" "$@")"

  local key_count
  key_count="$(grep -c '^[[:space:]]*QUEUE_CONCURRENCY:' <<<"$rendered" || true)"
  if [[ "$key_count" -ne 1 ]]; then
    echo "Expected exactly one QUEUE_CONCURRENCY entry, found $key_count" >&2
    return 1
  fi

  if ! grep -q "^[[:space:]]*QUEUE_CONCURRENCY: \"${expected}\"$" <<<"$rendered"; then
    echo "Expected QUEUE_CONCURRENCY to render as \"${expected}\"" >&2
    return 1
  fi
}

# Feedback delivery reads COTTO_FEEDBACK_WEBHOOK_URL from timecalendar-env-secret,
# so neither the secret URL nor the retired Crisp / FEEDBACK_PROVIDER keys should
# render into the ConfigMap. Legacy Helm overrides that still pass
# timecalendar.feedback.provider must keep rendering cleanly.
assert_feedback_config() {
  local rendered
  rendered="$(helm template timecalendar "$CHART_DIR" --show-only templates/server-configmap.yaml "$@")"

  for forbidden in CRISP_IDENTIFIER CRISP_WEBSITE_ID FEEDBACK_PROVIDER COTTO_FEEDBACK_WEBHOOK_URL; do
    if grep -q "^[[:space:]]*${forbidden}:" <<<"$rendered"; then
      echo "Expected ${forbidden} to stay out of the ConfigMap" >&2
      return 1
    fi
  done
}

readonly STAMP='--set-string server.podAnnotations.tim337=stamp'
readonly -a CHECKSUM_ENABLED=(--set server.configMapChecksumEnabled=true)

render_deployment() {
  local template="$1"
  shift

  helm template timecalendar "$CHART_DIR" --show-only "templates/$template" "$@"
}

# The unset default must render nothing at all -- not `annotations: {}`. Only a
# byte-identical default render proves this chart change cannot move a pod.
assert_pod_annotations_default_inert() {
  local rendered
  rendered="$(render_deployment server-deployment.yaml)"

  if grep -q '^[[:space:]]*annotations:' <<<"$rendered"; then
    echo "Expected no annotations line in the default server render; \`with\` must treat an empty podAnnotations map as falsy" >&2
    return 1
  fi
}

# The block must land on spec.template.metadata (indent 6), not the Deployment's
# own metadata (indent 2). Wrong placement still passes a presence grep while
# never rolling a pod.
assert_pod_annotations_placement() {
  local render_diff
  # shellcheck disable=SC2086 # STAMP is deliberately word-split into flags
  render_diff="$(diff <(render_deployment server-deployment.yaml) \
                       <(render_deployment server-deployment.yaml $STAMP) \
                    || true)"

  if grep -q '^< ' <<<"$render_diff"; then
    echo "Expected the stamped server render to remove no lines:" >&2
    echo "$render_diff" >&2
    return 1
  fi

  local added
  added="$(grep '^> ' <<<"$render_diff" || true)"

  local expected
  expected='>       annotations:
>         tim337: stamp'

  if [[ "$added" != "$expected" ]]; then
    echo "Expected the stamped server render to add exactly the pod-template annotations block:" >&2
    echo "$expected" >&2
    echo "got:" >&2
    echo "$added" >&2
    return 1
  fi
}

# server.podAnnotations is nested under `server` so it cannot reach the web pods.
assert_web_deployment_unaffected() {
  # shellcheck disable=SC2086 # STAMP is deliberately word-split into flags
  if ! diff <(render_deployment web-deployment.yaml) \
            <(render_deployment web-deployment.yaml $STAMP) >/dev/null; then
    echo "Expected the web Deployment render to be unchanged by server.podAnnotations" >&2
    return 1
  fi
}

assert_configmap_checksum_absent() {
  local rendered
  rendered="$(render_deployment server-deployment.yaml "$@")"

  if grep -q 'checksum/config:' <<<"$rendered"; then
    echo "Expected the ConfigMap checksum annotation to be absent" >&2
    return 1
  fi

  if grep -q '^[[:space:]]*annotations:' <<<"$rendered"; then
    echo "Expected no empty annotations block when the checksum is disabled" >&2
    return 1
  fi
}

configmap_checksum() {
  local rendered
  rendered="$(render_deployment server-deployment.yaml "$@")"

  local checksum_lines
  checksum_lines="$(grep -c '^        checksum/config: [[:xdigit:]]\{64\}$' <<<"$rendered" || true)"
  if [[ "$checksum_lines" -ne 1 ]]; then
    echo "Expected exactly one ConfigMap checksum on the server pod template, found $checksum_lines" >&2
    return 1
  fi

  local checksum_occurrences
  checksum_occurrences="$(grep -c 'checksum/config:' <<<"$rendered" || true)"
  if [[ "$checksum_occurrences" -ne 1 ]]; then
    echo "Expected no ConfigMap checksum outside the server pod template, found $checksum_occurrences total entries" >&2
    return 1
  fi

  sed -n 's/^        checksum\/config: //p' <<<"$rendered"
}

assert_configmap_checksum_annotations_compose() {
  local computed_checksum
  computed_checksum="$(configmap_checksum "${CHECKSUM_ENABLED[@]}")"

  local custom_render
  custom_render="$(render_deployment server-deployment.yaml "${CHECKSUM_ENABLED[@]}" \
    --set-string server.podAnnotations.tim292=stamp)"
  if ! grep -q '^        tim292: stamp$' <<<"$custom_render"; then
    echo "Expected a custom server pod annotation to survive beside the computed checksum" >&2
    return 1
  fi

  local custom_checksum
  custom_checksum="$(configmap_checksum "${CHECKSUM_ENABLED[@]}" \
    --set-string server.podAnnotations.tim292=stamp)"
  if [[ "$custom_checksum" != "$computed_checksum" ]]; then
    echo "Expected the computed checksum to survive beside a custom server pod annotation" >&2
    return 1
  fi

  local collision_checksum
  collision_checksum="$(configmap_checksum "${CHECKSUM_ENABLED[@]}" \
    --set-string server.podAnnotations.checksum/config=caller-supplied)"
  if [[ "$collision_checksum" != "$computed_checksum" ]]; then
    echo "Expected the computed checksum to override a colliding custom annotation" >&2
    return 1
  fi
}

assert_configmap_checksum_dependencies() {
  local baseline_checksum config_checksum tag_checksum
  baseline_checksum="$(configmap_checksum "${CHECKSUM_ENABLED[@]}")"
  config_checksum="$(configmap_checksum "${CHECKSUM_ENABLED[@]}" \
    --set-string timecalendar.smtpFrom=changed-for-checksum-test)"
  tag_checksum="$(configmap_checksum "${CHECKSUM_ENABLED[@]}" --set-string server.tag=checksum-test-tag)"

  if [[ "$config_checksum" == "$baseline_checksum" ]]; then
    echo "Expected a rendered ConfigMap value change to change checksum/config" >&2
    return 1
  fi

  if [[ "$tag_checksum" != "$baseline_checksum" ]]; then
    echo "Expected a server image tag change not to change checksum/config" >&2
    return 1
  fi
}

assert_env_from_precedence() {
  local rendered
  rendered="$(render_deployment server-deployment.yaml)"

  local sources
  sources="$(awk '
    /^          envFrom:$/ { capture = 1; next }
    /^          volumeMounts:$/ { capture = 0 }
    capture && /^            - (configMapRef|secretRef):$/ {
      sub(/^            - /, "")
      sub(/:$/, "")
      print
    }
  ' <<<"$rendered")"

  if [[ "$sources" != $'configMapRef\nsecretRef' ]]; then
    echo "Expected configMapRef first and secretRef second in server envFrom, got:" >&2
    echo "$sources" >&2
    return 1
  fi

  if grep -q 'later sources win duplicate keys' <<<"$rendered"; then
    echo "Expected the envFrom precedence warning to remain a source-only Helm comment" >&2
    return 1
  fi
}

assert_checksum_web_deployment_unaffected() {
  if ! diff <(render_deployment web-deployment.yaml) \
            <(render_deployment web-deployment.yaml "${CHECKSUM_ENABLED[@]}") >/dev/null; then
    echo "Expected the web Deployment render to be unchanged by the server ConfigMap checksum gate" >&2
    return 1
  fi
}

assert_server_resources_default_and_override() {
  local default_render override_render
  default_render="$(render_deployment server-deployment.yaml)"

  for line in '            limits:' '              memory: 768Mi' '            requests:' '              cpu: 1000m' '              memory: 768Mi'; do
    if ! grep -qx "$line" <<<"$default_render"; then
      echo "Expected default server resources to contain: $line" >&2
      return 1
    fi
  done

  override_render="$(render_deployment server-deployment.yaml \
    --set server.resources.requests.cpu=400m \
    --set server.resources.requests.memory=512Mi)"

  for line in '            limits:' '              memory: 768Mi' '            requests:' '              cpu: 400m' '              memory: 512Mi'; do
    if ! grep -qx "$line" <<<"$override_render"; then
      echo "Expected overridden server resources to contain: $line" >&2
      return 1
    fi
  done

  if ! diff <(render_deployment web-deployment.yaml) \
            <(render_deployment web-deployment.yaml --set server.resources.requests.cpu=100m) >/dev/null; then
    echo "Expected web Deployment to be unaffected by server.resources overrides" >&2
    return 1
  fi
}

# The web pod's resources come from web.resources, with a CPU limit that leaves
# headroom for server-side rendering, and are overridable per environment.
assert_web_resources_default_and_override() {
  local default_render override_render
  default_render="$(render_deployment web-deployment.yaml)"

  for line in '            limits:' '              cpu: 500m' '              memory: 512Mi' '            requests:' '              cpu: 100m' '              memory: 256Mi'; do
    if ! grep -qx "$line" <<<"$default_render"; then
      echo "Expected default web resources to contain: $line" >&2
      return 1
    fi
  done

  override_render="$(render_deployment web-deployment.yaml \
    --set web.resources.limits.cpu=1000m \
    --set web.resources.requests.memory=384Mi)"

  for line in '              cpu: 1000m' '              memory: 384Mi'; do
    if ! grep -qx "$line" <<<"$override_render"; then
      echo "Expected overridden web resources to contain: $line" >&2
      return 1
    fi
  done

  if ! diff <(render_deployment server-deployment.yaml) \
            <(render_deployment server-deployment.yaml --set web.resources.requests.cpu=900m) >/dev/null; then
    echo "Expected the server Deployment to be unaffected by web.resources overrides" >&2
    return 1
  fi
}

# Both web probes hit `/` on the named port, and the pod drains before exit:
# a preStop sleep inside a configurable termination grace period.
assert_web_probes_and_graceful_shutdown() {
  local rendered
  rendered="$(render_deployment web-deployment.yaml)"

  local readiness_block liveness_block
  readiness_block="$(awk '
    /^[[:space:]]*readinessProbe:/ { capture = 1; next }
    /^[[:space:]]*livenessProbe:/ { capture = 0 }
    capture
  ' <<<"$rendered")"
  liveness_block="$(awk '
    /^[[:space:]]*livenessProbe:/ { capture = 1; next }
    /^[[:space:]]*lifecycle:/ { capture = 0 }
    capture
  ' <<<"$rendered")"

  assert_probe_path "web readinessProbe" "/" "$readiness_block"
  assert_probe_path "web livenessProbe" "/" "$liveness_block"

  local probe_name probe_block
  for probe_name in readiness liveness; do
    probe_block="${probe_name}_block"
    if ! grep -qx '              port: http' <<<"${!probe_block}"; then
      echo "Expected the web ${probe_name}Probe to target the named http port" >&2
      return 1
    fi
  done

  if ! grep -qx '      terminationGracePeriodSeconds: 30' <<<"$rendered"; then
    echo "Expected the web pod to render terminationGracePeriodSeconds: 30" >&2
    return 1
  fi

  if ! grep -qx '                command: \["sleep", "5"\]' <<<"$rendered"; then
    echo "Expected the web container to sleep 5 seconds in preStop" >&2
    return 1
  fi

  if ! render_deployment web-deployment.yaml --set web.terminationGracePeriodSeconds=60 \
      | grep -qx '      terminationGracePeriodSeconds: 60'; then
    echo "Expected web.terminationGracePeriodSeconds to be overridable" >&2
    return 1
  fi
}

# The web container receives the canonical VITE_* names, and no longer the
# NEXT_PUBLIC_* ones (the app still reads those only as a fallback).
assert_web_public_env() {
  local rendered
  rendered="$(render_deployment web-deployment.yaml \
    --set apiUrl=api.example.test --set webUrl=www.example.test)"

  local expected
  for expected in \
      'VITE_BACKEND_URL:https://api.example.test' \
      'VITE_FRONTEND_URL:https://www.example.test'; do
    local name="${expected%%:*}" value="${expected#*:}"
    if ! grep -A1 -x "            - name: ${name}" <<<"$rendered" \
        | grep -qx "              value: \"${value}\""; then
      echo "Expected the web container to receive ${name}=${value}" >&2
      return 1
    fi
  done

  if grep -q 'NEXT_PUBLIC_' <<<"$rendered"; then
    echo "Expected no NEXT_PUBLIC_* variable in the web Deployment" >&2
    return 1
  fi
}

render_configmap() {
  helm template timecalendar "$CHART_DIR" --show-only templates/server-configmap.yaml "$@"
}

# Disabled (the default), the ConfigMap carries no Flipt key at all, so the
# server falls back to its local flag source and enabling the chart change
# cannot roll a pod on its own.
assert_feature_flags_disabled() {
  local rendered
  rendered="$(render_configmap "$@")"

  if grep -q 'FLIPT_' <<<"$rendered"; then
    echo "Expected no FLIPT_ key in the server ConfigMap while featureFlags is disabled" >&2
    return 1
  fi
}

assert_configmap_line() {
  local expected="$1"
  shift

  local rendered
  rendered="$(render_configmap "$@")"

  if ! grep -qx "  ${expected}" <<<"$rendered"; then
    echo "Expected the server ConfigMap to contain: ${expected}" >&2
    echo "for: $*" >&2
    return 1
  fi
}

# Same contract as the company app-chart: FLIPT_URL defaults to the in-cluster
# company Flipt and FLIPT_ENVIRONMENT to <fullname>-<environment>, both
# overridable. The token is never a value.
assert_feature_flags_enabled() {
  local default_url='FLIPT_URL: "http://flipt.lyrolab-flipt.svc.cluster.local:8080"'

  assert_configmap_line "$default_url" --set featureFlags.enabled=true --set environment=production
  assert_configmap_line 'FLIPT_ENVIRONMENT: "timecalendar-production"' \
    --set featureFlags.enabled=true --set environment=production
  assert_configmap_line 'FLIPT_ENVIRONMENT: "timecalendar-preprod"' \
    --set featureFlags.enabled=true --set environment=preprod
  assert_configmap_line 'FLIPT_URL: "http://flipt.example.svc:8080"' \
    --set featureFlags.enabled=true --set environment=production \
    --set featureFlags.url=http://flipt.example.svc:8080
  assert_configmap_line 'FLIPT_ENVIRONMENT: "timecalendar-staging"' \
    --set featureFlags.enabled=true --set environment=production \
    --set featureFlags.environment=timecalendar-staging

  if render_configmap --set featureFlags.enabled=true --set environment=production \
      | grep -q '^[[:space:]]*FLIPT_TOKEN:'; then
    echo "Expected FLIPT_TOKEN to stay out of the ConfigMap (it belongs in timecalendar-env-secret)" >&2
    return 1
  fi
}

# Enabled without any environment name, the chart must refuse to render rather
# than point the server at a Flipt environment called "timecalendar-".
assert_feature_flags_need_environment() {
  if render_configmap --set featureFlags.enabled=true >/dev/null 2>&1; then
    echo "Expected featureFlags.enabled without environment to fail rendering" >&2
    return 1
  fi

  if render_configmap --set featureFlags.enabled=true --set-string 'environment= ' \
      --set-string 'featureFlags.environment= ' >/dev/null 2>&1; then
    echo "Expected blank environment values to fail rendering like empty ones" >&2
    return 1
  fi

  assert_configmap_line 'FLIPT_ENVIRONMENT: "timecalendar-staging"' \
    --set featureFlags.enabled=true --set featureFlags.environment=timecalendar-staging

  # --set types a bare number; it must still render as a name.
  assert_configmap_line 'FLIPT_ENVIRONMENT: "123"' \
    --set featureFlags.enabled=true --set featureFlags.environment=123
}

# Enabling flags must change the ConfigMap checksum, so ArgoCD rolls the server
# pods onto the new environment variables.
assert_feature_flags_roll_server() {
  local baseline enabled
  baseline="$(configmap_checksum "${CHECKSUM_ENABLED[@]}")"
  enabled="$(configmap_checksum "${CHECKSUM_ENABLED[@]}" --set featureFlags.enabled=true \
    --set environment=production)"

  if [[ "$baseline" == "$enabled" ]]; then
    echo "Expected enabling featureFlags to change checksum/config" >&2
    return 1
  fi
}

# By default no account setting is rendered, so the server accepts nobody. Each
# setting is passed only when it has a value.
assert_account_settings_absent() {
  local rendered
  rendered="$(render_configmap "$@")"

  if grep -qE '^[[:space:]]*(OIDC_|ACCOUNT_)' <<<"$rendered"; then
    echo "Expected no account setting in the server ConfigMap without a value" >&2
    return 1
  fi
}

assert_login_server_settings() {
  local -a all=(
    --set-string account.oidc.issuer=https://login.example.test/realms/students
    --set-string account.oidc.audience=app
    --set-string 'account.oidc.clients=app\,phone'
  )
  assert_configmap_line 'OIDC_ISSUER: "https://login.example.test/realms/students"' "${all[@]}"
  assert_configmap_line 'OIDC_AUDIENCE: "app"' "${all[@]}"
  assert_configmap_line 'OIDC_CLIENTS: "app,phone"' "${all[@]}"

  local rendered
  rendered="$(render_configmap --set-string account.oidc.audience=app)"
  if [[ "$(grep -c '^[[:space:]]*OIDC_' <<<"$rendered")" -ne 1 ]]; then
    echo "Expected only the login server setting that has a value" >&2
    return 1
  fi

  # The switches of accounts are flags. Their default must stay a local setting.
  if render_configmap "${all[@]}" | grep -q 'ACCOUNT_SWITCHES_DEFAULT'; then
    echo "Expected ACCOUNT_SWITCHES_DEFAULT to stay out of the ConfigMap" >&2
    return 1
  fi
}

assert_queue_concurrency 10 --set timecalendar.queueConcurrency=10
assert_queue_concurrency 100
assert_queue_concurrency 100 --set-string timecalendar.queueConcurrency=
assert_server_probe_paths

echo "TimeCalendar chart queue-concurrency and server probe renders passed"

assert_feedback_config
assert_feedback_config --set-string timecalendar.feedback.provider=
assert_feedback_config --set timecalendar.feedback.provider=legacy --set timecalendar.crisp.websiteId=legacy

echo "TimeCalendar chart feedback config renders passed"

assert_pod_annotations_default_inert
assert_pod_annotations_placement
assert_web_deployment_unaffected

echo "TimeCalendar chart server podAnnotations renders passed"

assert_configmap_checksum_absent
assert_configmap_checksum_absent --set server.configMapChecksumEnabled=false
assert_configmap_checksum_annotations_compose
assert_configmap_checksum_dependencies
assert_env_from_precedence
assert_checksum_web_deployment_unaffected

echo "TimeCalendar chart server ConfigMap checksum renders passed"

assert_server_resources_default_and_override

echo "TimeCalendar chart server resources renders passed"

assert_feature_flags_disabled
assert_feature_flags_disabled --set featureFlags.enabled=false --set environment=production
assert_feature_flags_enabled
assert_feature_flags_need_environment
assert_feature_flags_roll_server

echo "TimeCalendar chart feature flag renders passed"

assert_web_resources_default_and_override
assert_web_probes_and_graceful_shutdown
assert_web_public_env

echo "TimeCalendar chart web resources, probes, shutdown and env renders passed"

assert_account_settings_absent
assert_account_settings_absent --set-string account.oidc.issuer= --set-string account.oidc.clients=
assert_login_server_settings

echo "TimeCalendar chart account settings renders passed"

assert_configmap_line 'BACKGROUND_REFRESH_ENABLED: "false"'
assert_configmap_line 'BACKGROUND_REFRESH_ENABLED: "true"' --set timecalendar.backgroundRefreshEnabled=true

echo "TimeCalendar chart background refresh renders passed"
