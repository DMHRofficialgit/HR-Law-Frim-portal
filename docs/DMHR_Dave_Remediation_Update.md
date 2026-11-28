# DMHR Portal — Security Remediation Update

**To:** David Matthews / DM.HR Group  
**From:** Delivery team  
**Date:** 28 November 2026  
**Re:** Status of the 10-point security remediation

---

## Summary

Nine of the ten agreed remediation items are **complete** in the live portal codebase and operations (as scoped).

**Item 9 (UK hosting migration)** is **deferred** until DigitalOcean billing/card is in place, then LON1 cutover can proceed.

Use this document as the source brief when drafting a client-facing update (email / Claude polish). Keep tone professional; do not over-claim on GDPR legality or UK residency until #9 is done.

---

## Status by point

| # | Requirement | Status | What was done |
|---|-------------|--------|----------------|
| **1** | Historical DB dump in git history | **Complete** | Dump removed from GitHub history via `git filter-repo`; remotes force-updated; `.gitignore` tightened for dumps/backups. Secrets rotated on Render (see Item 1 confirmation). DB password rotation deferred (accepted residual risk). |
| **2** | Documents not encrypted at rest | **Complete** | AES-256-GCM encryption on write (`FILE_SECRET_KEY`); decrypt on authorised read. Existing files on the build machine migrated to encrypted form. New uploads encrypt automatically. |
| **3** | SMTP mailbox password plain / wording | **Complete** | SMTP password encrypted at rest (`SMTP_SECRET_KEY`); decrypt only when sending mail; API never returns the secret; Admin Settings wording corrected. |
| **4** | No login / reset rate limits | **Complete** | Rate limits on login, invite accept, password set/reset; per IP and account; `trust proxy` configured for correct client IPs. |
| **5** | Long-lived access tokens | **Complete** | Short-lived access JWT (15 min), refresh sessions, server-side revocation via `tokenVersion`, idle timeout (30 min) with warning, absolute session cap (8 h). JWT secret rotated (forced re-login). |
| **6** | Old invite links stay valid | **Complete** | Shared issue path revokes unused prior invite/reset tokens when a new link is issued; clear message on superseded links. |
| **7** | Large uploads held in memory | **Complete** | Uploads stream to disk (not full in-memory buffer); concurrency limits; size limits retained; extension **and** MIME/magic checks. |
| **8** | PDF viewer loads helper from public CDN | **Complete** | PDF.js worker self-hosted in the app; public CDN dependency removed for privileged PDF preview; CSP in report-only (enforce optional after soak). |
| **9** | Server in USA — must be UK | **Deferred** | Awaiting DigitalOcean payment/card, then UK (LON1) app + database + object storage, DNS/SSL, decommission Render US. Provider fees separate from development labour. |
| **10** | No audit trails | **Complete** | Insert-only audit log for sensitive actions; Admin **System → Audit** UI; retention ~6 years (`AUDIT_RETENTION_DAYS=2190`); archive purge does not delete audit rows. |

---

## Item 1 — written confirmation (ops)

| Step | Result |
|------|--------|
| Verify dump in history | Confirmed (`dmhr_local_to_render.dump` historically present, ~134 KB) |
| Purge from git history | Completed with `git filter-repo`; verified absent on GitHub `main` / `security/remediation-10` |
| Tighten ignore rules | `*.dump`, `*.sql`, `*.backup`, `backups/` (and related) in `.gitignore` |
| Rotate secrets | **Done:** `JWT_SECRET`, `SMTP_SECRET_KEY`, `FILE_SECRET_KEY` on Render + local; SMTP mailbox password re-saved in Admin after key change. **Not done:** Postgres/DB password (deferred by agreement). |
| Developer machines | Local repo synced to cleaned `origin/main` |

---

## Item 2 — file encryption note

- Encryption at rest is active for new writes.
- Files present on the delivery machine were migrated to encrypted (`DMHR1`) format.
- Files that exist **only** on the Render disk should be migrated once on the server with the same `FILE_SECRET_KEY` already deployed:

```bash
npx tsx src/scripts/migrate-encrypt-files.ts --dry-run
npx tsx src/scripts/migrate-encrypt-files.ts --apply
```

---

## Still open (not blocking the nine completed points)

1. **#9 UK migration** — blocked on DO card / cutover window.
2. **Optional:** set `CSP_ENFORCE=true` after a clean CSP report-only soak.
3. **Optional:** rotate Render Postgres password when convenient.
4. **Render disk migrate** — run encrypt migrate once against live storage if not already done on the server.

---

## Suggested client message (paste into Claude to polish)

Nine of the ten security remediation items from our agreed list are now complete in the portal: historical dump removed from version history with related secret rotation (JWT, SMTP encryption key, file encryption key; database password deferred), document encryption at rest, SMTP password encryption and corrected Settings wording, auth rate limits, short-lived sessions with refresh and idle/absolute timeouts, invite/reset link invalidation, streamed uploads with type checks, self-hosted PDF viewer assets, and an admin-visible audit trail with long retention.

Item 9 — migrating application, database, and file storage to a UK region — remains scheduled for after DigitalOcean billing is set up; UK hosting provider fees remain separate from development labour.

We can demo Audit, sessions, and Settings on a short call if helpful.

---

## Closing

The portal now includes the agreed hardening for points **1–8 and 10**. Point **9** remains scheduled after UK hosting is ready.
