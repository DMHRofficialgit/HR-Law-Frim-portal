# DM.HR Group Client Portal — Decisions Log

**Purpose:** Single source of truth for client decisions. Other chats (build, design, API) should read this file first and treat items under **Decided** as locked — do not re-ask.

**Client:** David Matthews | DM.HR Group  
**Product:** Multi-tenant HR client portal (Admin + Client), Postgres, org isolation via `organisation_id`  
**Website / brand source:** https://www.dmhrgroup.com/  
**Scope of work:** `docs/DMHR_Group_Updated_Scope_of_Work.docx`  
**Open questions (for David):** `docs/DMHR_Clarification_Questions.md` / `.docx`

---

## How to use (requirements / clarification chat)

1. User pastes David’s answers (or Fiverr/client notes).
2. Move those items into **Decided** below (never ask again).
3. Remove them from the open short list in this file and in `DMHR_Clarification_Questions.*`.
4. Pull the next best 1–2 questions from the **Long bank** (prefer technical blockers first).
5. Keep the open list at about **8–10 questions** max (or fewer if most items are locked).
6. Update this file + clarification `.md` + regenerate `.docx` via `docs/build_clarification_questions_docx.py`.

---

## Decided

### Payments / Direct Debit
- Admin pastes Direct Debit and initial payment links manually in the portal.
- No payment API. No Xero replacement. Portal does not process cards.

### E-signature (locked target UX — Part 4.1)
- **In-portal only** — no third-party (no DocuSign etc.), no wet ink. Email/SMTP **notifies** only; the signing ceremony never leaves the portal.
- **Document-based:** Signing attaches to a **client org document** (e.g. Terms of Business), not to Cases. Matches new-client journey: Send Terms → client signs online → welcome pack → … → Admin marks onboarding complete.
- **Where in UI:**
  - **Start:** Admin **Documents** — select a file → Request signature / open e-sign builder.
  - **Ceremony:** Right **side sheet** (~DocuSign-lite): PDF preview + place/fill fields.
  - **Signatures nav:** **Queue / filter only** (awaiting, signed, revision) — not a second document library.
  - **Onboarding:** Can deep-link “Terms awaiting signature” into the same sheet (checklist still deferred).
- **Admin place fields:** Drag boxes on the PDF (pdf.js). Field types: `signature` | `initials` | `text` | `date` | `name`. Each field has an **assignee** (portal user). ≥1 field; every field needs type + assignee to **Mark Ready**.
- **Send:** Mark Ready → Send. Status → awaiting signature. In-app notify (+ SMTP if configured) to **assignees + CC**.
- **Fill (Part 4.2):** Logged-in user fills **only their** boxes (“Finish my part”). Unlocked after **Mark Ready** (fields frozen; matching email can sign immediately — typically admin). **Send** notifies remaining assignees (clients see the request only after Send). Ink: **Draw** | **Saved PNG** | **Type**. Text/date/name typed (date blank → today; name blank → audit name). Others’ boxes locked. **No “I agree” checkbox**. Timestamp + IP logged. “Edit fields again” from ready clears early ink and returns to draft.
- **CC:** Portal users only (v1); **notify only** — never fill. Not the same as assignee.
- **Completion:** Stay `awaiting_signature` until **all required assignees** done → then stamp once → `signed_returned`. Queue shows progress / “waiting on…”.
- **Admin after sign:** **Mark complete (Reviewed)** or **Request revision** (status → `revision_requested`; client can re-sign immediately — no second Admin Send). Optional manual re-upload of signed file remains backup only.
- **Client visibility:** Client list/get only after Send (`awaiting_signature` / `revision_requested` / `signed_returned` / `reviewed`). Drafts and `ready_for_send` are Admin-only.
- **One active request per source document** until Reviewed (re-open existing instead of duplicate drafts).
- **Stamp fail-hard:** If PDF stamp fails, status stays awaiting; never store unsigned bytes as “signed”.
- **On Reviewed → Documents library:** Publish the stamped signed PDF into the **same org folder** as the source document as a **new file** (do not replace/overwrite the unsigned original). Keep both. Filename/title must indicate signed status, signer name, and date (e.g. `Terms of Business — Signed — Emma Thompson — 31 Oct 2026.pdf`).
- **Profile:** Admin + Client can **draw or upload** PNG signatures (up to **5**). Tile grid with **X + confirm** to remove; one default for e-sign “use saved”. New saves append (do not replace) until the cap.
- **Store:** Signed copy + field images + audit on the organisation (and published Documents copy on Reviewed).
- **Statuses (locked):**
  1. `draft` — boxes being placed  
  2. `ready_for_send` — Mark Ready done  
  3. `awaiting_signature` — sent to client  
  4. `signed_returned` — all required assignees finished (PDF stamped)  
  5. `reviewed` — Admin complete  
  6. `revision_requested` — Admin rejected; client re-signs immediately (no second Send)  
- **PDF-first** for field placement; Word→PDF conversion later if needed.
- **Not in scope for e-sign:** Cases, external envelope providers (DocuSign etc.). Multi-assignee **in-portal** users are in scope for Part 4.2.
- **Shipped interim (Part 4):** Simple Level A request list without field placement — **superseded by Part 4.1** when built; do not treat the interim ceremony as final product UX.

### Users / logins (locked — multi-user)
- **Multiple logins allowed:**
  - **Admin (DM.HR):** several firm admins, each with their own email.
  - **Company (client org):** several company users on the same organisation, each with their own email.
- **User Management UI:** Admin “User Management”; Client “Company Users”.
- **Invite / auth:** invite link **or** temporary password (same as today).
- **Disable** user (soft) — blocked from login; keep history.
- **Org data access (v1):** all active company users share the same org workspace (documents/cases/employees). Fine-grained per-user ACLs later.
- **Build order:** User Management **before** E-sign Part 4.2 (per-user field assignees + CC).

### Auth screens UI (locked 2026-11-06)
- **Split layout** for `/login`, `/set-password`, `/change-password`: left brand panel (hero photo + navy overlay + logo), right form. Shared `AuthShell` + `AuthPasswordField` (show/hide).
- **Invite-only** — no public sign-up, no OAuth / social login.
- Hero asset: `frontend/public/auth/dmhr-auth-hero.jpg` (replaceable with a stronger dmhrgroup.com photo later). Mobile: form card + compact logo; brand photo panel hidden.

### Email brand spelling (locked 2026-11-20 — incident)
- **Never** put bare **`DM.HR`** in outbound email subject/body (or SMTP From display). Mail clients + Proofpoint treat `.hr` as Croatia’s TLD → fake `http://DM.HR` links (“foreign website”).
- Outbound copy uses **`DMHR` / `DMHR Group`**. `sanitizeDmHrForEmail` runs on send + template render; boot migrates stored `email_templates` and cached onboarding welcome fields.
- **Phase 2 S1 (locked 2026-11-20):** Access mails (invite / reset / temp password) send **HTML + text** via `buildSimpleMailHtml` — primary CTA button (“Set your password” / etc.). Template editor + PATCH reject `DM.HR` (`DM_HR_BRAND_EMAIL_HINT`).
- **Phase 2 S2 (locked 2026-11-21):** Org **hard delete** + directory **bulk**. Soft deactivate remains default. Permanent delete only when **inactive**; typed confirm (org name single / `DELETE` bulk). API: `DELETE /admin/organisations/:id` (`confirmName`) + `POST /admin/organisations/bulk` (`activate` | `deactivate` | `delete`). Service deletes client users then org (cascade), then best-effort disk unlink of collected storage paths. UI: directory checkboxes + select bar; hub/directory ⋮ **Delete permanently** (disabled while active).
- **Phase 2 WP5 (locked 2026-11-21):** Bulk resend access invites — `POST /admin/users/resend-invites` (`organisationId` and/or `userIds`, default `onlyPending`). Active client users with `passwordChangedAt` null; max 50; returns sent/failed/skipped. UI: Users directory checkboxes + **Resend pending invites**; org hub ⋮ **Resend pending invites**.
- **Phase 2 WP6 (locked 2026-11-21; widened 2026-11-21):** Portal uploads (Documents, Firm Library / staging, cases) allow **PDF + Word (doc/docx) + images (png/jpeg/webp/gif)**. Product-locked types in `uploadSettings`; Settings only edits max size. **E-sign still PDF-only** (Request signature / place fields / ceremony). Preview: PDF + images in-portal; Word = download only.
- **Directory bulk (locked 2026-11-21):** Admin directories share checkbox + select-bar pattern; **actions differ by table**. Orgs: deactivate/activate/hard delete. Users: disable/enable + resend pending. Employees: deactivate/activate/delete (no linked cases). Cases: close / delete closed only. Max 50 IDs; partial success with counts. Client directories not in this pass.

### Password / invite flow
- Support **both**: email invite link to set password, **and** DM.HR temporary passwords.
- **Auto email (locked 2026-11-01):** On create client / create user / resend invite, send credentials via **SMTP Settings** when configured (`sent` / `skipped` / `failed`). Always also surface a **copyable invite link or temp password** panel for Admin (session banner on org profile after create). SMTP mailbox is dynamic — test with any provider (e.g. Gmail), later swap to client mailbox in Settings.
- **Org profile access link (locked 2026-11-01):** Admin directory ⋮ + profile button for primary active client login. If password **not** set yet (`passwordChangedAt` null) → **Resend invite**. If password **already set** → **Send password reset** (confirm) — same set-password link machinery, reset email copy. Shows copyable Client access banner + toast.

### Onboarding access
- Clients can use the portal **as soon as Admin adds the company** — no lock until onboarding is finished.
- **Who marks Complete:** **Admin only**.

### UX structure & user journeys (locked 2026-10-31)
- **Source of structure / IA / user flows:** `DMHR_Group_Portal_Signatures_and_Multiuser.html` (prototype).
- **Copy the same user-flow structure** (nav emphasis, overview hubs, document spaces, onboarding stages, case journey). Make it **functional** against real APIs.
- **Visual system:** **Apple-like** content chrome (calm neutrals, 21st.dev first) + **brand navy sidebar** (fixed both themes) — not a full navy/gold mockup theme.
- **E-signature:** Not implemented in the HTML mock — use **Part 4.1** in-portal side sheet (document-based). Wire onboarding “Terms of Business” into that real signature flow.
- **Do copy from HTML (now locked):** User Management / Company Users multi-login structure.
- **Do not copy from HTML:** navy/gold theme; fake e-sign modal statuses (use Part 4.1 / 4.2 real sheet).

### Onboarding journey (functional — approved)
- **Existing clients:** bypass full onboarding wizard; portal access immediately (`existing_skip` / already onboarded). Hide or empty **My Onboarding** for them.
- **New clients — stage structure (locked 2026-11-06 Phase B):** **four** functional stages — mockup “Terms / Compliance” labels were **filenames**, not categories:
  1. **Welcome pack** — welcome email + all Firm Library pack docs issued into **My Onboarding** (TOB, compliance PDFs, etc. are files; client signs where required). Done when email sent **and** every pack item complete/reviewed.
  2. **Direct Debit setup link** — Admin pastes link (payments = paste links only).
  3. **Initial payment link** — Admin pastes link (same payments model).
  4. **Admin marks Complete** — Admin only; company becomes a full DM.HR client (“onboarding finished”).
- **Where sign/pack files live (locked):** All one-time onboarding files that must be signed or completed arrive in client **My Onboarding** (not scattered across My Documents / Policies / etc.).
- **Sign path:** Client opens file from **My Onboarding** / journey CTA → **Signatures** queue → sign sheet → on Reviewed, signed PDF stays in **My Onboarding** (same folder as source; keep unsigned + signed).
- **Gate:** Welcome pack done (email + required pack signatures) **and** both payment links **and** Admin sets Complete → full DM.HR client.
- **Admin UX:** Onboarding list with metrics; detail with stage rows + progress; start onboarding from client profile / organisations; issue pack from Firm Library → **My Onboarding**.
- **Client UX:** **My Onboarding** folder + journey page with progress + CTAs (Sign → Signatures; open pack files in My Onboarding).
- Stages are **functional** (e-sign, My Onboarding files, payment links) — not a dead checklist mock.
- **Onboarding chrome (locked 2026-11-03 / Phase B 2026-11-06):** Admin list = Cases/Orgs density; Welcome pack column (not Terms-only). Detail = profile-hub + `OnboardingStageList` (4 stages) + Send welcome pack + payment/Complete. Client journey reuses stage list.
- **Signatures chrome (locked 2026-11-03):** Queue pages match Cases/Onboarding density. Admin: KPI strip (All / Needs you / Ready to send / Awaiting / Review / Completed) + `org-directory` table (`PortalSearch`, org filter, status pills, progress, primary CTA from `esignQueueAction`, ⋮ → open request / client documents). Client: KPI strip (All / Needs you / In progress / Completed) + same table density. Compact `ProfileSignaturePanel` above queue (tiles default; add draw/PNG expands; toasts). Still queue-only — start from Documents → Request signature. `EsignSheet` ceremony unchanged. Deep link `?open=`.
- **Users chrome (locked 2026-11-03):** Admin `/admin/users` + Client `/portal/company-users` match Cases/Orgs density. KPI strip + `org-directory` table + `PortalSearch` / filters / status pills. **Create** = `UserFormDialog` (Employees-style `org-dialog-foot`; Auth hint: email if SMTP + copyable credentials). Row actions = **⋮ only** (Resend invite / Password reset · Open org · Disable/Enable) — **no Edit** (access ops, not profile CRUD); no duplicate inline invite/reset button. After create / invite / reset → `AccessCredentialsBanner` + toasts. Disable uses `useConfirm`. Admin deep link `?org=` from org hub. No per-user ACLs; no Demo-as.

### Welcome pack tracking
- All pack docs + welcome email = **one Welcome pack stage** (Phase B). Delivered into **My Onboarding**.
- **Journey role (Phase C locked 2026-11-06):** Firm Library UI no longer exposes Terms/Welcome/Compliance stage pickers or pills. New templates always store `journeyRole = other`. Legacy DB values remain until optional Phase D enum tidy. Checklist never splits by role.
- Pack hub: **Preview** of source (or Signed library file after Reviewed); hint while `signed_returned` that Admin **Mark complete** publishes the Signed copy into My Onboarding; e-sign sheet links to Documents → My Onboarding after review.
- Ongoing HR library after onboard remains the **six operational folders** below.

### Onboarding ops (locked with build)
- **Create org:** choose **Needs onboarding** (`in_progress`) or **Already onboarded** (`existing_skip`).
- **Welcome email:** required before Complete; Admin edits subject/body. **Send welcome pack (locked 2026-11-06 Phase A):** one Admin CTA issues selected Firm Library templates (if any) then sends welcome via SMTP — same APIs underneath; disabled when welcome already sent and nothing new selected. Partial failure toast if pack issued but email fails.
- **Firm Library:** N templates; default **requires signature**. Title = document name (e.g. TOB) — not a journey stage. **Rename / Remove** on Firm Library rows only (not on Onboarding pack checkboxes — uncheck = don’t send). Rename updates master template title for future issues; already-issued client copies keep snapshot title. **Place signature boxes once** (Client or Admin role). **Admin boxes: sign ink once on the template (forever)**; Client boxes stay empty until each company signs.
- **Issue pack:** Admin multi-selects library docs → copy into **My Onboarding** → clone boxes + snapshot journey role → apply saved Admin ink (issuer as signer for audit) → assign Client boxes to **primary client login** → Mark Ready + Send (client only needs to sign). Triggered from **Send welcome pack** (or Issue selected when email already sent).
- **Pack item status pills (locked 2026-11-06 Phase A):** Admin + Client pack rows use `packItemStatusPill` — Complete / Awaiting signature / Needs review / Pending — not grey “Reviewed · e-sign: …” strings.
- **Ad-hoc e-sign:** Documents → Request signature still available for one-off / non-pack docs (manual place + assignee).
- **Sign UX:** Draw | Saved | Type (no “I agree”); Part 4.1/4.2 sheet.
- **Payments:** paste Direct Debit + initial payment URLs; both required to Complete.
- **Complete gate:** welcome email sent + ≥1 pack doc + required signatures reviewed + both payment links (no per-role Terms/Compliance checks).

### File upload rules
- **PDF + Word + images** for Documents, Firm Library / staging, and cases (locked 2026-11-21 for David) — shared product allowlist; Settings Storage shows types read-only; **max size** editable.
- **E-signature requires PDF** (unchanged): Request signature, Firm Library field placement, and e-sign ceremony reject/hide for non-PDF. Dropzone hints say “e-signature needs PDF”.
- Max size remains configurable in Admin Settings.
- Preview: PDF + images in-portal; Word = download only.

### Document folders (final names)
**Operational (ongoing client library — 6):**
1. My Documents  
2. My Policies  
3. My Handbook  
4. My Contracts  
5. My Useful Documents  
6. My Private Space  

**Onboarding (one-time — locked):**
7. **My Onboarding** — receive area for Firm Library pack (Terms, welcome pack, compliance, and any other docs that must be signed/completed at the start). Not a substitute for the six ongoing folders. Do **not** dump the onboarding pack only into My Documents.

### My Private Space visibility
- **One Admin for now** — that Admin sees every client’s Private Space files.
- No multi-admin permission model required yet.
- Admin also sees client **My Onboarding** (to issue and track pack).

### DMHR Firm Library (hub — locked 2026-11-03)
- **Landing** `/admin/firm-library`: two rooms — **Onboarding pack** + **Firm staging**.
- **Onboarding pack** `/admin/firm-library/onboarding`: pack templates (journey role, boxes, Admin ink, issue from Onboarding). Tables: `firm_library_documents` / `firm_library_fields`.
- **Firm staging** `/admin/firm-library/staging` (live): firm-owned six-folder vault + **copy** into any client Documents folder (six operational keys only — not My Onboarding). Tables: `firm_staging_folders` / `firm_staging_files`. APIs under `/admin/firm-staging`. **Not** Admin personal/Private Space; Room 1 pack/e-sign unchanged.

### DMHR Firm Library (planned — prioritize with onboarding)
- **Yes — we will build this** (with / just before functional onboarding issue flow).
- **What it is:** Admin-only **firm library** for templates + staging (Terms of Business, Welcome Pack, Compliance pack, reusable policies, drafts).
- **What it is not:** Admin “My Private Space” / personal Dropbox; not mixed with any client org’s folders.
- **Transfer (onboarding):** Controlled **copy/send** from Firm Library → that client’s **My Onboarding** (default for pack). Later also allow copy into other client folders / case attach when needed.
- **Ownership:** Firm-scoped storage (not tied to a client `organisation_id`). Clients never see the library; they only see files after copy into their org.
- **Why:** Same pack every new client; one-time at beginning; after sign + Admin Complete they are a DM.HR client.

### Storage & versioning
- Storage expectation: **unlimited** (confirmed by David).
- Versioning: **keep** old versions / history; keep UX simple — not a blocker.
- David will delete files as and when needed once timelines have expired (manual delete; no auto-purge).

### Retention
- Keep completed cases and documents **until someone removes them** (David deletes when timelines expire). No auto-purge.

### Case statuses (phase 1)
1. Submitted  
2. Allocated  
3. In progress  
4. Information required  
5. Final stages  
6. Closed  

### Case categories (phase 1)
1. Grievance  
2. Disciplinary  
3. Occupational Health  
4. Absence Management  
5. Request for document  
6. Other  

- Admin **Settings** should allow adding **custom categories**.

### Add a Case — required fields
- **Required:** title, category, description (issue / supporting information). Attachments optional.
- **Related employee:** optional (client clarified cases can be general advice / no named employee). Empty = none.
- **Category Other:** selecting **Other** requires inline **specify** text (`categoryOther`), same pattern as org type / regulatory. Display as `Other — {text}`.
- **System categories:** Grievance, Disciplinary, Occupational Health, Absence Management, Request for document, **General Advice**, Other.

### Case replies
- Client can **reply and attach after submit** freely.
- **Does not need Admin approval or a “request response” gate** (David).
- Status **Information required** may still exist as a label only — it must not block client replies.

### Notifications
- **Bidirectional:** Admin update → notify client; client upload / e-sign / case activity → notify Admin.
- **Documents folder upload (locked 2026-11-03):** Plain Documents (and firm-staging copy-to-client) call `notifyUsers` — Admin upload → active company users (`/portal/documents?folder=`); client upload → active Admins (`/admin/documents?org=&folder=`). Same in-app + SMTP-if-configured path. **Silent:** `isSignedCopy` publish (e-sign already notifies) and onboarding issue-pack (`silent: true`; one pack alert).
- Case alerts intended for David’s ops mailbox preference: **`case@dmhrgroup.com`** (configured via SMTP Settings — not hard-coded).
- **Cases shared mailbox CC (locked 2026-11-19):** All **client-visible** case activity emails also CC `casesNotifyEmail` (default `case@dmhrgroup.com`) via `notifyUsers({ extraEmails })` — admin open / edit / status / update **and** client submit / edit / reply. Actor confirm-only mails and Admin private notes do **not** CC the mailbox.
- **Org CC notify emails (locked 2026-11-19):** Optional `Organisation.notifyEmails` (comma-separated). **No portal login** — notify-only. Admin Add/Edit org: separate “Also notify (CC)” field. Dave approved (WhatsApp 2026-11-19).
- **Org CC alert template (locked 2026-11-19):** Login clients keep actionable templates (portal / sign links). Org CC get a **separate** `cc_alert` FYI email via `notifyOrgCcAlert` — **no** portal CTA. Applies to cases (admin→client), documents (admin→client), onboarding, client-facing e-sign. `case@` stays on the primary case mail (Phase 1). No per-send CC checkboxes.
- **Internal / personal Admin notes:** Admin-only — never shown on client screens or in client emails.
- **Notifications chrome (locked 2026-11-03):** Shared `NotificationsPanel` (Admin + Client) = activity feed (21st item-19 / activity-3 inspired). Icon tiles + kind pill inferred from `href`/title (no DB `type` yet). Compact Unread/All segment (no visible Show label; soft-blue active; unread count on Unread); unread blue dot; relative time; icon actions (`ArrowUpRight` View, `Check` Mark read); Mark all in panel head; max-height inner scroll. Shell bell badge unchanged. No Demo-as / prototype banners.

### Email / mail sending
- **Product (locked):** Provider-agnostic **SMTP Settings** in Admin — host, port, TLS/SSL, username, password/app password, from address, from display name. Compatible with Outlook/M365, Google, Hostinger, or any SMTP. **Do not hard-code a provider or mailbox in code.** Stored in DB. Settings UI: **Save**, **Test form** (current fields + verify + send), **Test saved** (DB). Test recipient field required for product verification.
- **David’s current preference (defaults / docs only):** Outlook; portal/case mail from **`case@dmhrgroup.com`**. Prefill or document as suggested defaults; Admin can change anytime in Settings.
- Source: David Matthews direct answers (2026-10-30), reconciled with build preference to keep SMTP generalised.

### Settings (locked 2026-11-03 — phased)
- **IA:** Horizontal **icon + label tabs** (DocuSign/transactPro-inspired structure; DMHR blue tokens — not orange). Firm Library / Users / e-sign ceremony stay out of Settings.
- **Admin `/admin/settings` tabs:** `templates` · `smtp` · `storage` · `categories` · `account`. Deep link `?tab=`.
- **Client `/portal/settings` (Phase B):** `account` · `notifications` (email prefs per event group).
- **Phase A (shipped):** Admin tab chrome; migrate SMTP / Storage (uploads) / Categories; Account = editable name + read-only email/role + change password.
- **Phase B (shipped):** Client `/portal/settings` (`account` · `notifications`, `?tab=`) + nav. Account = org summary (read-only) + name + password. Notifications = email opt-in for cases / documents / signatures / onboarding (`notification_preferences`; in-app always). `notifyUsers({ emailGroup })` skips email when opted out.
- **Phase C (shipped):** `email_templates` + seed on boot; Admin Email templates: **View · Edit · Reset · Deactivate/Activate · Send test** (no Delete on system keys); Insert token; wired into access-mail, notifyUsers (`templateKey` + tokens), welcome default, SMTP test. Inactive → built-in default.
- **Not Settings tabs:** Team Members (Users), Permission profiles, DocuSign, Onboarding pack (Firm Library).
- **Email template keys (system — Admin editable after Phase C):**  
  Access: `invite`, `temp_password`, `password_reset`.  
  Onboarding: `welcome_default`, `onboarding_started`, `onboarding_pack`, `onboarding_complete`.  
  Cases: `case_opened_client`, `case_opened_admin`, `case_status_updated`, `case_update`, `case_client_reply`.  
  E-sign: `esign_ready`, `esign_fully_signed`, `esign_reviewed`, `esign_revision`.  
  Documents: `document_new_client`, `document_new_admin`.  
  Org CC: `cc_alert` (FYI only — no portal link).  
  Ops: `smtp_test` (optional). Tokens e.g. `{{recipient_name}}`, `{{org_name}}`, `{{invite_link}}`, `{{case_ref}}`, `{{document_title}}`, `{{portal_link}}`, `{{detail}}`.

#### Settings backlog — polish (do when asked; suggested order)
Locked 2026-11-03. Not blocking go-live; ship on request.

1. **Categories tab:** Soft-deactivate / Activate custom categories in UI (API `PATCH /admin/case-categories/:id` already supports `active` / rename). Optional rename for custom. System categories stay non-deletable.
2. **Storage tab:** Lock extensions + MIME to product allowlist (PDF + Word + images) in the UI (read-only); keep **max upload size (MB)** editable only. E-sign remains PDF-only elsewhere.
3. **Account (Admin + Client):** Deep link / CTA “Manage signature ink” → Admin/Client Signatures queue (profile ink lives there; do not rebuild PNG editor in Settings).
4. **Admin Account — notification prefs:** Same email opt-in groups as Client (`cases` / `documents` / `signatures` / `onboarding`) so firm admins can mute mail; in-app still always on.

#### Settings Phase D (optional — do when asked)
Locked 2026-11-03 as optional follow-ons (not Phase A–C).

1. **Personal email signature** — rich/plain block appended to outbound product mail (or link-only); per-user, optional blank = none.
2. **Richer HTML template editor** — beyond plain textarea (toolbar / safe HTML); keep tokens.
3. **Firm-wide notify kill-switches** — Admin Settings toggles to disable email (or in-app) for an event group firm-wide, above per-user prefs.
4. **Template card polish** — show last-updated; optional sample-token live preview pane beside View.
5. **Integrations strip (Account)** — thin “Email (SMTP) → Configure” shortcut only; no DocuSign / third-party e-sign.
6. **Custom template clone (later)** — Duplicate system key as optional custom variant + Delete custom only; system keys still never hard-deleted.

### Existing clients
- **David/Admin will add** clients **one-by-one** for now (no spreadsheet import in this phase).

### Employee records
- **Yes in phase 1:** employee record / profile is maintained in the portal.
- **No employee self-login portal**.
- **Fields (locked 2026-11-02):** name*, job title*, optional ref (auto `EMP-####` if blank), department/service, start date, status (`active`/`inactive`), optional work email (contact only — not a login), optional notes. **No NI.**
- **Who edits:** **both** Admin and Client.
- **IA (locked 2026-11-02):** Directory table (Admin = cross-client + search/client/status filters; Client = own org) → **Add/Edit modal** → **Employee record hub** with related cases. Soft deactivate preferred; hard delete only when no linked cases. Disclaimer: lightweight register, not a full HRIS.

### Hosting region
- No hard preference; client is UK → prefer UK-friendly hosting when easy.

### Branding & UI
- **Logo:** from live site https://www.dmhrgroup.com/  
  Asset: `https://www.dmhrgroup.com/wp-content/uploads/2025/06/DMHR-LOGO-LARGE.jpg`
  Prefer local: `frontend/public/logo/dmhr_transparent_logo.png` / `dmhr_logo.png`.
- **Display name:** DMHR Group / DM.HR Group.
- **Structure / journeys:** match HTML prototype IA (see **UX structure & user journeys**).
- **Look:** **clean Apple-like UI** for content chrome. Logo + **brand navy sidebar** carry identity; page accents stay **blue** (`--blue` / `--blue-soft`) — do **not** fill content with navy/gold.
- **Theme separation (locked 2026-11-04):** Light page `--bg` cooler grey (`#e8ebf0`) so white `--surface` panels don’t blend; stronger `--line`. Dark: layered charcoal (`--bg` / `--surface`) + clearer blue accents. Content theme flips independently of the rail.
- **Brand sidebar (locked 2026-11-04):** Fixed navy rail in **both** light and dark — same desktop sidebar + mobile drawer. Vertical navy `background-image` gradient (`#1E5080` → `#0B1F3A` → `#040C16`); light inset top edge. Idle text `--shell-rail-muted` `#C8D0DC`; labels `#8A96A8`; active = white wash + white type + soft blue left bar. Logo = **40×40** centered white badge (`object-fit: contain`) aligned with collapsed icons — not a wide sticker. No gold nav fills.
- **Top bar (locked 2026-11-04):** Same **navy family** as sidebar in both themes — L→R light→dark (`#1E5080` → `#123456` → `#0B1F3A`); left stop matches rail top. Crumbs / icons / search use rail light type; search trigger = soft white translucent fill. Content canvas still theme-flips under the header.
- **Theme polish (locked 2026-11-04):** Token-safe banners; `var(--ink)` not `--text`; e-sign ink toggle + selects + needs-you badge; field boxes use `--ok`/`--blue`; signature tiles on `--surface` (pad/PDF stay white); progress-track + status-chip + warn pills; removed unused `--shell-bg`.
- **Panel scroll hug (locked 2026-11-04):** Shared list/table scroll regions (`directory-table-scroll`, docs folders/files, notify/sig queues, profile activity) use `height: fit-content` + `max-height`. **Firm pack Templates** has no scroll well (short lists; `overflow: visible`) so the panel hugs the last row. Settings tab panels: no `min-height: 240px`. `scrollbar-gutter: auto`.
- Prefer **21st.dev MCP** components where useful.
- **Icon tooltips (locked 2026-11-02):** Icon-only controls show a designed hover/focus tooltip with the action name via shared `IconButton` / `.ui-tooltip`. Keep `aria-label` for accessibility. Do not rely on native `title` as the primary label.
- **Portal selects (locked 2026-11-02):** Use shared `PortalSelect` (token-styled trigger + portaled menu, keyboard a11y, search when lists are long) instead of native `<select>` open menus. Multi-value lists use `PortalMultiSelect` (e.g. e-sign CC).
- Site reference (footer/contact optional): phone `07493 392481`, email `dave@dmhrgroup.com`, Falcon Point, Park Plaza, Heath Hayes, Cannock, WS12 2DE.

### Client / Admin IA to mirror (from HTML — functional)
- **Client:** Overview = org-scoped action hub (KPIs, cases attention, activity, onboarding progress when live, workspace shortcuts); strong **Submit a case** CTA; Employees; Onboarding; Signatures; Notifications; Settings.
- **Admin:** Overview = portfolio action dashboard (icon KPIs, cases attention, recent activity from notifications, onboarding progress bars, quick actions + Add client CTA); Clients/Organisations with **client profile hub**; Documents; Firm Library; Employees; Cases; Onboarding; Signatures; Notifications; Settings (tabbed).
- **Overview charts (locked 2026-11-06):** **No charts in v1** — KPIs + lists + progress bars only. Optional single donut later if asked.
- **Routes (locked 2026-11-01):** Admin **Overview** = `/admin` (dashboard only). **Organisations / clients directory + add** = `/admin/organisations` — never conflate the two. Client home = `/portal`.
- **Sidebar groups:** Admin `home` (Overview) → `Clients` (Organisations) → `Workspace` (Documents, Firm Library, Employees, Cases, Onboarding, Signatures) → `System` (Users, Notifications, Settings, Payments). Client: Overview → Workspace → System. Collapsed rail shows thin dividers between groups.
- **Organisations journey:** Directory (search/filters/table + **Open profile**) → **Client profile hub** `/admin/organisations/[id]`. Mock = journey ideas; we own data flow + components (Apple shell). No fake “view as client”.
- **Client profile hub (locked 2026-11-02; hard delete 2026-11-21):** Compact density — icon **Back** + org name as page title + status pill + **Start/Open onboarding** CTA + **⋮** (Edit / Resend invite|password reset / Open documents / Deactivate|Activate / **Delete permanently** when inactive). Identity row: avatar + icon meta (contact, email, phone, login) + pencil edit. Four metric tiles (docs / employees / open cases / onboarding + pack bar) deep-link. Scrollable **Documents** + **Recent cases** panels (`ProfileActivityPanel` + Eye preview). Compact **Company users** list. Shared tokens `.profile-hub-*`.
- **Organisations audit polish (locked 2026-11-03):** `AddOrganisationDialog` resets on `open` only (stable close). Hub `?edit=1` opens once then cleared on save/cancel. Deactivate/Activate uses `useConfirm` on directory + hub. Open cases tile → `/admin/cases?org=&open=1` (register hides closed). Stable toast callbacks; directory lead uses skeleton not “Loading…”.
- **Documents hub (locked 2026-11-02; upload widen 2026-11-21):** Keep **folder IA** (org select → fixed folders → files). Compact company toolbar (Admin). Files card: dropzone + Select files (multi-file; **PDF, Word, images**; hint: e-signature needs PDF). Dense rows: checkbox + type chip + title/meta + icon actions — Preview · Download · Rename (unsigned) · **Request signature (Admin PDF unsigned only)** · Delete. Signed rows omit Rename / Request signature. In-folder search + sort. Multi-select → Download / Remove selected. Shared `DocumentsPanel` Admin+Client. **No Versions UI**.
- **Documents audit polish (locked 2026-11-03):** Bulk delete variable fix + partial-failure toasts. Same-name upload may version an **unsigned** row (toast says updated); never versions onto `isSignedCopy`. Deep links: Admin `?org=` + `?folder=`; Client `?folder=` (honored when query changes). Onboarding “My Onboarding folder” → `folder=my_onboarding`. Stable toast callbacks; dead type-filter helpers removed.
- **Document rename (locked 2026-11-02):** Compact rename dialog → PATCH title for normal files only. **Signed copies cannot be renamed** (API `SIGNED_COPY_LOCKED` + no Rename icon). Title unique per folder.
- **Signed library copies (locked 2026-11-02):** DB flags on `documents`: `isSignedCopy` + optional `signatureRequestId`, set when e-sign **Reviewed** publishes the stamped PDF. List APIs expose `isSignedCopy`. UI shows compact **Signed** badge and **hides Request signature** on those rows. Title patterns (` — Signed — ` / sanitized variants) are fallback for older rows only.
- **Org directory table (locked 2026-11-01; hard delete + bulk 2026-11-21):** Dense containerized table (checkbox + avatar + company/ref, contact, type, **regulatory**, onboarding **progress bar + short text**, open cases, status pill). Filters: search + status + type + **regulatory context**. Row **⋮**: Open / Edit / Resend invite|password reset / Deactivate|Activate / **Delete permanently** (inactive only). Multi-select bar: Deactivate / Activate / Delete permanently (inactive only). Soft inactive is still the default path; hard delete is typed-confirm + irreversible.
- **Org chrome rule:** Sidebar + top bar = general only. Section CTAs (Add organisation, Open documents, Start/Open onboarding) sit **inside the page** beside that section’s heading — never in shell `actions` for org-specific work.
- **Add organisation:** Modal/dialog (not a form buried under the directory). Create = folders + client login only; does **not** auto-start onboarding or issue pack.
- **Onboarding CTA:** Needs onboarding + no run → **Start onboarding** (creates run). Active run → **Open onboarding**. Pack docs only after Admin issues from Firm Library on the run page.
- **Org fields:** name, ref, contact, email, phone, type, optional **regulatoryContext** (CQC/Ofsted…), status, onboardingStatus.
- **Form control rules (locked 2026-11-01):** Exactly **2** mutually exclusive options → **segmented toggle** (`ChoiceToggle`), not a dropdown (e.g. Client type New/Existing, Access method Invite/Temp password, Active/Inactive). **3+** options → **select**. No datalist for category fields (avoids browser autofill menus).
- **Other → specify (portal-wide):** If a select includes **Other** / **Other…**, choosing it reveals an inline text field; store the typed value. Apply on org type, regulatory, and later case categories etc.
- **Org select lists (mock-aligned):** Type = Adult Social Care / Children's Residential Care / Other Care Provider / Other Business. Regulatory = To Be Confirmed / CQC / Ofsted / Both / Not Applicable / Other.
- **Form density:** Dialogs and admin edit forms use compact field tokens (`.form-compact`) — tighter than auth screens.
- **Portal toasts (locked 2026-11-01):** Shared bottom-right toast (`useToast` / `ToastProvider`) for success / error / info across Admin + Client — SMTP, create client, saves, and any future action. Not email-only. Page banners may remain for form context; toast is default quick feedback.
- **Portal confirms (locked 2026-11-02):** No native `window.confirm` / `alert`. Shared in-portal `useConfirm` / `ConfirmProvider` (alert-dialog style, DMHR tokens, Cancel + Confirm, `tone: default | danger`). Promise API for all destructive / send-reset / deactivate actions.
- **Skeleton loading (locked 2026-11-02):** Portal-wide shared skeletons in `components/Skeleton.tsx` + `.ui-skeleton*` CSS. Use on first load / refetch for orgs table, Documents folder rail + file list, Overview metrics/lists, client profile hub, cases / employees / signatures / users lists. Prefer skeletons over inline “Loading…” copy; keep empty states for zero-data after load.
- **Buttons (locked 2026-11-02):** Soft-rect actions — `.btn` uses **~10px radius**, compact padding (~9×16 / 13.5px), not capsule `980px` pills. Dense surfaces prefer `btn-sm`. Status **pills** stay rounded; action buttons do not.
- **Employees hub (locked 2026-11-02):** Match mock journey (not orange chrome). Admin `/admin/employees` dense directory + modal create/edit (`EmployeeFormDialog`); detail `/admin/employees/[id]` (identity + related cases). Client mirror under `/portal/employees`. Deep link from org profile `?org=`. Reuse org-dialog, `PortalSelect`, `StatusLiquidToggle`, status pills, `TableSkeleton` / `PanelSkeleton`.
- **Employees chrome (locked 2026-11-02):** Same density as Organisations — single `org-directory` panel, `PortalSearch` toolbar + `sm` filters, `org-table` with avatar / primary-secondary cells / Cases count / status pills / `RowActionsMenu` ⋮ (not View+Edit button pair). Hub: profile-hub head (Edit + ⋮), icon `profile-meta-grid`, related cases panel.
- **Employees hub polish (locked 2026-11-03):** `EmployeeFormDialog` uses stable `EMPTY_ORGS` + reset keys (no max-update-depth). Hub metrics / View all → Cases `?employee=` (+ Admin `?org=`); register filters by that employee. Create case CTA deep-links `?create=1&employee=`. ⋮ has no second Edit; Delete disabled when linked cases. Notes panel always visible (empty → Add notes). Stable toast callbacks on directories.
- **Cases hub (locked 2026-11-02):** Match mock journey (not mustard chrome). Admin + Client **case register** (`org-directory` + KPI strip All/Received/Pending/Closed + `PortalSearch` / status / category / org filters + `org-table` + status pills + ⋮). **Create case** modal (`CaseFormDialog`) for Admin (requires organisation) and Client. Fields: title*, category* (+ Other specify), issue/description*, employee optional, peopleInvolved/witnesses, investigation, outcome, optional attachments. Case detail = profile-hub head + overview (mock sections) + files (Eye + download) + Admin status (`PortalSelect`) + timeline (system / client-visible / private) + composer; Admin sidebar Case information. Statuses stay enum-locked. Admin create notifies client users. Legacy `/portal/cases/new` redirects to `?create=1`. Deep links: `?org=`, `?employee=`, `?create=1`.
- **Cases density (locked 2026-11-02):** Hub = dense panels + 2-col sticky aside (status in aside); empty witnesses/investigation/outcome collapse to one-line rows; timeline is `ul` (no numbers); composer separate compact panel. Toast viewport z-index above content.
- **Cases Admin hub chrome (locked 2026-11-02):** No duplicate org/status/ref chrome. Head = title + ref + category + status pill; overview identity once with linked org/employee; aside = status control + internal notes + notify blurb only; one Edit overview CTA (+ Complete overview when empty detail fields); ⋮ = Open client / Cases for this client / Open employee / Delete (not a second Edit). System timeline rows stay quiet (no client-visibility badge).
- **Cases register Edit (locked 2026-11-03):** Admin + Client case directory ⋮ includes **Edit** → hub `?edit=1` (opens overview dialog once; query cleared on close/save). Hub ⋮ still has no second Edit.
- **Cases timeline / correspondence log (locked 2026-11-02):** Shared `CaseTimeline` on Admin + Client hubs. Audit-log row pattern: rail icon (update / private / system) · title · relative time · body · actor · visibility pill. Day groups (Today / Yesterday / date) + counts. **Newest-first** (latest at top). No filter UI, no success/fail tags. System rows have no client-visibility badge.
- **Cases hub panel caps (locked 2026-11-02):** Overview / Files / Timeline grow with content then cap with inner scroll (desktop: overview `min(42vh,360px)`, files `min(28vh,220px)`, timeline `min(56vh,520px)`; slightly lower on ≤640px). Composer uncapped. Head stays visible; body scrolls with bottom padding so last row isn’t mid-cropped. Relative times tick every 30s (and on tab focus).
- **Case file delete (locked 2026-11-02):** Files row = Eye · Download · Delete (no rename). **Admin** may remove any case attachment. **Client** may remove **only their own** uploads (wrong-file fix). Confirm before delete; removes DB row + stored file.
- **Case private attachments (locked 2026-11-02):** Files on `admin_only` messages are stripped from client case payload and blocked on client download/delete. Create-case / client-visible message files remain visible.
- **Case private notes UX (locked 2026-11-02):** Admin-only composer visibility = internal/private notes (one data type). Aside shows **Latest private note** preview + shortcut into composer — not a separate notepad.
- **Cases KPIs (locked 2026-11-02):** Sit **outside** the Case register panel (below page title, above table card) — Overview `.metrics-row` / `.metric-card` chrome with icons + hints; clickable filter state (`is-active`). Not cramped inside `org-directory`.
- **File upload chrome (locked 2026-11-02):** Portal uploads use shared `DocsDropzone` (drag/drop + Select files) — Documents, Cases (create + composer), Firm Library, profile PNG signatures. No native “Choose Files” chrome. Stage chips with remove where files are queued before submit. PDF-only for docs/cases/library; PNG for profile signatures.

### Portal section standards (apply as each area is built)
Before calling a section done, check what this product needs (not generic SaaS clutter):

| Standard | Apply when |
|----------|------------|
| List + search/filters | Directories (orgs, docs, cases, employees, signatures, users) |
| Detail / hub | Entities with related activity (org profile, case, employee, onboarding run) |
| Create | Admin/Client must add records |
| Edit / update | Fields that change after create (org contact, employee, case status…) |
| Delete / archive / disable | With confirm; orgs prefer soft `inactive`, then typed hard delete (inactive only) |
| **Preview (eye)** | Files/PDFs/images — docs, Firm Library, attachments, pack/signed PDFs — shared component |
| Download | Same file surfaces (always, even if preview N/A for Word etc.) |
| Versions | Backend keep quietly — **no Documents UI** (locked 2026-11-02) |
| Status badges | Onboarding, cases, signatures, org, user |
| Empty states | Every list + one clear CTA |
| Confirm destructive | Delete, Complete onboarding, void/cancel where added |
| Deep links from hubs | Profile → docs / employees / cases / onboarding |
| Permissions | Admin vs client; Private Space; admin-only notes |
| Notify | Creates/updates clients or admins should hear about |
| Loading / errors | No silent failures; use shared skeleton primitives (`Skeleton` / `TableSkeleton` / `ListSkeleton` / `PanelSkeleton` / `MetricSkeleton`) instead of bare “Loading…” text on lists, tables, metrics, and hubs |
| Shell fit | Tokens, btn primary/secondary, PortalSearch where lists grow |

**Project-specific:** e-sign + onboarding are **workflows** (not only CRUD forms). Payments = paste links only. Folders = fixed set. GDPR audit/export later. Impersonation out of scope.

### Recommended defaults (locked for build unless David objects)
- **Key doc placeholders:** Terms of Business, Welcome Pack, Compliance pack — Admin uploads when ready.
- **Email wording:** ship short professional templates (invite, case update, e-sign request, onboarding complete); editable later if Settings supports it.
- **GDPR phase 1:** audit log **yes**; basic org data export **yes**; **2FA later**.
- **Go-live order:** 1) Clients + docs 2) Cases + replies/notify 3) **Firm Library + My Onboarding folder + onboarding stages + e-sign** 4) Payment links 5) Employee profiles polish.
- **UAT contact default:** David / the single Admin account.
- **Out of scope (still):** full card payments, payroll, bulk Dropbox/email migration, automated legal advice, employee self-login fill-forms.

---

## Still open (short list to send David)

1. **Email “from” display name** — Visible From name next to the SMTP from-address (David prefers `case@dmhrgroup.com`): **“DM.HR Group”**, **“DM.HR Cases”**, or a person’s name?  
   *(Suggested default: DM.HR Group — address stays configurable in SMTP Settings.)*  
   **Answer:** _______________________________________________

2. **Rough go-live month** (optional)  
   **Answer:** _______________________________________________

3. **Confirm out of scope** — Still OK that we are **not** building: full card payments, payroll, Dropbox migration, auto legal advice, employee login?  
   **Answer:** _______________________________________________

---

## Long bank (remaining / optional later)

### B. Branding & content
- *(Logo/UI decided. Remaining: From display name — on short list.)*
- Approved email wording edits after templates ship

### H. Onboarding
- **Six-stage journey approved** — build functional UX (see Onboarding journey). Expandable free-form checklist items later if needed.

### Documents — Firm Library + My Onboarding
- **Firm Library** + default transfer into client **My Onboarding** for the one-time pack — **built** with functional onboarding (Admin Firm Library + Onboarding list/detail + client My Onboarding journey).

### Documents — E-sign Part 4.1
- Field-on-PDF sheet UX locked under **E-signature**. HTML mock had no real signing — portal e-sign is the functional implementation.

### I. Notifications
- From display name *(on short list)*
- Mailbox preference noted: `case@dmhrgroup.com` via generic SMTP

### J. Security
- 2FA — later unless requested
- Fine-grained retention rules — later (current: keep until David deletes)

### K. Out of scope confirm
- *(on short list)*

### L. Launch
- Go-live month *(on short list)*
- Rank priority already set as recommended default

---

## Note for build chat

**UX:** Copy **HTML prototype user-flow structure / IA**; render with **Apple-like** components (not navy/gold). Make journeys **functional**.

**Onboarding:** Six-stage new-client journey. Pack files land in client **My Onboarding** (not My Documents). Firm Library → copy/send into My Onboarding. Sign via **Signatures** / Part 4.1. Admin Complete = full DM.HR client. Existing clients skip.

Assume also: **multi-user (admin + company)**, **invite + temp password**, **portal open when company added**, **generic SMTP Settings**, **6 operational folders + My Onboarding**, **unlimited storage + keep versions**, **Firm Library with onboarding**, **e-sign Part 4.1 now / 4.2 after users**, **case statuses/categories as listed**, **free client replies**, **bidirectional notify**, **Admin-only private notes**, **employees both-edit / no NI**, **payments = paste links**, **audit log + basic export**, **2FA later**.

David’s direct answers (2026-10-30) are authoritative for product rules where not superseded; HTML is authoritative for **journey structure**; **My Onboarding folder** is the locked receive area for the one-time pack.

---

## Change log

| Date | What changed |
|------|----------------|
| 2026-10-29 | Created file. Locked payments, e-sign, users, invite, onboarding access, files, Private Space, case statuses/categories, employees, hosting. |
| 2026-10-30 | Locked M365/SMTP Settings, one-by-one clients, case fields/replies/alerts, folders, unlimited storage, versioning, employee both-edit, Admin-only onboarding Complete, folders-now/checklist-later, e-sign statuses, Admin-only notes, keep-until-deleted, branding from dmhrgroup.com + Apple-like UI / 21st.dev, recommended GDPR/go-live defaults. Short list reduced to From name, go-live month, out-of-scope confirm. |
| 2026-10-30 | David direct: Outlook preference + `case@dmhrgroup.com` as default (not hard-coded); free client replies (no request gate); remove NI; unlimited; keep until he deletes; fields/folders/both-edit confirmed. Reconciled: keep provider-agnostic SMTP Settings. |
| 2026-10-30 | Locked **DMHR Firm Library** as planned later work: Admin firm templates/staging + controlled copy/send into client folders (not Admin personal/Private Space). Added to go-live order step 6. |
| 2026-10-30 | Part 4 built: onboarding status UI, in-portal e-sign (Level A), profile signature PNG, real SMTP Settings + mail send when configured. |
| 2026-10-31 | Locked **e-sign target UX (Part 4.1):** document-based; Documents start; side sheet + drag signature boxes; Mark Ready → send → client fill (agree/name/draw/saved PNG); Reviewed or revision; Signatures nav = queue only; no DocuSign; interim Part 4 ceremony superseded when 4.1 ships. |
| 2026-10-31 | Part 4.1 implemented: `SignatureField` + statuses, EsignSheet + pdf.js, Documents Request signature, queue pages, revision API. |
| 2026-10-31 | On **Reviewed**: publish stamped signed PDF into same Documents folder as a new file (keep unsigned); name includes Signed + signer + date. |
| 2026-10-31 | E-sign remediation: client cannot see drafts; revision → `revision_requested` (immediate re-sign); stamp fail-hard; one active request per source doc; PDF-only Request signature; Active/Completed queue filter. |
| 2026-10-31 | Profile signatures: multi PNG (max 5), draw + upload, X+confirm delete, default picker in e-sign sheet. |
| 2026-10-31 | Client sign UX: Draw \| Saved \| Type toggles per box; drop I agree; audit name + optional profile save; typed ink can be name/initials. |
| 2026-10-31 | **UX locked:** HTML prototype = structure/IA/journeys (functional). Apple-like visuals. Onboarding six-stage journey in scope (was “folders only”). E-sign = Part 4.1 (not in mock). No multi-user from HTML. |
| 2026-10-31 | **Re-locked multi-user:** Admin + Company Users by email; User Management before E-sign 4.2 (assignee + CC + field types). Dropped 1-login-per-company. |
| 2026-10-31 | **E-sign Part 4.2:** field types (signature/initials/text/date/name); per-field assignee; CC notify-only; Finish my part; stamp when all required done; queue waiting-on. |
| 2026-10-31 | **E-sign DocuSign-lite UX:** recipients + field palette + selected-field inspector; stage chip; queue Prepare/Send/Sign/Review + Needs you. |
| 2026-10-31 | **Mark Ready → Finish my part:** fill unlocked at `ready_for_send` for matching assignee; fields frozen; Send still for others; reopen clears early ink. |
| 2026-10-31 | **E-sign notify hold:** no re-ping on each Finish my part; Send skips already-done assignees; Mark complete notifies clients only (correct href). |
| 2026-10-31 | **My Onboarding folder locked:** one-time pack (Terms/welcome/compliance to sign) arrives in client **My Onboarding**; Firm Library transfers there by default; Signatures = ceremony; Admin Complete = full DM.HR client. Six operational folders stay for ongoing docs. |
| 2026-10-31 | **Functional onboarding shipped:** Firm Library + Onboarding runs (welcome email, dynamic pack issue → My Onboarding, e-sign sync, DD/payment links, gated Complete); create-org Needs vs Already onboarded; client journey matches HTML IA. |
| 2026-10-31 | **Firm Library template fields:** place boxes once with Client/Admin roles; issue pack auto-clones layout, assigns primary client + issuing admin, Mark Ready + Send. |
| 2026-10-31 | **Firm Library Admin ink:** sign Admin boxes once on template (Draw/Saved/Type); issue pack auto-applies that ink so Admin does not re-sign every client. |
| 2026-11-01 | **Shared portal shell (UI phase):** compact Apple-like chrome; lucide icons + short labels; icon notify/account; mobile drawer; Admin/Client same theme; HTML IA for nav. |
| 2026-11-01 | **Shell v2:** icon rail (hover expand + pin); top breadcrumbs page map; light/dark theme (`data-theme`) with blue highlights; refs 21st andrewlu0 rail + arunjdass mature header. |
| 2026-11-01 | **Shell polish:** portal-wide translucent/blur scrollbar (blue hover highlight); delayed hover-open rail (~160ms in / ~220ms out) + cubic expand; nav tab hover motion; pin + avatar foot stacked cleanly (no overlap). |
| 2026-11-01 | **IA fix:** `/admin` = real Overview dashboard; organisations list/add moved to `/admin/organisations`; sidebar separator headings (Clients / Workspace / System); client `/portal` Overview hub. |
| 2026-11-01 | **Buttons + search:** `btn-primary` = brand blue + white text (both themes); `btn-secondary` = theme surface + blue accent (no hardcoded light gray). Shared `PortalSearch` in shell header (⌘/Ctrl+K palette) reusable as `mode="inline"` in section filters. |
| 2026-11-01 | **Portal section standards locked:** list/detail/CRUD-where-needed, eye preview, download, badges, empty states, confirms, hub deep-links — apply section-by-section. Orgs = directory + profile hub (mock structure). |
| 2026-11-01 | **Organisations hub shipped:** directory table + filters + Open profile; `/admin/organisations/[id]` profile (edit, metrics, recent docs/cases); GET/PATCH org APIs; shared `FilePreviewSheet` + Eye on Documents. |
| 2026-11-01 | **Org rebuild:** Add client modal; page-local CTAs (not shell actions); regulatoryContext; Start≠issue pack clarified; table + profile polish. |
| 2026-11-01 | **Org form UX:** compact density; ChoiceToggle for binary fields; real selects (mock lists); Other→specify; no datalist. |
| 2026-11-01 | **Access email:** auto-send invite/temp-password via SMTP on org/user create + resend; copyable credentials banner on profile. |
| 2026-11-01 | **SMTP Settings UX:** Mitiesoft-style form; test-to field; Test form vs Test saved; verify+send with clearer errors. |
| 2026-11-01 | **Portal toasts:** shared `useToast` success/error/info; wired Settings + Organisations create/edit. |
| 2026-11-01 | **Org profile Resend invite:** primary client login; SMTP + credentials banner + toast. |
| 2026-11-01 | **Org directory sleek table:** dense rows, onboarding progress, status pills, ⋮ menu (Open/Edit/Resend/Deactivate). |
| 2026-11-01 | **Invite vs reset:** Resend invite only before password set; after set → Send password reset (confirm + reset email). |
| 2026-11-01 | **Org directory polish:** separate Regulatory column; status/type/context filters; ⋮ menu portals + flips up on last rows. |
| 2026-11-02 | **Client profile hub redesign:** compact header (icon back, org title, ⋮ + onboarding CTA); icon identity meta; metric tiles; scrollable docs/cases panels; compact company users; `.profile-hub-*` + `ProfileActivityPanel`. |
| 2026-11-02 | **Status colours:** Active = green, Inactive = red (table pills + `StatusLiquidToggle` from 21st liquid-toggle). Binary non-status fields still use `ChoiceToggle`. |
| 2026-11-02 | **Documents hub polish:** compact org toolbar; dense folder/file rows; Eye + ⋮ CRUD; in-folder search + type filter; toasts on upload/delete. |
| 2026-11-02 | **Signed doc rows:** Signed badge on published `— Signed —` copies; hide Request signature on those files. |
| 2026-11-02 | **Document.isSignedCopy:** DB flag + `signatureRequestId` on publish; API + UI prefer flag; title heuristic fallback + backfill. |
| 2026-11-02 | **Documents Versions UI removed:** no ⋮ Versions / history panel; backend version rows remain for storage only. |
| 2026-11-02 | **Document rename:** PATCH title for unsigned docs; signed copies blocked in API + UI. |
| 2026-11-02 | **Documents upload UX:** 21st-inspired dropzone + Select files; multi-upload; icon row actions; sort + multi-select download/delete. |
| 2026-11-02 | **Portal icon tooltips:** shared `IconButton` + `.ui-tooltip`; Documents, shell, profile, sheets, ⋮ trigger. |
| 2026-11-02 | **Uploads PDF only:** remove Word from default/allowed types so upload matches e-sign and avoids misleading UX. |
| 2026-11-02 | **PortalSelect:** replace native dropdown menus portal-wide (company pickers, filters, forms, e-sign/firm library). |
| 2026-11-02 | **Docs polish:** rename dialog (not prompt); drop All/PDF type filter; Decisions icon-Rename wording. |
| 2026-11-02 | **PortalMultiSelect:** e-sign CC uses designed multi picker; same `userIds` API. |
| 2026-11-02 | **Skeleton loading:** shared `Skeleton` / `TableSkeleton` / `ListSkeleton` / `PanelSkeleton` / `MetricSkeleton`; wired on Overview, Orgs, Docs, profile, cases, employees, signatures, users. |
| 2026-11-02 | **Employees rebuild:** `ref` + `workEmail` DB; directory + modal + record hub (Admin + Client); related cases; soft deactivate; delete blocked if cases. |
| 2026-11-02 | **Employees density:** reuse Orgs directory/hub chrome (avatar, toolbar, ⋮, cases col, icon meta). |
| 2026-11-02 | **Button tokens:** soft-rect 10px radius portal-wide; drop capsule pills on `.btn` (status pills unchanged). |
| 2026-11-02 | **Cases rebuild:** overview fields (`peopleInvolved`, `investigation`, `outcome`); Admin POST create + notify clients; Case register + KPI + `CaseFormDialog`; Admin/Client hubs (overview, files Eye, timeline, composer). |
| 2026-11-02 | **Cases density polish:** hub sticky aside + collapsed empty fields; compact timeline/composer; toast z-index. |
| 2026-11-02 | **Cases KPIs:** moved outside register panel; Overview `metric-card` row with icons/hints + filter active state. |
| 2026-11-02 | **Upload chrome:** `DocsDropzone` portal-wide (Cases, Firm Library, profile PNG) — no native Choose Files UI. |
| 2026-11-02 | **Cases category Other + specify** (`categoryOther`); employee optional; seed **General Advice**. |
| 2026-11-02 | **Cases Admin hub cleanup:** dedupe meta; linked org/employee; quieter system timeline; stable toast methods; aside diet. |
| 2026-11-02 | **Cases correspondence timeline:** shared `CaseTimeline` (day groups, relative time, actor + type pills); Admin + Client. |
| 2026-11-02 | **Cases hub panel caps:** overview/files/timeline grow-then-scroll; timeline newest-first; composer uncapped. |
| 2026-11-02 | **Case attachment delete:** Admin any file; Client own uploads only; confirm + remove storage. |
| 2026-11-02 | **Portal confirms:** shared `useConfirm` dialog; remove all native `window.confirm` / alert. |
| 2026-11-02 | **File download harden:** `FilePreviewSheet` keeps PDF blob for Download; shared `triggerBlobDownload` (delayed revoke) portal-wide. |
| 2026-11-02 | **Cases audit fixes:** filter private attachments for clients; aside “Latest private note”; client hub chrome + toast deps. |
| 2026-11-03 | **Employees audit fixes:** form dialog loop harden; hub `?employee=` deep links + Create case; Delete gated; Edit dedupe; notes empty state; toast deps. |
| 2026-11-03 | **Documents audit fixes:** bulk delete `ok` shadow; same-name upload toast + no signed versioning; Admin `?folder=`; preferred folder URL sync; cleanup. |
| 2026-11-03 | **Organisations audit fixes:** Add dialog reset harden; `?edit=1` clear; deactivate confirm; open cases `?open=1`; toast/loading polish. |
| 2026-11-03 | **Cases register Edit:** Admin + Client ⋮ Edit → hub `?edit=1` (overview dialog). |
| 2026-11-03 | **Onboarding chrome:** list KPIs/table/Start dialog; detail hub + Complete confirm; client stage polish; tighter `journeyStages`. |
| 2026-11-03 | **Onboarding pack UX + journey roles:** Pack Preview + signed-review hint; Mark complete → My Onboarding link; Firm Library `journeyRole` (terms/welcome/compliance/other) snapshotted on issue; checklist uses role. |
| 2026-11-03 | **E-sign ink reliability:** Admin pack Preview uses org-scoped document download; stamp fails loud on bad pages / missing values; sheet keeps overlays until stamped PDF loads (fallback to source); pack Admin ink matched by geometry/role not sort index. |
| 2026-11-03 | **Firm Library hub:** two-room landing (Onboarding pack + Firm staging stub); pack templates moved to `/admin/firm-library/onboarding` with denser UI + Eye preview; APIs unchanged. |
| 2026-11-03 | **Firm staging (Room 2):** separate `firm_staging_*` tables; six vault folders; upload + Eye/rename/delete; copy-to-client into six Documents folders; 21st-adapted folder tiles + DocsDropzone; hub Soon removed. |
| 2026-11-03 | **Firm staging multi:** multi PDF upload; checkbox select bar (download / send / remove); bulk `POST /admin/firm-staging/copy-to-client` with `fileIds` (one org + folder). |
| 2026-11-03 | **Firm staging custom folders:** vault folder `key` is string + `isSystem`; New folder API; horizontal folder strip scroll; send still targets six client folders only. |
| 2026-11-03 | **Signatures chrome:** Admin/Client queue KPIs + directory table; compact profile ink panel + toasts; sheet ceremony unchanged. |
| 2026-11-03 | **Users chrome:** Admin/Client directories + `UserFormDialog`; credentials banner; invite/reset; disable confirm; org hub `?org=`. |
| 2026-11-03 | **Users polish:** Employees-style create footer + auth hint; table ⋮-only (no Edit / no duplicate access button). |
| 2026-11-03 | **Notifications chrome:** activity feed rows (icons/kind/relative time); Unread/All; scroll; shared Admin+Client panel. |
| 2026-11-03 | **Documents upload notify:** bidirectional on plain upload / firm-staging copy; silent for signed publish + onboarding issue pack. |
| 2026-11-03 | **Notifications polish:** compact Show segment + icon View/Mark-read actions. |
| 2026-11-03 | **Settings plan locked:** Admin tabs (templates/smtp/storage/categories/account); Client Phase B; template keys listed; Phase A = Admin tab chrome + Account. |
| 2026-11-03 | **Settings Phase B:** Client Settings + notification_preferences + emailGroup on notifyUsers. |
| 2026-11-03 | **Settings Phase C:** email_templates seed + Admin editor + wire all product mail. |
| 2026-11-03 | **Email templates ops:** View / Edit / Reset / Deactivate / Send test (sample tokens); no system Delete. |
| 2026-11-03 | **Settings backlog locked:** polish 1–4 (categories UI, storage PDF lock, Account→ink link, Admin notify prefs) + Phase D optional list; do when asked. |
| 2026-11-04 | **Theme separation:** cooler light bg + white panels; dark layered charcoal; blue content accents. |
| 2026-11-04 | **Brand sidebar:** fixed navy rail (+ drawer) both themes; soft navy gradient + inset highlight; soft slate/white nav type; blue left bar on active. |
| 2026-11-04 | **Top bar:** same navy family as rail (both themes); light→dark L→R; light type + translucent search. |
| 2026-11-04 | **Theme polish A–C:** banners, --ink, chrome joint, e-sign dark leftovers, progress/status chips; drop --shell-bg. |
| 2026-11-04 | **Sidebar logo:** 40×40 centered white badge; collapses centered with icon column. |
| 2026-11-04 | **Panel scroll hug:** shared fit-content list scrollers portal-wide; drop settings min-height empty band. |
| 2026-11-06 | **Onboarding Phase A:** Send welcome pack (issue then email); pack item status pills Admin+Client. |
| 2026-11-06 | **Onboarding Phase B:** 4-stage journey (Welcome pack · DD · Payment · Complete); checklist ignores journeyRole splits; Complete gate copy aligned. |
| 2026-11-06 | **Onboarding Phase C:** Firm Library removes Onboarding stage dropdown/pills/row selects; new templates default `other`; issue-pack checkboxes drop role labels; hub copy = Welcome pack templates. |
| 2026-11-06 | **Firm Library rename:** Onboarding pack templates use `DocsRenameDialog` + Pencil (same as Firm staging); PATCH title only — pack issue list stays checkbox-only. |
| 2026-11-06 | **Overview D1–D3:** Admin + Client action dashboards — icon KPIs, cases attention, activity feed, onboarding progress bars, quick actions; no charts. |
| 2026-11-06 | **Auth UI split:** `AuthShell` brand panel + form; password eye toggle; login / set-password / change-password; hero `/auth/dmhr-auth-hero.jpg`; no public register. |
| 2026-11-20 | **Email DM.HR autolink fix (Phase 1):** Outbound copy uses DMHR/DMHR Group; `sanitizeDmHrForEmail` on send/render; boot migrates `email_templates` + cached welcome fields. |
| 2026-11-21 | **Directory bulk:** Users disable/enable; Employees deactivate/activate/delete; Cases close/delete-closed. |
| 2026-11-21 | **Uploads widen:** Documents + Firm Library + cases accept PDF/Word/images; e-sign remains PDF-only. |
| 2026-11-21 | **Phase 2 WP5+WP6:** Bulk resend pending invites; case attachments PDF+Word+images. |
| 2026-11-21 | **Phase 2 S2:** Org hard delete (inactive + typed confirm) + directory bulk activate/deactivate/delete. |
| 2026-11-21 | **Archive + 30-day purge:** Orgs/Employees/Cases use `archivedAt` (not Users — keep Disable/Enable). Default lists exclude archived; Admin **Show archived** + Archive/Restore (bulk + ⋮ + hubs). Deactivate/close ≠ archive. Daily purge + `POST /admin/maintenance/purge-archives`; org archived view can **Delete now** (typed confirm). Employee purge skips linked cases. |
| 2026-12-07 | **Cases archive hard delete:** Same as orgs — Admin Cases **Show archived** → row ⋮ **Delete now** + bulk **Delete now**. Typed confirm (case ref single / `DELETE` bulk). API: `DELETE /admin/cases/:id` (`confirmRef`, must be archived) + bulk `action=delete` (`confirmPhrase`). Removes case + messages/attachments cascade + storage files; audit `case.purge` retained. Active list stays Archive-only. |
| 2026-12-07 | **Cases archive lock:** Archived cases are frozen — API rejects edit/status/message/attachment delete (`CASE_ARCHIVED`); Admin case hub is read-only (Restore only). Open-case counts exclude archived. Hard delete still removes everywhere. |
| 2026-12-08 | **Client archived read-only:** Clients may **Show archived** on Cases — list/open/download own-org archived cases only (read-only). Writes return **403 `CASE_ARCHIVED`**. Cross-org stays 404. Audit `case.archived_view` + download meta. No client Restore/Delete. Documents page unchanged (folder docs ≠ case files). |
| 2026-12-08 | **Archive auto-purge OFF (Dave):** Soft-archive timed purge for orgs/employees/cases disabled by default (`CASE_ARCHIVE_PURGE_ENABLED=false`). Archives kept until admin **Delete now** (single/bulk, typed confirm). Job code retained; set env `true` to re-enable. `CASE_ARCHIVE_PURGE_DAYS` kept unused while off. Audit retention (`AUDIT_RETENTION_DAYS`) unchanged. |
| 2026-12-07 | **Employees archive hard delete:** Same as orgs/cases — Show archived → ⋮ **Delete now** + bulk **Delete now** (+ hub when archived). Typed confirm (employee name / `DELETE`). Must be archived; blocked if linked cases (`HAS_CASES`). API: `DELETE /admin/employees/:id` (`confirmName`) + bulk `action=delete`. Audit `employee.purge`. |
| 2026-11-20 | **Phase 2 S1:** HTML access emails (CTA button) + template editor/API guard against `DM.HR`. |
| 2026-11-19 | **Cases mailbox Phase 1:** client-visible case activity always CC `casesNotifyEmail` (case@). |
| 2026-11-19 | **Org CC Phase 2:** `Organisation.notifyEmails`; Add/Edit “Also notify (CC)”; client-facing case/doc/onboarding/e-sign mail = login users + CC (no login for CC). |
| 2026-11-19 | **Org CC alert emails:** `cc_alert` template + `notifyOrgCcAlert`; CC get FYI only (no portal link); login clients keep actionable mail. |

