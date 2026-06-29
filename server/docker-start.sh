#!/bin/sh
set -e

# Bridge Docker secrets to env vars if the secret files exist (Docker Compose
# `secrets:` bind-mounts them into /run/secrets/). Falls back to any value
# already set via env_file so the existing server/secrets.env approach still works.
[ -f /run/secrets/jwt_secret ] && export JWT_SECRET="$(cat /run/secrets/jwt_secret)"
[ -f /run/secrets/apikey_pepper ] && export APIKEY_PEPPER="$(cat /run/secrets/apikey_pepper)"
[ -f /run/secrets/stripe_secret_key ] && export STRIPE_SECRET_KEY="$(cat /run/secrets/stripe_secret_key)"
[ -f /run/secrets/stripe_webhook_secret ] && export STRIPE_WEBHOOK_SECRET="$(cat /run/secrets/stripe_webhook_secret)"
[ -f /run/secrets/caddy_tls_check_secret ] && export CADDY_TLS_CHECK_SECRET="$(cat /run/secrets/caddy_tls_check_secret)"

# Make sure database is up to date (global prisma CLI; pnpm is not in the
# runtime image)
echo "Updating database..."
prisma migrate deploy

# Start the server
echo "Starting server..."
exec su-exec node node dist/index.js
