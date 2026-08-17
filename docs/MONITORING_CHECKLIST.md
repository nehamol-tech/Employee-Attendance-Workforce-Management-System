# Monitoring Checklist — Aadrik Employee Tracker

## Application Logs

- Backend logs to stdout/stderr only (no file-based logging in the app itself) — in production (`NODE_ENV=production`), request logs use Apache "combined" format (IP, timestamp, method, path, status, size, referrer, user-agent) via `morgan`; 5xx errors are additionally logged with the full stack via `console.error` in `errorHandler.js`.
- [ ] Pipe stdout/stderr to whatever your host provides (Docker logging driver, systemd journal, PM2 logs, or your PaaS's built-in log stream) — nothing in the app writes logs to disk itself, so without this, logs are lost on restart.
- [ ] Set an alert on 5xx rate — every 500 response is `console.error`-logged with a full stack trace, so this is the highest-signal error indicator already available for free.
- [ ] Set an alert on repeated 429 (rate-limit) responses from `/api/auth/login` — a burst of these indicates an active brute-force attempt, even though the app is defending against it.
- [ ] Set an alert on repeated 423 (account locked) responses — same signal, different endpoint behavior.

## Database Health

- [ ] Monitor MongoDB Atlas's built-in metrics (or your self-hosted equivalent): connection count, query latency, disk usage, replica set health.
- [ ] Watch disk/storage usage growth specifically for the `locationpings` collection — it receives a write roughly every 10 minutes per on-shift employee and has no automatic pruning/TTL in the current schema, so it grows unbounded over time. Plan a retention/archival policy before this becomes a real storage cost, since removing old pings isn't something the app does on its own.
- [ ] Watch the `attendance` and `fuelentries` collections' growth rate as the employee count grows — both are written once (attendance) or a few times a month (fuel) per employee, so growth should be predictable; a sudden spike is worth investigating.
- [ ] Confirm Atlas alerting (or equivalent) is configured for connection pool exhaustion and replica set failover events, not just disk space.

## Storage Usage (Uploaded Photos)

- [ ] Monitor disk usage on `backend/src/uploads/` specifically — every punch-in, punch-out, and fuel entry can upload 1-2 photos (selfie, odometer, bill), each up to 6MB (the app's own multer limit). This is the fastest-growing storage consumer in the system and has no automatic cleanup.
- [ ] Set a disk-usage alert well before the volume fills — a full disk will start silently failing photo uploads (multer/fs errors), and punch-in/out *require* a selfie, so a full disk effectively blocks employees from clocking in at all.
- [ ] If/when migrated to object storage, this concern moves to bucket-level storage metrics and cost monitoring instead.

## API Health

- [ ] Uptime check on `GET /` (public, no auth required, returns a static JSON welcome message) — the cheapest possible liveness probe.
- [ ] Periodic authenticated check against a real endpoint (e.g., `GET /api/auth/me` with a long-lived monitoring account's token) to catch cases where the process is "up" but the database connection has dropped — the root health check alone won't catch that, since it doesn't touch the database.
- [ ] Track response time percentiles (p50/p95/p99) on the busiest endpoints — `/api/location/live` and `/api/location/update` (polled every ~20s by the admin dashboard and every ~10min per on-shift employee respectively) and the report endpoints (`generateFleetMonthlyReport` runs one full monthly computation per employee sequentially — this is the one endpoint most likely to show latency growth as headcount increases).
- [ ] Track the rate-limiter's rejection rate on `/api/auth/login` as a general abuse/traffic signal, separate from the security-focused alert above.

## What's Already Covered by the App Itself (no extra monitoring needed)

- Input validation errors return clean 400s, not 500s — these don't need alerting, they're expected client-side mistakes.
- Duplicate-key conflicts (vehicle numbers, holiday dates, attendance races) are caught and returned as friendly 409/400 messages, not raw errors — also not alert-worthy on their own.
- Token/session issues (expired, revoked, device mismatch) return clean 401s that the mobile app and admin dashboard already handle by redirecting to login — not indicative of a system problem unless the *rate* spikes unexpectedly.
