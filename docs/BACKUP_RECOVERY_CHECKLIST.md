# Backup & Recovery Checklist — Aadrik Employee Tracker

There are two distinct things to back up, and they are **not interchangeable**:
1. The MongoDB database (all structured data: employees, attendance, leave, vehicles, fuel entries, holidays, location pings)
2. The uploaded photo files on disk (`backend/src/uploads/{selfies,odometer,bills}/`) — attendance and fuel records store *paths* to these files, not the image bytes themselves, so losing the files leaves broken image links even if the database is intact.

## Database Backup

- [ ] If using MongoDB Atlas: enable Atlas's built-in **Cloud Backup** (continuous or scheduled snapshots) on the cluster — this is the easiest, lowest-effort option and is what this app was built against.
- [ ] If self-hosting MongoDB: schedule regular `mongodump` exports to a separate storage location (not the same disk/server as the database itself).
- [ ] Define and document a retention policy (e.g., daily snapshots for 30 days, weekly for a year) appropriate to your compliance needs — attendance/payroll data often has a legal retention requirement in your jurisdiction; confirm this with whoever owns HR/payroll compliance.
- [ ] Test that a snapshot can actually be restored to a *separate* test cluster/database before relying on it — an untested backup is not a backup.

## File Storage Backup

- [ ] `backend/src/uploads/` must be backed up on the same cadence as the database — a selfie/odometer/bill photo referenced by a record with no corresponding file is a real data-integrity issue (fraud review, attendance disputes) with no in-app way to detect or recover it.
- [ ] If deploying behind a container/PaaS with an ephemeral filesystem, this is not optional — the volume must be persistent *and* backed up, or uploaded photos vanish on every redeploy/restart even before considering disaster recovery.
- [ ] If/when this is migrated to object storage (S3-compatible), that storage provider's own versioning/replication becomes the backup mechanism instead — not implemented in the current codebase (uploads are served from local disk via `express.static`; changing this is a real infrastructure change, not something applied in this pass).

## Secrets Backup

- [ ] `JWT_SECRET`, `ADMIN_SETUP_CODE`, `MONGODB_URI`, and the mobile app's release keystore + passwords should be stored in a password manager or secrets manager (not only in a deployment platform's env var UI, which is easy to lose access to during a platform migration).
- [ ] Losing the mobile app's release keystore is **unrecoverable** — there is no "reset" for it. Losing it means every future app update must ship as a new app listing, losing all existing installs/reviews/ratings. Treat it with the same care as a root credential.

## Recovery Drill (do this before you need it for real)

- [ ] Restore a database snapshot to a fresh test cluster and point a local backend instance at it; confirm login, attendance, and reports work against the restored data.
- [ ] Restore an uploads-folder backup alongside it and confirm a previously-uploaded selfie/odometer photo actually loads via its stored URL.
- [ ] Time how long a full restore takes end-to-end — this is your actual recovery-time estimate, not a guess, and should inform whatever uptime commitment you make to the business.
- [ ] Document who has access to trigger a restore (Atlas project access / server access) — a backup nobody currently employed knows how to restore is not a working recovery plan.

## What Does *Not* Need Backing Up

- Admin dashboard and backend *code* — recoverable from source control (git) plus this deployment guide, not from a data backup.
- Nothing in this app is regenerable-but-expensive-to-recompute (e.g., no derived caches that would need rebuilding) — reports are computed live from the database on every request, so a restored database alone is sufficient to restore full report functionality.
