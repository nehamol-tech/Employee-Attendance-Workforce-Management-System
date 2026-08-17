# Production Deployment Guide — Aadrik Employee Tracker

## Architecture

- **Backend**: Node/Express API + MongoDB (Atlas or self-hosted), stateless except for locally-stored uploaded photos (`backend/src/uploads/`)
- **Admin Dashboard**: React/Vite static SPA, calls the backend over HTTPS
- **Mobile App**: Flutter (Android/iOS), calls the backend over HTTPS, points at a build-time-configured API URL

## Required Environment Variables

### Backend (`backend/.env` — copy from `backend/.env.example`)

| Variable | Required | Notes |
|---|---|---|
| `PORT` | Yes | Port the API listens on |
| `NODE_ENV` | Yes | Must be `production` — controls log format |
| `CORS_ALLOWED_ORIGINS` | Yes | Comma-separated admin dashboard origin(s), e.g. `https://admin.example.com` |
| `MONGODB_URI` | Yes | Real cluster connection string, real credentials |
| `JWT_SECRET` | Yes | Long random value (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`). Never reuse the dev value. |
| `JWT_EXPIRES_IN` | Yes | Access token lifetime, e.g. `7d` |
| `ADMIN_SETUP_CODE` | Yes | Long random value, used once to create the first real admin, then rotate/remove |
| `SHIFT_START` / `SHIFT_END` / `LATE_GRACE_MINUTES` | Yes | Business config — company shift window |
| `UNPAID_BREAK_MINUTES` | Yes | Business config — unpaid lunch deduction |
| `PERMISSION_MONTHLY_CAP_MINUTES` | Yes | Business config — monthly permission cap |

### Admin Dashboard (`admin-dashboard/.env` — copy from `admin-dashboard/.env.example`)

| Variable | Required | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | Yes | Deployed backend URL including `/api`, e.g. `https://api.example.com/api` |

### Mobile App (no `.env` mechanism — see `mobile-app/.env.example` for reference)

| Value | Required | How it's set |
|---|---|---|
| `API_BASE_URL` | Yes for release builds | Passed via `--dart-define` at build time (Flutter has no dotenv wired in); omit for local dev to keep the emulator-friendly defaults |

## Deployment Order

1. **Database** — provision/confirm the MongoDB cluster is reachable from the backend's deployment environment (IP allowlist or VPC peering).
2. **Backend** — deploy first. Nothing else works without it.
   - Set all env vars above (real values, not the `.env.example` placeholders)
   - `npm ci --omit=dev` (skip `nodemon`, dev-only)
   - `npm start` (runs `node src/server.js` directly — never use `npm run dev`/nodemon in production)
   - Confirm `GET /` returns 200 and MongoDB connects (check logs for `MongoDB connected`)
   - Run the one-time admin bootstrap: `POST /api/auth/admin/register` with `ADMIN_SETUP_CODE`, then immediately rotate/remove that env var
3. **Admin Dashboard** — deploy after the backend is confirmed live.
   - Set `VITE_API_BASE_URL` to the real backend URL
   - `npm ci && npm run build` → serve the `dist/` folder as static files (nginx, S3+CloudFront, Netlify/Vercel, etc.) — `vite preview` is a dev tool, not a production server
   - Confirm the backend's `CORS_ALLOWED_ORIGINS` includes this exact origin
4. **Mobile App** — deploy last, since it needs the real backend URL baked in at build time.
   - **Blocker to resolve first**: `android/app/build.gradle.kts` still signs release builds with the debug keystore (`// TODO: Add your own signing config for the release build.`). Generate a real upload keystore (`keytool -genkey -v -keystore <name>.jks -keyalg RSA -keysize 2048 -validity 10000 -alias <alias>`), wire it into `android/key.properties` + `build.gradle.kts`, and store the keystore + passwords somewhere durable and access-controlled (a lost/mismatched keystore makes future Play Store updates to the same app listing impossible).
   - `flutter build apk --release --dart-define=API_BASE_URL=https://api.example.com/api` (Android) / `flutter build ipa --release --dart-define=API_BASE_URL=https://api.example.com/api` (iOS, requires an Apple signing certificate/provisioning profile — not verifiable in this environment)
   - Distribute via Play Console / App Store Connect / internal MDM as appropriate

## Go-Live Checklist

- [ ] `backend/.env` populated with real, production-only secrets (not copied from dev)
- [ ] `JWT_SECRET` and `ADMIN_SETUP_CODE` are freshly generated, not the development values
- [ ] `NODE_ENV=production` set
- [ ] `CORS_ALLOWED_ORIGINS` set to the real admin dashboard domain(s) only
- [ ] MongoDB Atlas network access restricted to the backend's actual IP (not `0.0.0.0/0`)
- [ ] MongoDB database user has least-privilege access (not the cluster admin account)
- [ ] `backend/src/uploads/` is on a persistent volume (or migrated to object storage) — **not** an ephemeral container filesystem, or every deploy/restart silently deletes all selfie/odometer/bill photos
- [ ] Backend deployed and health-checked (`GET /` → 200)
- [ ] First real admin account created via the one-time setup endpoint, `ADMIN_SETUP_CODE` then rotated
- [ ] Admin dashboard built with the real `VITE_API_BASE_URL` and deployed behind HTTPS
- [ ] Admin dashboard origin confirmed working end-to-end (login succeeds, no CORS errors in browser console)
- [ ] Mobile app release keystore generated and secured; `flutter build apk/ipa --release` built with the real `API_BASE_URL`
- [ ] Mobile app tested against the real production backend on a physical device before wide distribution (this project's dev environment has no Android emulator/device — this must happen on real hardware)
- [ ] Old employee `deviceId` bindings are a known constraint: if reinstalling on a new phone, admin must use "Reset Device" for that employee
- [ ] Reverse proxy / load balancer terminates HTTPS (the Node process itself serves plain HTTP; TLS termination is expected to happen in front of it)

## Rollback Plan

- **Backend**: keep the previous deployment artifact/image available; redeploy it and confirm `GET /` health check. No destructive schema migrations exist in this app (Mongoose applies new fields with defaults on read, so rolling back backend code does not require rolling back the database).
- **Admin Dashboard**: static build — redeploy the previous `dist/` artifact or previous CDN/hosting deployment (most static hosts support instant rollback to a prior deploy).
- **Mobile App**: cannot be "rolled back" remotely once installed — if a release build has a critical bug, halt further distribution/rollout (Play Console staged rollout / TestFlight), and ship a new patched build. Users on the bad build are only fixed by installing the update.
- **Database**: MongoDB Atlas automated backups (or your own scheduled dumps — see the backup/recovery checklist) are the rollback path for data issues; there is no in-app "undo."
