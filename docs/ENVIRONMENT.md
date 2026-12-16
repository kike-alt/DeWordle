# Environment Variables Reference

This document is auto-generated from the central environment definitions. To update any environment variable, edit `scripts/env-definitions.js` and run:
```bash
node scripts/sync-env-docs.js --generate-reference
```

## Backend

| Variable | Example Value | Description |
|----------|---------------|-------------|
| `NODE_ENV` | `development` | Application environment (development/production/test) |
| `PORT` | `3000` | Port the backend server will listen on |
| `DB_HOST` | `localhost` | PostgreSQL database host |
| `DB_PORT` | `5432` | PostgreSQL database port |
| `DB_USERNAME` | `dewordledb_owner` | PostgreSQL database username |
| `DB_PASSWORD` | `password` | PostgreSQL database password |
| `DB_NAME` | `dewordledb` | PostgreSQL database name |
| `DB_SSL` | `false` | Enable SSL for database connections (use true in production) |
| `JWT_SECRET` | `replace-with-strong-secret` | Secret key for JWT token signing |
| `FRONTEND_URL` | `http://localhost:3000` | URL of the frontend application for CORS |
| `SMTP_HOST` | `smtp.ethereal.email` | SMTP server host for sending emails |
| `SMTP_PORT` | `587` | SMTP server port |
| `SMTP_USER` | - | SMTP authentication username |
| `SMTP_PASS` | - | SMTP authentication password |
| `SMTP_FROM` | `no-reply@dewordle.com` | From address for outgoing emails |
| `DAILY_WORD_TIMEZONE` | `UTC` | Timezone for the daily word schedule |
| `DAILY_WORD_SCHEDULE` | `0 0 * * *` | Cron schedule for rotating the daily word |
| `MW_API_KEY` | - | Merriam-Webster dictionary API key |
| `OXFORD_APP_ID` | - | Oxford Dictionary application ID |
| `OXFORD_APP_KEY` | - | Oxford Dictionary application key |
| `SOROBAN_RPC_URL` | `https://soroban-testnet.stellar.org` | Soroban RPC endpoint URL |
| `SOROBAN_NETWORK` | `testnet` | Stellar network to use (testnet/mainnet) |
| `SOROBAN_CORE_GAME_CONTRACT_ID` | - | Deployed core game contract ID on Soroban |
| `INDEXER_MAX_PAYLOAD_BYTES` | `8192` | Maximum payload size for indexer events |

## Frontend

| Variable | Example Value | Description |
|----------|---------------|-------------|
| `NEXT_PUBLIC_API_URL` | `https://dewordle.onrender.com/api/v1` | Backend API URL for frontend to connect to |
| `NEXT_PUBLIC_FEATURE_REWARDS` | `false` | Enable the rewards feature (set to 'true' to enable) |
| `NEXT_PUBLIC_FEATURE_ACHIEVEMENTS` | `false` | Enable the achievements feature (set to 'true' to enable) |

## Local Development Profiles

You can bootstrap your development environment with different profiles depending on what you're working on. Run the bootstrap script with one of the following profiles:

| Profile | Command | What it includes | Required Environment Variables |
|---------|---------|------------------|--------------------------------|
| frontend-only | `npm run bootstrap:frontend` | Only the frontend application | `NEXT_PUBLIC_API_URL` |
| indexer-only | `npm run bootstrap:indexer` | Backend and indexer services | `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`, `SOROBAN_RPC_URL` |
| soroban-only | `npm run bootstrap:soroban` | Soroban smart contracts | `SOROBAN_RPC_URL`, `SOROBAN_NETWORK`, `SOROBAN_CORE_GAME_CONTRACT_ID` |
| full-stack | `npm run bootstrap:fullstack` | Everything (frontend, backend, Soroban) | All environment variables |

### Profile Usage

1. **frontend-only**: Good for working on UI features without needing to run a full backend. Only requires Node.js and npm.
2. **indexer-only**: For backend and indexer development, requires PostgreSQL.
3. **soroban-only**: For smart contract development, requires Rust and Cargo.
4. **full-stack**: Complete development environment with all services running.

The bootstrap script will automatically copy the appropriate `.env.example` file to your local environment file if it doesn't exist, and guide you through the next steps to get started.

## Updating Environment Variables

When adding new environment variables to the project:
1. Add them to the appropriate service array in `scripts/env-definitions.js`
2. Update any validation logic (e.g., backend's `src/config/env.validation.ts`)
3. Regenerate example files: `node scripts/generate-env-examples.js --fix`
4. If the new variable is required for any development profile, update `scripts/contributor-bootstrap.js` and this documentation
5. Refresh this reference doc: `node scripts/sync-env-docs.js --generate-reference`

## Full Reference by Area

Written by hand from the code and `.env.docker.example`; `--generate-reference` does not produce it, so keep it when regenerating. Defaults are the code fallbacks. "Required" means a real deployment must set it.

### Frontend

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Optional | http://localhost:3001 | Backend origin |
| `NEXT_PUBLIC_STELLAR_NETWORK` | Optional | see network selection code | Expected wallet network |
| `NEXT_PUBLIC_FEATURE_REWARDS` | Optional | false | Enable rewards |
| `NEXT_PUBLIC_FEATURE_ACHIEVEMENTS` | Optional | false | Enable achievements |
| `NEXT_PUBLIC_RUM_ENDPOINT` | Optional | /api/rum | Real-user metrics endpoint |
| `CSP_REPORT_FORWARD_URL` | Optional | unset | Where CSP reports are forwarded |
| `ANALYZE` | Optional | unset | Bundle analyzer |

### Backend and database

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | Optional | development | Runtime environment |
| `PORT` | Optional | 3000 | Listen port |
| `ENV_FILE_PATH` | Optional | unset | Alternate env file |
| `DATABASE_URL` | Optional | unset | Connection string used by the data source |
| `DB_HOST` | Required | localhost | Postgres host |
| `DB_PORT` | Required | 5432 | Postgres port |
| `DB_USERNAME` | Required | postgres | Postgres user |
| `DB_PASSWORD` | Required | postgres | Postgres password |
| `DB_NAME` | Required | dewordle | Postgres database |
| `DB_SSL` | Optional | false | TLS to Postgres |
| `DB_POOL_MIN` | Optional | 2 | Pool minimum |
| `DB_POOL_MAX` | Optional | 20 | Pool maximum |
| `DB_POOL_MAX_USES` | Optional | 7500 | Uses before a connection is recycled |
| `DB_POOL_IDLE_TIMEOUT_MS` | Optional | 30000 | Idle timeout |
| `DB_POOL_CONNECTION_TIMEOUT_MS` | Optional | 10000 | Connect timeout |
| `DB_POOL_QUERY_TIMEOUT_MS` | Optional | 10000 | Query timeout |
| `DB_POOL_STATEMENT_TIMEOUT_MS` | Optional | 10000 | Statement timeout |
| `DB_RETRY_ATTEMPTS` | Optional | 10 | Startup connection retries |
| `DB_RETRY_DELAY_MS` | Optional | 2000 | Delay between retries |
| `JWT_SECRET` | Required | unset | Token signing secret |
| `JWT_PUBLIC_KEY` | Optional | empty | Public key for token verification |
| `JWT_EXPIRES_IN` | Optional | 3600 | Compose template token lifetime |
| `FRONTEND_URL` | Optional | http://localhost:3000 | Frontend origin |
| `CORS_ALLOWED_ORIGINS` | Optional | empty | Extra allowed origins |
| `HTTP_TIMEOUT_MS` | Optional | see code | HTTP timeout |
| `RATE_LIMIT_TTL` | Optional | 60 | Rate limit window, seconds |
| `RATE_LIMIT_AUTH` | Optional | 5 | Auth requests per window |
| `RATE_LIMIT_GAME_SESSIONS` | Optional | 30 | Session requests per window |
| `RATE_LIMIT_READ_API` | Optional | 100 | Read requests per window |
| `SMTP_HOST` | Optional | smtp.ethereal.email | Mail host |
| `SMTP_PORT` | Optional | 587 | Mail port |
| `SMTP_USER` | Optional | empty | Mail user |
| `SMTP_PASS` | Optional | empty | Mail password |
| `SMTP_FROM` | Optional | no-reply@dewordle.com | Sender |
| `DAILY_WORD_TIMEZONE` | Optional | UTC | Daily word timezone |
| `DAILY_WORD_SCHEDULE` | Optional | see code | Daily word cron |
| `DAILY_WORD_ROTATION_TIME` | Optional | unset | Daily rotation time |
| `DAILY_WORD_ROTATION_MAX_ATTEMPTS` | Optional | see code | Rotation retries |
| `MW_API_KEY` | Optional | unset | Merriam-Webster key |
| `OXFORD_APP_ID` | Optional | unset | Oxford app id |
| `OXFORD_APP_KEY` | Optional | unset | Oxford app key |
| `DICTIONARY_REDIS_DISABLED` | Optional | false | Skip Redis for dictionary cache |
| `REDIS_URL` | Optional | redis://localhost:6379 | Redis connection string |
| `REDIS_HOST` | Optional | localhost | Redis host |
| `REDIS_PORT` | Optional | 6379 | Redis port |
| `REDIS_PASSWORD` | Optional | empty | Compose template Redis password |

### Indexer and RPC

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `SOROBAN_RPC_URL` | Required for indexing | unset | Soroban RPC endpoint |
| `SOROBAN_NETWORK` | Optional | see code | Network name |
| `SOROBAN_CORE_GAME_CONTRACT_ID` | Required for indexing | unset | Core game contract |
| `SOROBAN_CONTRACT_ADMIN_REGISTRY` | Required by SDK env loader | unset | Admin registry contract |
| `SOROBAN_CONTRACT_CORE_GAME` | Required by SDK env loader | unset | Core game contract |
| `SOROBAN_CONTRACT_REWARDS` | Required by SDK env loader | unset | Rewards contract |
| `SOROBAN_CONTRACT_ACHIEVEMENTS` | Required by SDK env loader | unset | Achievements contract |
| `STELLAR_NETWORK` | Optional | local | Compose template network |
| `INDEXER_MAX_PAYLOAD_BYTES` | Optional | 8192 | Event payload limit |
| `PROJECTION_SLOW_QUERY_MS` | Optional | see code | Slow projection threshold |
| `VERIFY_SAMPLE_PERCENT` | Optional | 5 | Share of events verified |
| `DAY_PUBLISHED_WEBHOOK_URLS` | Optional | empty | Comma-separated HTTPS endpoints |
| `DAY_PUBLISHED_WEBHOOK_SECRET` | Optional | empty | Webhook signing secret |

### Telemetry

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `OTEL_ENABLED` | Optional | on in production | Enable tracing |
| `OTEL_SERVICE_NAME` | Optional | dewordle-backend | Service name |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Optional | http://localhost:4318/v1/traces | Trace collector |
| `OTEL_EXPORTER_HEADERS` | Optional | unset | JSON headers for the exporter |
| `SENTRY_DSN` | Optional | unset | Error reporting |
