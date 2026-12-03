#!/usr/bin/env bash
# CI only (.github/workflows/checks.yml): start the local Supabase stack, serve the
# Edge Functions with email going to the stack's Mailpit, and write .env.local for
# Vite. The same steps a developer does by hand (docs/testing.md).
set -euo pipefail

supabase start -x studio,imgproxy,logflare,vector,supavisor

# The edge runtime can't resolve container names, so Mailpit is reached by IP.
mailpit_ip="$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' supabase_inbucket_kayelens-workforce)"
printf 'SMTP_HOST=%s\nSMTP_PORT=1025\nAPP_URL=http://localhost:5173\n' "$mailpit_ip" > supabase/functions/.env

nohup supabase functions serve --env-file supabase/functions/.env > functions.log 2>&1 &

eval "$(supabase status -o env)"
printf 'VITE_SUPABASE_URL=%s\nVITE_SUPABASE_PUBLISHABLE_KEY=%s\n' "$API_URL" "${PUBLISHABLE_KEY:-$ANON_KEY}" > .env.local

# Wait until the functions answer (any status but a gateway error).
for _ in $(seq 1 60); do
  code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API_URL/functions/v1/join" -H 'content-type: application/json' -d '{}' || true)"
  case "$code" in 000|502|503|504) sleep 2 ;; *) echo "Edge Functions are up (join answered $code)."; exit 0 ;; esac
done
echo "Edge Functions didn't start:" >&2
cat functions.log >&2
exit 1
