"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Briefcase, CheckCircle2, Clock3, Eye, Inbox, Pencil } from "lucide-react";
import { AppShell } from "../../../components/AppShell";
import { CaseFormDialog } from "../../../components/CaseFormDialog";
import { PortalSearch } from "../../../components/PortalSearch";
import { PortalSelect } from "../../../components/PortalSelect";
import { RowActionsMenu } from "../../../components/RowActionsMenu";
import { ShowArchivedToggle } from "../../../components/ShowArchivedToggle";
import { MetricSkeleton, TableSkeleton } from "../../../components/Skeleton";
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
import { clientNav } from "../../../lib/nav";

function ClientCasesInner() {
  const router = useRouter();
  const search = useSearchParams();
  const { error: toastError } = useToast();
  const employeeFromUrl = search.get("employee") || "";
  const createFromUrl = search.get("create") === "1";
  const archivedFromUrl = search.get("archived") === "1";

  const [user, setUser] = useState<PublicUser | null>(null);
  const [categories, setCategories] = useState<CaseCategory[]>([]);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [kpiCases, setKpiCases] = useState<CaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [kpi, setKpi] = useState<CaseKpiKey>("all");
  const [dialogOpen, setDialogOpen] = useState(createFromUrl);
  const [showArchived, setShowArchived] = useState(archivedFromUrl);

  const load = useCallback(async () => {
    setLoading(true);
    const token = getToken();
    const qs = showArchived ? "?archived=1" : "";
    const [listResult, activeResult] = await Promise.all([
      apiFetch<{ cases: CaseRow[] }>(`/client/cases${qs}`, { token }),
      showArchived
        ? apiFetch<{ cases: CaseRow[] }>("/client/cases", { token })
        : Promise.resolve(null),
    ]);
    if (listResult.success) {
      setCases(listResult.data.cases);
      setError("");
      if (!showArchived) {
        setKpiCases(listResult.data.cases);
      }
    } else {
      setError(listResult.error.message);
      toastError(listResult.error.message);
    }
    if (showArchived && activeResult?.success) {
      setKpiCases(activeResult.data.cases);
    }
    setLoading(false);
  }, [showArchived, toastError]);

  useEffect(() => {
    const token = getToken();
    const stored = getStoredUser();
    if (!token || !stored || stored.role !== "client") {
      router.replace(stored ? homeForUser(stored) : "/login");
      return;
    }
    setUser(stored);
    (async () => {
      const catsRes = await apiFetch<{ categories: CaseCategory[] }>(
        "/client/case-categories",
        { token }
      );
      if (catsRes.success) setCategories(catsRes.data.categories);
    })();
  }, [router]);

  useEffect(() => {
    if (!user) return;
    load();
  }, [user, load]);

  useEffect(() => {
    if (createFromUrl && !showArchived) setDialogOpen(true);
  }, [createFromUrl, showArchived]);

  useEffect(() => {
    setShowArchived(archivedFromUrl);
  }, [archivedFromUrl]);

  const kpiCounts = useMemo(() => countCasesByKpi(kpiCases), [kpiCases]);

  const filtered = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return cases.filter((c) => {
      if (employeeFromUrl) {
        const empId = c.employeeId || c.employee?.id || "";
        if (empId !== employeeFromUrl) return false;
      }
      if (!showArchived && !caseMatchesKpi(c.status, kpi)) return false;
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
        c.employee?.name,
        statusLabel(c.status),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [
    cases,
    filter,
    kpi,
    statusFilter,
    categoryFilter,
    employeeFromUrl,
    showArchived,
  ]);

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
      hint: "Your organisation’s cases",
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
    <AppShell user={user} nav={clientNav} title="Employment cases">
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
                !showArchived && kpi === key ? " is-active" : ""
              }`}
              onClick={() => {
                if (showArchived) {
                  setShowArchived(false);
                  router.replace("/portal/cases");
                }
                setKpi(key);
              }}
              aria-pressed={!showArchived && kpi === key}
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
              onChange={(next) => {
                setShowArchived(next);
                router.replace(next ? "/portal/cases?archived=1" : "/portal/cases");
              }}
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
          <p className="lead archive-hint" role="status">
            Archived cases are read-only. Contact DM.HR if a case needs to be reopened.
          </p>
        ) : null}

        <div className="org-toolbar org-directory-toolbar">
          <div className="org-toolbar-search">
            <PortalSearch
              mode="inline"
              nav={clientNav}
              role="client"
              value={filter}
              onQueryChange={setFilter}
              placeholder="Search reference or title…"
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
              { value: "submitted", label: "Submitted" },
              { value: "allocated", label: "Allocated" },
              { value: "in_progress", label: "In progress" },
              { value: "information_required", label: "Information required" },
              { value: "final_stages", label: "Final stages" },
              { value: "closed", label: "Closed" },
            ]}
            onChange={setStatusFilter}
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
          <TableSkeleton rows={6} cols={5} />
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <p>
              {showArchived
                ? "No archived cases."
                : "No cases match these filters."}
            </p>
            {!showArchived ? (
              <>
                <p className="lead">Submit a case to start a conversation with DM.HR Group.</p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setDialogOpen(true)}
                >
                  + Create case
                </button>
              </>
            ) : null}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table org-table">
              <thead>
                <tr>
                  <th>Case reference</th>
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
                    <td>
                      <div>
                        <Link href={`/portal/cases/${c.id}`} className="primary-cell">
                          {c.ref}
                        </Link>
                        <span className="secondary-cell">
                          {categoryDisplayName(c.category, c.categoryOther)}
                        </span>
                      </div>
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
                      {showArchived || c.archivedAt ? (
                        <span className="status-pill status-pill-muted">Archived</span>
                      ) : (
                        <span className={`status-pill status-pill-${caseBadgeTone(c.status)}`}>
                          {statusLabel(c.status)}
                        </span>
                      )}
                    </td>
                    <td className="org-table-actions-col">
                      <RowActionsMenu
                        label={`Actions for ${c.ref}`}
                        items={[
                          {
                            id: "view",
                            label: "View case",
                            icon: <Eye size={14} strokeWidth={1.75} />,
                            onSelect: () => router.push(`/portal/cases/${c.id}`),
                          },
                          ...(!showArchived && !c.archivedAt
                            ? [
                                {
                                  id: "edit",
                                  label: "Edit",
                                  icon: <Pencil size={14} strokeWidth={1.75} />,
                                  onSelect: () =>
                                    router.push(`/portal/cases/${c.id}?edit=1`),
                                },
                              ]
                            : []),
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CaseFormDialog
        open={dialogOpen}
        mode="create"
        role="client"
        categories={categories}
        initialEmployeeId={employeeFromUrl}
        onClose={() => setDialogOpen(false)}
        onSaved={(created) => {
          setDialogOpen(false);
          router.push(`/portal/cases/${created.id}`);
        }}
      />
    </AppShell>
  );
}

export default function ClientCasesPage() {
  return (
    <Suspense fallback={<main className="auth-shell">Loading…</main>}>
      <ClientCasesInner />
    </Suspense>
  );
}
