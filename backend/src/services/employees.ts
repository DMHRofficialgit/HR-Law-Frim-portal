import { prisma } from "../lib/prisma";
import { recordAudit } from "./audit";

export type EmployeeInput = {
  name: string;
  ref?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  startDate?: string | null;
  workEmail?: string | null;
  notes?: string | null;
  status?: string;
};

export type EmployeeListFilters = {
  organisationId?: string;
  status?: string;
  q?: string;
  /** When true, only archived; default active (non-archived). */
  archived?: boolean;
};

const employeeInclude = {
  organisation: { select: { id: true, name: true } },
  _count: { select: { cases: true } },
} as const;

const employeeDetailInclude = {
  organisation: { select: { id: true, name: true, ref: true } },
  cases: {
    select: {
      id: true,
      ref: true,
      title: true,
      status: true,
      archivedAt: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: "desc" as const },
    take: 20,
  },
};

async function nextEmployeeRef(organisationId: string): Promise<string> {
  const rows = await prisma.employee.findMany({
    where: { organisationId, ref: { not: null } },
    select: { ref: true },
  });
  let max = 0;
  for (const row of rows) {
    const m = row.ref?.match(/^EMP-(\d+)$/i);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `EMP-${String(max + 1).padStart(4, "0")}`;
}

export async function listEmployees(filters: EmployeeListFilters = {}) {
  const q = filters.q?.trim();
  const showArchived = filters.archived === true;
  return prisma.employee.findMany({
    where: {
      archivedAt: showArchived ? { not: null } : null,
      ...(filters.organisationId ? { organisationId: filters.organisationId } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { ref: { contains: q, mode: "insensitive" } },
              { jobTitle: { contains: q, mode: "insensitive" } },
              { department: { contains: q, mode: "insensitive" } },
              { workEmail: { contains: q, mode: "insensitive" } },
              { organisation: { name: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    include: employeeInclude,
    orderBy: [{ name: "asc" }],
  });
}

export async function getEmployee(organisationId: string, id: string) {
  return prisma.employee.findFirst({
    where: { id, organisationId },
    include: employeeInclude,
  });
}

export async function getEmployeeById(id: string, organisationId?: string) {
  return prisma.employee.findFirst({
    where: {
      id,
      ...(organisationId ? { organisationId } : {}),
    },
    include: employeeDetailInclude,
  });
}

export async function createEmployee(
  organisationId: string,
  userId: string,
  data: EmployeeInput
) {
  const trimmedRef = data.ref?.trim() || "";
  const ref = trimmedRef || (await nextEmployeeRef(organisationId));

  return prisma.employee.create({
    data: {
      organisationId,
      createdById: userId,
      name: data.name.trim(),
      ref,
      jobTitle: data.jobTitle?.trim() || null,
      department: data.department?.trim() || null,
      startDate: data.startDate ? new Date(data.startDate) : null,
      workEmail: data.workEmail?.trim() || null,
      notes: data.notes?.trim() || null,
      status: data.status === "inactive" ? "inactive" : "active",
    },
    include: employeeInclude,
  });
}

export async function updateEmployee(
  organisationId: string,
  id: string,
  data: Partial<EmployeeInput>
) {
  const existing = await prisma.employee.findFirst({ where: { id, organisationId } });
  if (!existing) return null;

  let nextRef: string | null | undefined = undefined;
  if (data.ref !== undefined) {
    const trimmed = data.ref?.trim() || "";
    nextRef = trimmed || existing.ref || (await nextEmployeeRef(organisationId));
  }

  return prisma.employee.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      ...(nextRef !== undefined ? { ref: nextRef } : {}),
      ...(data.jobTitle !== undefined ? { jobTitle: data.jobTitle?.trim() || null } : {}),
      ...(data.department !== undefined
        ? { department: data.department?.trim() || null }
        : {}),
      ...(data.startDate !== undefined
        ? { startDate: data.startDate ? new Date(data.startDate) : null }
        : {}),
      ...(data.workEmail !== undefined
        ? { workEmail: data.workEmail?.trim() || null }
        : {}),
      ...(data.notes !== undefined ? { notes: data.notes?.trim() || null } : {}),
      ...(data.status !== undefined
        ? { status: data.status === "inactive" ? "inactive" : "active" }
        : {}),
    },
    include: employeeInclude,
  });
}

function httpError(message: string, status: number, code: string) {
  return Object.assign(new Error(message), { status, code });
}

const BULK_EMPLOYEE_MAX = 50;
const BULK_EMPLOYEE_DELETE_PHRASE = "DELETE";

export type HardDeleteEmployeeResult = {
  id: string;
  name: string;
};

/**
 * Permanent employee delete. UI path requires archived + typed name.
 * Blocked while linked cases exist. Archive purge uses requireArchived: false.
 */
export async function hardDeleteEmployee(input: {
  employeeId: string;
  confirmName: string;
  organisationId?: string;
  requireArchived?: boolean;
}): Promise<HardDeleteEmployeeResult> {
  const requireArchived = input.requireArchived !== false;
  const confirmName = input.confirmName.trim();
  if (!confirmName) {
    throw httpError("Type the employee name to confirm deletion", 400, "CONFIRM_REQUIRED");
  }

  const existing = await prisma.employee.findFirst({
    where: {
      id: input.employeeId,
      ...(input.organisationId ? { organisationId: input.organisationId } : {}),
    },
    include: {
      organisation: { select: { name: true } },
      _count: { select: { cases: true } },
    },
  });
  if (!existing) {
    throw httpError("Employee not found", 404, "NOT_FOUND");
  }
  if (existing.name.trim() !== confirmName) {
    throw httpError(
      "Confirmation name does not match the employee",
      400,
      "CONFIRM_MISMATCH"
    );
  }
  if (requireArchived && !existing.archivedAt) {
    throw httpError(
      "Archive the employee before permanently deleting them",
      409,
      "MUST_BE_ARCHIVED"
    );
  }
  if (existing._count.cases > 0) {
    throw httpError(
      "This employee has linked cases. Restore and unlink or keep archived until cases are gone.",
      409,
      "HAS_CASES"
    );
  }

  void recordAudit({
    action: "employee.purge",
    entityType: "employee",
    entityId: existing.id,
    organisationId: existing.organisationId,
    organisationName: existing.organisation.name,
    summary: `Permanently deleted employee “${existing.name}”`,
  });
  await prisma.employee.delete({ where: { id: existing.id } });
  return { id: existing.id, name: existing.name };
}

/** Used by scheduled archive purge (retention already enforced). */
export async function deleteEmployee(organisationId: string, id: string) {
  const existing = await prisma.employee.findFirst({
    where: { id, organisationId },
    include: {
      organisation: { select: { name: true } },
      _count: { select: { cases: true } },
    },
  });
  if (!existing) return { ok: false as const, reason: "not_found" as const };
  if (existing._count.cases > 0) {
    return { ok: false as const, reason: "has_cases" as const, employee: existing };
  }
  await hardDeleteEmployee({
    employeeId: existing.id,
    organisationId,
    confirmName: existing.name,
    requireArchived: false,
  });
  return { ok: true as const, employee: existing };
}

export async function bulkHardDeleteEmployees(input: {
  ids: string[];
  confirmPhrase: string;
}): Promise<{
  deleted: HardDeleteEmployeeResult[];
  failed: Array<{ id: string; message: string; code: string }>;
}> {
  if (input.confirmPhrase.trim() !== BULK_EMPLOYEE_DELETE_PHRASE) {
    throw httpError(
      `Type ${BULK_EMPLOYEE_DELETE_PHRASE} to confirm permanent deletion`,
      400,
      "CONFIRM_MISMATCH"
    );
  }

  const ids = [...new Set(input.ids.map(String).filter(Boolean))];
  if (ids.length === 0) {
    throw httpError("Select at least one employee", 400, "VALIDATION_ERROR");
  }
  if (ids.length > BULK_EMPLOYEE_MAX) {
    throw httpError(
      `Select at most ${BULK_EMPLOYEE_MAX} employees at a time`,
      400,
      "VALIDATION_ERROR"
    );
  }

  const rows = await prisma.employee.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      archivedAt: true,
      _count: { select: { cases: true } },
    },
  });
  const byId = new Map(rows.map((e) => [e.id, e]));

  const deleted: HardDeleteEmployeeResult[] = [];
  const failed: Array<{ id: string; message: string; code: string }> = [];

  for (const id of ids) {
    const row = byId.get(id);
    if (!row) {
      failed.push({ id, message: "Employee not found", code: "NOT_FOUND" });
      continue;
    }
    if (!row.archivedAt) {
      failed.push({
        id,
        message: `${row.name} must be archived before permanent delete`,
        code: "MUST_BE_ARCHIVED",
      });
      continue;
    }
    if (row._count.cases > 0) {
      failed.push({
        id,
        message: `${row.name} has linked cases and cannot be deleted`,
        code: "HAS_CASES",
      });
      continue;
    }
    try {
      const result = await hardDeleteEmployee({
        employeeId: row.id,
        confirmName: row.name,
        requireArchived: true,
      });
      deleted.push(result);
    } catch (err) {
      const e = err as { message?: string; code?: string };
      failed.push({
        id,
        message: e.message || "Unable to delete employee",
        code: e.code || "SERVER_ERROR",
      });
    }
  }

  return { deleted, failed };
}

export type BulkEmployeeResult = {
  updated: number;
  skipped: number;
  failed: Array<{ id: string; message: string; code?: string }>;
};

export async function archiveEmployee(id: string) {
  const existing = await prisma.employee.findUnique({ where: { id } });
  if (!existing) return null;
  if (existing.archivedAt) return existing;
  return prisma.employee.update({
    where: { id },
    data: { archivedAt: new Date(), status: "inactive" },
    include: employeeInclude,
  });
}

export async function restoreEmployee(id: string) {
  const existing = await prisma.employee.findUnique({ where: { id } });
  if (!existing) return null;
  if (!existing.archivedAt) return existing;
  return prisma.employee.update({
    where: { id },
    data: { archivedAt: null },
    include: employeeInclude,
  });
}

export async function bulkEmployees(params: {
  action: "activate" | "deactivate" | "archive" | "restore";
  ids: string[];
}): Promise<BulkEmployeeResult> {
  const ids = [...new Set(params.ids.map(String).filter(Boolean))];
  if (ids.length === 0) {
    throw Object.assign(new Error("Select at least one employee"), {
      status: 400,
      code: "VALIDATION_ERROR",
    });
  }
  if (ids.length > BULK_EMPLOYEE_MAX) {
    throw Object.assign(new Error(`Select at most ${BULK_EMPLOYEE_MAX} employees at a time`), {
      status: 400,
      code: "VALIDATION_ERROR",
    });
  }

  let updated = 0;
  let skipped = 0;
  const failed: BulkEmployeeResult["failed"] = [];

  if (params.action === "archive") {
    const result = await prisma.employee.updateMany({
      where: { id: { in: ids }, archivedAt: null },
      data: { archivedAt: new Date(), status: "inactive" },
    });
    return {
      updated: result.count,
      skipped: Math.max(0, ids.length - result.count),
      failed: [],
    };
  }

  if (params.action === "restore") {
    const result = await prisma.employee.updateMany({
      where: { id: { in: ids }, archivedAt: { not: null } },
      data: { archivedAt: null },
    });
    return {
      updated: result.count,
      skipped: Math.max(0, ids.length - result.count),
      failed: [],
    };
  }

  const targetStatus = params.action === "activate" ? "active" : "inactive";

  for (const id of ids) {
    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) {
      failed.push({ id, message: "Employee not found", code: "NOT_FOUND" });
      continue;
    }
    if (existing.archivedAt) {
      skipped += 1;
      continue;
    }
    if (existing.status === targetStatus) {
      skipped += 1;
      continue;
    }
    await prisma.employee.update({
      where: { id },
      data: { status: targetStatus },
    });
    updated += 1;
  }

  return { updated, skipped, failed };
}
