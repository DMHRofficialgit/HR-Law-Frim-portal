"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Ban,
  Briefcase,
  Building2,
  Calendar,
  CircleCheck,
  Layers,
  Mail,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { AppShell } from "../../../../components/AppShell";
import { EmployeeFormDialog } from "../../../../components/EmployeeFormDialog";
import { IconButton } from "../../../../components/IconButton";
import { OrgDeleteDialog } from "../../../../components/OrgDeleteDialog";
import {
  ProfileActivityPanel,
  type ProfileActivityRow,
} from "../../../../components/ProfileActivityPanel";
import { PanelSkeleton } from "../../../../components/Skeleton";
import { RowActionsMenu } from "../../../../components/RowActionsMenu";
import { useConfirm } from "../../../../context/ConfirmContext";
import { useToast } from "../../../../context/ToastContext";
import { apiFetch, type PublicUser } from "../../../../lib/api";
import { getStoredUser, getToken, homeForUser } from "../../../../lib/auth";
import { caseBadgeTone, statusLabel } from "../../../../lib/cases";
import {
  employeeInitials,
  employeeStatusLabel,
  formatEmployeeStartDate,
  type EmployeeRow,
} from "../../../../lib/employees";
import { adminNav } from "../../../../lib/nav";

function AdminEmployeeDetailInner() {
  const params = useParams();
  const id = String(params.id || "");
  const router = useRouter();
  const { error: toastError, success: toastSuccess } = useToast();
  const { confirm } = useConfirm();

  const [user, setUser] = useState<PublicUser | null>(null);
  const [employee, setEmployee] = useState<EmployeeRow | null>(null);
  const [orgs, setOrgs] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const result = await apiFetch<{ employee: EmployeeRow }>(`/admin/employees/${id}`, {
      token: getToken(),
    });
    if (result.success) {
      setEmployee(result.data.employee);
      setError("");
    } else {
      setError(result.error.message);
      setEmployee(null);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    const token = getToken();
    const stored = getStoredUser();
    if (!token || !stored || stored.role !== "admin") {
      router.replace(stored ? homeForUser(stored) : "/login");
      return;
    }
    setUser(stored);
    load();
    (async () => {
      const orgsRes = await apiFetch<{ organisations: Array<{ id: string; name: string }> }>(
        "/admin/organisations",
        { token }
      );
      if (orgsRes.success) {
        setOrgs(orgsRes.data.organisations.map((o) => ({ id: o.id, name: o.name })));
      }
    })();
  }, [router, load]);

  async function toggleStatus() {
    if (!employee) return;
    const next = employee.status === "active" ? "inactive" : "active";
    const label = next === "inactive" ? "Deactivate" : "Activate";
    const ok = await confirm({
      title: `${label} employee?`,
      description: `${label} ${employee.name}?`,
      confirmLabel: label,
      tone: next === "inactive" ? "danger" : "default",
    });
    if (!ok) return;
    setBusy(true);
    const result = await apiFetch<{ employee: EmployeeRow }>(`/admin/employees/${employee.id}`, {
      method: "PATCH",
      token: getToken(),
      body: JSON.stringify({ status: next }),
    });
    setBusy(false);
    if (!result.success) {
      toastError(result.error.message);
      return;
    }
    toastSuccess(next === "inactive" ? "Employee deactivated" : "Employee activated");
    setEmployee({ ...employee, ...result.data.employee });
  }

  async function archiveEmployee() {
    if (!employee) return;
    const ok = await confirm({
      title: `Archive ${employee.name}?`,
      description:
        "Hidden from active lists. Restore within 30 days or it is permanently removed (if no linked cases).",
      confirmLabel: "Archive",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    const result = await apiFetch<{ employee: EmployeeRow }>(
      `/admin/employees/${employee.id}/archive`,
      { method: "POST", token: getToken() }
    );
    setBusy(false);
    if (!result.success) {
      toastError(result.error.message);
      return;
    }
    toastSuccess("Employee archived");
    router.push("/admin/employees?archived=1");
  }

  async function hardDeleteEmployee(confirmName: string) {
    if (!employee) return;
    setDeleteBusy(true);
    try {
      const result = await apiFetch<{ employee: { id: string; name: string } }>(
        `/admin/employees/${employee.id}`,
        {
          method: "DELETE",
          token: getToken(),
          body: JSON.stringify({ confirmName }),
        }
      );
      if (!result.success) {
        toastError(result.error.message);
        return;
      }
      toastSuccess(`${employee.name} permanently deleted.`);
      setDeleteOpen(false);
      router.push("/admin/employees?archived=1");
    } catch {
      toastError("Unable to delete employee.");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function restoreEmployee() {
    if (!employee) return;
    setBusy(true);
    const result = await apiFetch<{ employee: EmployeeRow }>(
      `/admin/employees/${employee.id}/restore`,
      { method: "POST", token: getToken() }
    );
    setBusy(false);
    if (!result.success) {
      toastError(result.error.message);
      return;
    }
    toastSuccess("Employee restored");
    setEmployee({ ...employee, ...result.data.employee });
  }

  const cases = employee?.cases || [];
  const linkedCaseCount = employee?._count?.cases ?? cases.length;
  const openCaseCount = useMemo(
    () => cases.filter((c) => c.status !== "closed").length,
    [cases]
  );

  const casesHref = useMemo(() => {
    if (!employee) return "/admin/cases";
    const params = new URLSearchParams();
    params.set("employee", employee.id);
    if (employee.organisationId) params.set("org", employee.organisationId);
    return `/admin/cases?${params.toString()}`;
  }, [employee]);

  const createCaseHref = useMemo(() => {
    if (!employee) return "/admin/cases?create=1";
    const params = new URLSearchParams();
    params.set("create", "1");
    params.set("employee", employee.id);
    if (employee.organisationId) params.set("org", employee.organisationId);
    return `/admin/cases?${params.toString()}`;
  }, [employee]);

  const caseRows: ProfileActivityRow[] = useMemo(
    () =>
      cases.map((c) => {
        const archived = Boolean(c.archivedAt);
        return {
          id: c.id,
          title: c.ref,
          meta: c.title,
          badge: archived ? "Archived" : statusLabel(c.status),
          badgeTone: archived ? ("muted" as const) : caseBadgeTone(c.status),
          actions: archived ? (
            <IconButton
              label="Archived — restore from Cases → Show archived"
              aria-label={`Case ${c.ref} is archived`}
              disabled
            >
              <Briefcase size={15} strokeWidth={1.75} />
            </IconButton>
          ) : (
            <IconButton
              href={`/admin/cases/${c.id}`}
              label="Open case"
              aria-label={`Open case ${c.ref}`}
            >
              <Briefcase size={15} strokeWidth={1.75} />
            </IconButton>
          ),
        };
      }),
    [cases]
  );

  const formatStamp = (value?: string) => {
    if (!value) return "—";
    try {
      return new Date(value).toLocaleDateString();
    } catch {
      return "—";
    }
  };

  if (!user) return null;

  return (
    <AppShell user={user} nav={adminNav} title={employee?.name || "Employee record"}>
      {error ? <div className="error-banner">{error}</div> : null}

      {loading ? (
        <div className="panel">
          <PanelSkeleton lines={6} />
        </div>
      ) : null}

      {employee && !loading ? (
        <>
          <div className="profile-hub-head">
            <div className="profile-hub-head-main">
              <IconButton
                href="/admin/employees"
                label="Back"
                aria-label="Back to employees"
                side="bottom"
              >
                <ArrowLeft size={16} strokeWidth={1.75} />
              </IconButton>
              <div className="profile-hub-titles">
                <h1>{employee.name}</h1>
                <div className="profile-hub-meta">
                  {[employee.ref, employee.organisation?.name].filter(Boolean).join(" · ") || "—"}
                  <span className={`status-pill status-pill-${employee.status}`}>
                    {employeeStatusLabel(employee.status)}
                  </span>
                </div>
              </div>
            </div>
            <div className="profile-hub-actions">
              <Link href={createCaseHref} className="btn btn-secondary btn-sm">
                <Plus size={14} strokeWidth={1.75} aria-hidden />
                Create case
              </Link>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setEditOpen(true)}
              >
                Edit record
              </button>
              <RowActionsMenu
                label={`Actions for ${employee.name}`}
                items={[
                  {
                    id: "client",
                    label: "Open client",
                    icon: <Building2 size={14} strokeWidth={1.75} />,
                    disabled: !employee.organisationId,
                    onSelect: () =>
                      router.push(`/admin/organisations/${employee.organisationId}`),
                  },
                  {
                    id: "directory",
                    label: "Employees for client",
                    icon: <Users size={14} strokeWidth={1.75} />,
                    disabled: !employee.organisationId,
                    onSelect: () =>
                      router.push(
                        `/admin/employees?org=${encodeURIComponent(employee.organisationId)}`
                      ),
                  },
                  ...(employee.archivedAt
                    ? [
                        {
                          id: "restore",
                          label: "Restore",
                          icon: <ArchiveRestore size={14} strokeWidth={1.75} />,
                          separatorBefore: true,
                          disabled: busy,
                          onSelect: () => void restoreEmployee(),
                        },
                        {
                          id: "delete",
                          label:
                            linkedCaseCount > 0
                              ? "Delete now (has cases)"
                              : "Delete now",
                          icon: <Trash2 size={14} strokeWidth={1.75} />,
                          tone: "danger" as const,
                          disabled: busy || deleteBusy || linkedCaseCount > 0,
                          title:
                            linkedCaseCount > 0
                              ? "Cannot delete while linked to cases — restore only, or remove case links first"
                              : "Permanently delete this archived employee",
                          onSelect: () => setDeleteOpen(true),
                        },
                      ]
                    : [
                        {
                          id: "toggle",
                          label:
                            employee.status === "active" ? "Deactivate" : "Activate",
                          icon:
                            employee.status === "active" ? (
                              <Ban size={14} strokeWidth={1.75} />
                            ) : (
                              <CircleCheck size={14} strokeWidth={1.75} />
                            ),
                          tone:
                            employee.status === "active"
                              ? ("danger" as const)
                              : ("default" as const),
                          separatorBefore: true,
                          disabled: busy,
                          onSelect: () => toggleStatus(),
                        },
                        {
                          id: "archive",
                          label: "Archive",
                          icon: <Archive size={14} strokeWidth={1.75} />,
                          tone: "danger" as const,
                          disabled: busy,
                          onSelect: () => void archiveEmployee(),
                        },
                      ]),
                ]}
              />
            </div>
          </div>

          <div className="profile-hub-metrics emp-hub-metrics">
            <Link href={casesHref} className="profile-metric">
              <Briefcase className="profile-metric-icon" size={14} strokeWidth={1.75} aria-hidden />
              <div className="profile-metric-value">{linkedCaseCount}</div>
              <div className="profile-metric-label">Linked cases</div>
            </Link>
            <Link href={casesHref} className="profile-metric">
              <Briefcase className="profile-metric-icon" size={14} strokeWidth={1.75} aria-hidden />
              <div className="profile-metric-value">{openCaseCount}</div>
              <div className="profile-metric-label">Open cases</div>
            </Link>
            {employee.organisation ? (
              <Link
                href={`/admin/organisations/${employee.organisation.id}`}
                className="profile-metric"
              >
                <Building2
                  className="profile-metric-icon"
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden
                />
                <div className="profile-metric-value is-text">{employee.organisation.name}</div>
                <div className="profile-metric-label">Client</div>
              </Link>
            ) : (
              <div className="profile-metric">
                <Building2
                  className="profile-metric-icon"
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden
                />
                <div className="profile-metric-value is-text">—</div>
                <div className="profile-metric-label">Client</div>
              </div>
            )}
          </div>

          <div className="emp-hub-grid">
            <section className="panel profile-hub-hero">
              <div className="profile-row">
                <div className="profile-avatar" aria-hidden>
                  {employeeInitials(employee.name)}
                </div>
                <div className="profile-hero-main">
                  <div className="profile-meta-grid">
                    <div className="profile-meta-item" title="Client company">
                      <Building2 size={14} strokeWidth={1.75} aria-hidden />
                      <span>
                        {employee.organisation ? (
                          <Link href={`/admin/organisations/${employee.organisation.id}`}>
                            {employee.organisation.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </span>
                    </div>
                    <div className="profile-meta-item" title="Job title">
                      <Briefcase size={14} strokeWidth={1.75} aria-hidden />
                      <span>{employee.jobTitle || "—"}</span>
                    </div>
                    <div className="profile-meta-item" title="Department / service">
                      <Layers size={14} strokeWidth={1.75} aria-hidden />
                      <span>{employee.department || "—"}</span>
                    </div>
                    <div className="profile-meta-item" title="Start date">
                      <Calendar size={14} strokeWidth={1.75} aria-hidden />
                      <span>{formatEmployeeStartDate(employee.startDate)}</span>
                    </div>
                    <div className="profile-meta-item" title="Work email">
                      <Mail size={14} strokeWidth={1.75} aria-hidden />
                      <span>{employee.workEmail || "—"}</span>
                    </div>
                  </div>
                  <p className="emp-hub-record-meta">
                    Updated {formatStamp(employee.updatedAt)}
                    {employee.createdAt ? ` · Created ${formatStamp(employee.createdAt)}` : ""}
                  </p>
                </div>
              </div>
            </section>

            <ProfileActivityPanel
              title={
                caseRows.length
                  ? `Related employment cases · ${caseRows.length}`
                  : "Related employment cases"
              }
              hrefAll={casesHref}
              allLabel="View all cases"
              empty="No linked cases. Cases linked to this employee will appear here."
              rows={caseRows}
            />
          </div>

          <section className="panel emp-hub-notes">
            <div className="emp-hub-notes-head">
              <h2 style={{ margin: 0, fontSize: 14 }}>Notes</h2>
              {!employee.notes ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditOpen(true)}
                >
                  Add notes
                </button>
              ) : null}
            </div>
            {employee.notes ? (
              <p>{employee.notes}</p>
            ) : (
              <p className="lead" style={{ margin: 0 }}>
                No notes yet. Add context for DM.HR when useful.
              </p>
            )}
          </section>

          <EmployeeFormDialog
            open={editOpen}
            mode="edit"
            role="admin"
            orgs={orgs}
            employee={employee}
            onClose={() => setEditOpen(false)}
            onSaved={(updated) => {
              setEmployee((prev) => (prev ? { ...prev, ...updated } : updated));
              void load();
            }}
          />

          <OrgDeleteDialog
            open={deleteOpen}
            mode="single"
            titleName={employee.name}
            expectedConfirm={employee.name}
            confirmFieldLabel="Type the employee name to confirm"
            description={
              <>
                This permanently removes <strong>{employee.name}</strong> now (before the
                30-day auto-purge). Employees with linked cases cannot be deleted. This
                cannot be undone.
              </>
            }
            busy={deleteBusy}
            onClose={() => {
              if (!deleteBusy) setDeleteOpen(false);
            }}
            onConfirm={(typed) => {
              void hardDeleteEmployee(typed);
            }}
          />
        </>
      ) : null}
    </AppShell>
  );
}

export default function AdminEmployeeDetailPage() {
  return (
    <Suspense fallback={<main className="auth-shell">Loading…</main>}>
      <AdminEmployeeDetailInner />
    </Suspense>
  );
}
