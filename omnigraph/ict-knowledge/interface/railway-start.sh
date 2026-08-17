#!/bin/sh
set -eu

require_env() {
  name="$1"
  value="$(printenv "$name" 2>/dev/null || true)"
  if [ -z "$value" ]; then
    echo "required interface variable is missing: $name" >&2
    exit 1
  fi
}

require_env PORT
require_env OMNIGRAPH_BASE_URL
require_env OMNIGRAPH_READER_TOKEN
require_env EDGE_SHARED_SECRET

if [ "${RAILWAY_ENVIRONMENT_NAME:-}" = "production" ]; then
  case "$OMNIGRAPH_BASE_URL" in
    http://*.railway.internal:*) ;;
    *)
      echo "production interface must use the Railway private origin URL" >&2
      exit 1
      ;;
  esac
fi

export INTERFACE_PORT="$PORT"
export OMNIGRAPH_TOKEN="$OMNIGRAPH_READER_TOKEN"

# A compromised BFF must not inherit storage- or management-plane authority.
unset OMNIGRAPH_CLUSTER_URI
unset OMNIGRAPH_ADMIN_TOKEN
unset AWS_ACCESS_KEY_ID
unset AWS_SECRET_ACCESS_KEY
unset AWS_ENDPOINT_URL
unset AWS_ENDPOINT_URL_S3
unset AWS_REGION
unset AWS_ALLOW_HTTP
unset AWS_S3_FORCE_PATH_STYLE

exec node /opt/ict-knowledge/interface/dist/server.js

