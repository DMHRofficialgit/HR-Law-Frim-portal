"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Briefcase,
  CheckCircle2,
  Clock3,
  Eye,
  Inbox,
  Pencil,
  Trash2,
} from "lucide-react";
import { AppShell } from "../../../components/AppShell";
import { CaseFormDialog } from "../../../components/CaseFormDialog";
import { OrgDeleteDialog } from "../../../components/OrgDeleteDialog";
import { PortalSearch } from "../../../components/PortalSearch";
import { PortalSelect } from "../../../components/PortalSelect";
import { RowActionsMenu } from "../../../components/RowActionsMenu";
import { ShowArchivedToggle } from "../../../components/ShowArchivedToggle";
import { MetricSkeleton, TableSkeleton } from "../../../components/Skeleton";
import { useConfirm } from "../../../context/ConfirmContext";
import { useToast } from "../../../context/ToastContext";
import { apiFetch, type PublicUser } from "../../../lib/api";
import { getStoredUser, getToken, homeForUser } from "../../../lib/auth";
import {
  caseBadgeTone,
  caseMatchesKpi,
  categoryDisplayName,
  countCasesByKpi,
  formatCaseDate,
  statusLabel,
  type CaseCategory,
  type CaseKpiKey,
  type CaseRow,
} from "../../../lib/cases";
import { adminNav } from "../../../lib/nav";

type OrgOption = { id: string; name: string };

const BULK_DELETE_PHRASE = "DELETE";

function AdminCasesInner() {
  const router = useRouter();
  const search = useSearchParams();
  const { error: toastError, success: toastSuccess } = useToast();
  const { confirm } = useConfirm();
  const orgFromUrl = search.get("org") || "";
  const employeeFromUrl = search.get("employee") || "";
  const createFromUrl = search.get("create") === "1";
  const openOnlyFromUrl = search.get("open") === "1";
  const archivedFromUrl = search.get("archived") === "1";

  const [user, setUser] = useState<PublicUser | null>(null);
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [categories, setCategories] = useState<CaseCategory[]>([]);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [orgFilter, setOrgFilter] = useState(orgFromUrl);
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [kpi, setKpi] = useState<CaseKpiKey>("all");
  const [dialogOpen, setDialogOpen] = useState(createFromUrl);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [showArchived, setShowArchived] = useState(archivedFromUrl);
  const [deleteTarget, setDeleteTarget] = useState<CaseRow | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (orgFilter) params.set("organisationId", orgFilter);
    if (showArchived) params.set("archived", "1");
    const qs = params.toString() ? `?${params.toString()}` : "";
    const result = await apiFetch<{ cases: CaseRow[] }>(`/admin/cases${qs}`, {
      token: getToken(),
    });
    if (result.success) {
      setCases(result.data.cases);
      setError("");
      setSelectedIds(new Set());
    } else {
      setError(result.error.message);
      toastError(result.error.message);
    }
    setLoading(false);
  }, [orgFilter, showArchived, toastError]);

  useEffect(() => {
    const token = getToken();
    const stored = getStoredUser();
    if (!token || !stored || stored.role !== "admin") {
      router.replace(stored ? homeForUser(stored) : "/login");
      return;
    }
    setUser(stored);
    (async () => {
      const [orgsRes, catsRes] = await Promise.all([
        apiFetch<{ organisations: OrgOption[] }>("/admin/organisations", { token }),
        apiFetch<{ categories: CaseCategory[] }>("/admin/case-categories", { token }),
      ]);
      if (orgsRes.success) {
        setOrgs(orgsRes.data.organisations.map((o) => ({ id: o.id, name: o.name })));
      }
      if (catsRes.success) {
        setCategories(catsRes.data.categories.filter((c) => c.active !== false));
      }
    })();
  }, [router]);

  useEffect(() => {
    if (!user) return;
    load();
  }, [user, load]);

  useEffect(() => {
    if (orgFromUrl) setOrgFilter(orgFromUrl);
  }, [orgFromUrl]);

  useEffect(() => {
    if (createFromUrl) setDialogOpen(true);
  }, [createFromUrl]);

  useEffect(() => {
    setShowArchived(archivedFromUrl);
  }, [archivedFromUrl]);

  const kpiCounts = useMemo(() => countCasesByKpi(cases), [cases]);

  const filtered = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return cases.filter((c) => {
      if (employeeFromUrl) {
        const empId = c.employeeId || c.employee?.id || "";
        if (empId !== employeeFromUrl) return false;
      }
      if (openOnlyFromUrl && c.status === "closed") return false;
      if (!caseMatchesKpi(c.status, kpi)) return false;
      if (statusFilter && c.status !== statusFilter) return false;
      if (categoryFilter) {
        const catId = c.category?.id || c.categoryId || "";
        if (catId !== categoryFilter) return false;
      }
      if (!needle) return true;
      const hay = [
        c.ref,
        c.title,
        categoryDisplayName(c.category, c.categoryOther),
        c.organisation?.name,
        c.employee?.name,
        statusLabel(c.status),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [cases, filter, kpi, statusFilter, categoryFilter, employeeFromUrl, openOnlyFromUrl]);

  const selectedCount = filtered.filter((c) => selectedIds.has(c.id)).length;
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));
  const selectedOpen = filtered.filter(
    (c) => selectedIds.has(c.id) && c.status !== "closed"
  );
  const toggleSelectAllFiltered = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (filtered.every((c) => next.has(c.id))) {
        for (const c of filtered) next.delete(c.id);
      } else {
        for (const c of filtered) next.add(c.id);
      }
      return next;
    });
  }, [filtered]);

  const toggleSelectOne = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  async function archiveOne(c: CaseRow) {
    const ok = await confirm({
      title: `Archive ${c.ref}?`,
      description:
        "Hidden from active lists until restored. Use Delete now to remove permanently with its files.",
      confirmLabel: "Archive",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(c.id);
    const result = await apiFetch<{ case: CaseRow }>(`/admin/cases/${c.id}/archive`, {
      method: "POST",
      token: getToken(),
    });
    setBusyId(null);
    if (!result.success) {
      toastError(result.error.message);
      return;
    }
    toastSuccess("Case archived");
    await load();
  }

  async function restoreOne(c: CaseRow) {
    setBusyId(c.id);
    const result = await apiFetch<{ case: CaseRow }>(`/admin/cases/${c.id}/restore`, {
      method: "POST",
      token: getToken(),
    });
    setBusyId(null);
    if (!result.success) {
      toastError(result.error.message);
      return;
    }
    toastSuccess("Case restored");
    await load();
  }

  async function hardDeleteOne(c: CaseRow, confirmRef: string) {
    setDeleteBusy(true);
    try {
      const result = await apiFetch<{ case: { id: string; ref: string } }>(
        `/admin/cases/${c.id}`,
        {
          method: "DELETE",
          token: getToken(),
          body: JSON.stringify({ confirmRef }),
        }
      );
      if (!result.success) {
        toastError(result.error.message);
        return;
      }
      toastSuccess(`${c.ref} permanently deleted.`);
      setDeleteTarget(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(c.id);
        return next;
      });
      await load();
    } catch {
      toastError("Unable to delete case.");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function runBulkDelete(confirmPhrase: string) {
    const ids = filtered
      .filter((c) => selectedIds.has(c.id) && Boolean(c.archivedAt))
      .map((c) => c.id);
    if (ids.length === 0) {
      toastError("Only archived cases can be permanently deleted.");
      return;
    }
    setDeleteBusy(true);
    try {
      const result = await apiFetch<{
        deleted: Array<{ id: string; ref: string }>;
        failed: Array<{ id: string; message: string }>;
      }>("/admin/cases/bulk", {
        method: "POST",
        token: getToken(),
        body: JSON.stringify({
          action: "delete",
          ids,
          confirmPhrase,
        }),
      });
      if (!result.success) {
        toastError(result.error.message);
        return;
      }
      const deletedCount = result.data.deleted.length;
      const failedCount = result.data.failed.length;
      if (deletedCount > 0) {
        toastSuccess(`Permanently deleted ${deletedCount}.`);
      }
      if (failedCount > 0) {
        toastError(
          result.data.failed[0]?.message ||
            `${failedCount} case(s) could not be deleted.`
        );
      }
      setBulkDeleteOpen(false);
      setSelectedIds(new Set());
      await load();
    } catch {
      toastError("Unable to delete cases.");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function runBulk(action: "close" | "archive" | "restore") {
    const ids =
      action === "close"
        ? selectedOpen.map((c) => c.id)
        : filtered.filter((c) => selectedIds.has(c.id)).map((c) => c.id);
    if (ids.length === 0) return;
    const label =
      action === "close" ? "Close" : action === "archive" ? "Archive" : "Restore";
    const ok = await confirm({
      title: `${label} ${ids.length} case${ids.length === 1 ? "" : "s"}?`,
      description:
        action === "close"
          ? "Selected cases will be marked closed. Clients are notified per case."
          : action === "archive"
            ? "Hidden from active lists until restored. Use Delete now to remove permanently with their files."
            : "Selected cases will return to the active register.",
      confirmLabel: label,
      tone: action === "restore" || action === "close" ? "default" : "danger",
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      const result = await apiFetch<{
        updated: number;
        skipped: number;
        failed: Array<{ id: string; message: string }>;
      }>("/admin/cases/bulk", {
        method: "POST",
        token: getToken(),
        body: JSON.stringify({ action, ids }),
      });
      if (!result.success) {
        toastError(result.error.message);
        return;
      }
      const verb =
        action === "archive" ? "Archived" : action === "restore" ? "Restored" : `${label}d`;
      toastSuccess(
        `${verb} ${result.data.updated}; skipped ${result.data.skipped}; failed ${result.data.failed.length}`
      );
      if (result.data.failed[0]?.message) toastError(result.data.failed[0].message);
      setSelectedIds(new Set());
      await load();
    } catch {
      toastError("Unable to update cases.");
    } finally {
      setBulkBusy(false);
    }
  }

  if (!user) return null;

  const kpiCards: Array<{
    key: CaseKpiKey;
    label: string;
    hint: string;
    icon: typeof Briefcase;
  }> = [
    {
      key: "all",
      label: "All cases",
      hint: "Full case register",
      icon: Briefcase,
    },
    {
      key: "received",
      label: "Received",
      hint: "Submitted, awaiting review",
      icon: Inbox,
    },
    {
      key: "pending",
      label: "Pending",
      hint: "In progress with DM.HR",
      icon: Clock3,
    },
    {
      key: "closed",
      label: "Closed",
      hint: "Completed matters",
      icon: CheckCircle2,
    },
  ];

  return (
    <AppShell user={user} nav={adminNav} title="Employment cases">
      {error ? <div className="error-banner">{error}</div> : null}

      {loading ? (
        <MetricSkeleton count={4} />
      ) : (
        <div className="metrics-row case-metrics-row" role="group" aria-label="Case status summary">
          {kpiCards.map(({ key, label, hint, icon: Icon }) => (
            <button
              key={key}
              type="button"
              className={`metric-card metric-card-link case-metric-card${
                kpi === key ? " is-active" : ""
              }`}
              onClick={() => setKpi(key)}
              aria-pressed={kpi === key}
            >
              <Icon className="case-metric-icon" size={16} strokeWidth={1.75} aria-hidden />
              <div className="metric-value">{kpiCounts[key]}</div>
              <div className="metric-label">{label}</div>
              <p className="metric-hint">{hint}</p>
            </button>
          ))}
        </div>
      )}

      <section className="panel org-directory">
        <div className="org-directory-head">
          <div>
            <h2>Case register</h2>
            <p className="lead">
              {loading ? "…" : `${filtered.length} case${filtered.length === 1 ? "" : "s"}`}
              {!loading && cases.length !== filtered.length ? ` · ${cases.length} total` : ""}
            </p>
          </div>
          <div className="org-directory-head-actions">
            <ShowArchivedToggle
              checked={showArchived}
              onChange={setShowArchived}
              disabled={loading}
            />
            {!showArchived ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setDialogOpen(true)}
              >
                + Create case
              </button>
            ) : null}
          </div>
        </div>

        {showArchived ? (
          <p className="lead archive-hint">
            Archived cases are frozen (no edits or client work) until restored. Use{" "}
            Archived cases are frozen (no edits or client work) until restored. Clients can
            view their archived cases read-only. Use <strong>Restore</strong> to reopen, or{" "}
            <strong>Delete now</strong> to remove them permanently with their files.
          </p>
        ) : null}

        <div className="org-toolbar org-directory-toolbar">
          <div className="org-toolbar-search">
            <PortalSearch
              mode="inline"
              nav={adminNav}
              role="admin"
              value={filter}
              onQueryChange={setFilter}
              placeholder="Search reference, title, client…"
              aria-label="Filter cases"
            />
          </div>
          <PortalSelect
            className="org-filter"
            size="sm"
            aria-label="Filter by status"
            value={statusFilter}
            options={[
              { value: "", label: "All statuses" },
              ...[
                { value: "submitted", label: "Submitted" },
                { value: "allocated", label: "Allocated" },
                { value: "in_progress", label: "In progress" },
                { value: "information_required", label: "Information required" },
                { value: "final_stages", label: "Final stages" },
                { value: "closed", label: "Closed" },
              ],
            ]}
            onChange={setStatusFilter}
          />
          <PortalSelect
            className="org-filter"
            size="sm"
            aria-label="Filter by client"
            value={orgFilter}
            searchable
            options={[
              { value: "", label: "All clients" },
              ...orgs.map((o) => ({ value: o.id, label: o.name })),
            ]}
            onChange={setOrgFilter}
          />
          <PortalSelect
            className="org-filter"
            size="sm"
            aria-label="Filter by category"
            value={categoryFilter}
            options={[
              { value: "", label: "All categories" },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
            onChange={setCategoryFilter}
          />
        </div>

        {loading ? (
          <TableSkeleton rows={7} cols={8} />
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <p>No cases match these filters.</p>
            <p className="lead">Create a case for a client organisation to get started.</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setDialogOpen(true)}
            >
              + Create case
            </button>
          </div>
        ) : (
          <>
            <div className="docs-select-bar">
              <label className="docs-select-all">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAllFiltered}
                  aria-label="Select all visible cases"
                />
                <span>
                  {selectedCount}/{filtered.length} selected
                </span>
              </label>
              <div className="docs-select-actions">
                {!showArchived ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={selectedOpen.length === 0 || bulkBusy}
                      onClick={() => void runBulk("close")}
                    >
                      <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden />
                      Close
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm docs-btn-danger"
                      disabled={selectedCount === 0 || bulkBusy}
                      onClick={() => void runBulk("archive")}
                    >
                      <Archive size={14} strokeWidth={1.75} aria-hidden />
                      Archive
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={selectedCount === 0 || bulkBusy}
                      onClick={() => void runBulk("restore")}
                    >
                      <ArchiveRestore size={14} strokeWidth={1.75} aria-hidden />
                      Restore
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm docs-btn-danger"
                      disabled={selectedCount === 0 || bulkBusy || deleteBusy}
                      onClick={() => setBulkDeleteOpen(true)}
                    >
                      <Trash2 size={14} strokeWidth={1.75} aria-hidden />
                      Delete now
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="table-wrap">
              <table className="data-table org-table">
                <thead>
                  <tr>
                    <th className="org-table-check-col">
                      <span className="sr-only">Select</span>
                    </th>
                    <th>Case reference</th>
                    <th>Client</th>
                    <th>Case title</th>
                    <th>Submitted</th>
                    <th>Last updated</th>
                    <th>Status</th>
                    <th className="org-table-actions-col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => (
                    <tr key={c.id}>
                      <td className="org-table-check-col">
                        <label className="docs-row-check">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(c.id)}
                            onChange={() => toggleSelectOne(c.id)}
                            aria-label={`Select ${c.ref}`}
                          />
                        </label>
                      </td>
                      <td>
                        <div>
                          <Link href={`/admin/cases/${c.id}`} className="primary-cell">
                            {c.ref}
                          </Link>
                          <span className="secondary-cell">
                            {categoryDisplayName(c.category, c.categoryOther)}
                          </span>
                        </div>
                      </td>
                      <td>
                        {c.organisation ? (
                          <Link
                            href={`/admin/organisations/${c.organisation.id}`}
                            className="primary-cell"
                          >
                            {c.organisation.name}
                          </Link>
                        ) : (
                          <span className="org-table-muted">—</span>
                        )}
                      </td>
                      <td>
                        <div>
                          <span className="primary-cell">{c.title}</span>
                          <span className="secondary-cell">
                            {c.employee?.name || "No employee linked"}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="org-table-muted">{formatCaseDate(c.createdAt)}</span>
                      </td>
                      <td>
                        <span className="org-table-muted">{formatCaseDate(c.updatedAt)}</span>
                      </td>
                      <td>
                        <span className={`status-pill status-pill-${caseBadgeTone(c.status)}`}>
                          {statusLabel(c.status)}
                        </span>
                      </td>
                      <td className="org-table-actions-col">
                        <RowActionsMenu
                          label={`Actions for ${c.ref}`}
                          items={[
                            {
                              id: "view",
                              label: "View case",
                              icon: <Eye size={14} strokeWidth={1.75} />,
                              onSelect: () => router.push(`/admin/cases/${c.id}`),
                            },
                            {
                              id: "edit",
                              label: "Edit",
                              icon: <Pencil size={14} strokeWidth={1.75} />,
                              onSelect: () =>
                                router.push(`/admin/cases/${c.id}?edit=1`),
                            },
                            ...(showArchived
                              ? [
                                  {
                                    id: "restore",
                                    label: "Restore",
                                    icon: <ArchiveRestore size={14} strokeWidth={1.75} />,
                                    separatorBefore: true,
                                    disabled: busyId === c.id,
                                    onSelect: () => void restoreOne(c),
                                  },
                                  {
                                    id: "delete",
                                    label: "Delete now",
                                    icon: <Trash2 size={14} strokeWidth={1.75} />,
                                    tone: "danger" as const,
                                    disabled: busyId === c.id || deleteBusy,
                                    onSelect: () => setDeleteTarget(c),
                                  },
                                ]
                              : [
                                  {
                                    id: "archive",
                                    label: "Archive",
                                    icon: <Archive size={14} strokeWidth={1.75} />,
                                    tone: "danger" as const,
                                    separatorBefore: true,
                                    disabled: busyId === c.id,
                                    onSelect: () => void archiveOne(c),
                                  },
                                ]),
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <CaseFormDialog
        open={dialogOpen}
        mode="create"
        role="admin"
        orgs={orgs}
        categories={categories}
        initialOrganisationId={orgFilter || orgs[0]?.id || ""}
        initialEmployeeId={employeeFromUrl}
        onClose={() => setDialogOpen(false)}
        onSaved={(created) => {
          setDialogOpen(false);
          router.push(`/admin/cases/${created.id}`);
        }}
      />

      <OrgDeleteDialog
        open={Boolean(deleteTarget)}
        mode="single"
        titleName={deleteTarget?.ref || ""}
        expectedConfirm={deleteTarget?.ref || ""}
        confirmFieldLabel="Type the case reference to confirm"
        description={
          <>
            Permanently delete <strong>{deleteTarget?.ref}</strong> and all its documents?
            This cannot be undone. The client will lose access immediately.
          </>
        }
        busy={deleteBusy}
        onClose={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        onConfirm={(typed) => {
          if (deleteTarget) void hardDeleteOne(deleteTarget, typed);
        }}
      />

      <OrgDeleteDialog
        open={bulkDeleteOpen}
        mode="bulk"
        titleName={`${selectedCount} archived case${selectedCount === 1 ? "" : "s"}`}
        expectedConfirm={BULK_DELETE_PHRASE}
        description={
          <>
            Permanently delete {selectedCount} archived case
            {selectedCount === 1 ? "" : "s"} and all their documents? Type{" "}
            <strong>DELETE</strong> to confirm. This cannot be undone. Clients lose access
            immediately.
          </>
        }
        busy={deleteBusy}
        onClose={() => {
          if (!deleteBusy) setBulkDeleteOpen(false);
        }}
        onConfirm={(typed) => {
          void runBulkDelete(typed);
        }}
      />
    </AppShell>
  );
}

export default function AdminCasesPage() {
  return (
    <Suspense fallback={<main className="auth-shell">Loading…</main>}>
      <AdminCasesInner />
    </Suspense>
  );
}
