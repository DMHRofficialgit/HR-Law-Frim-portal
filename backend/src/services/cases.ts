import path from "path";
import { CaseStatus, MessageVisibility } from "@prisma/client";
import { isOtherCaseCategoryName } from "../lib/caseCategories";
import { nextCaseRef } from "../lib/caseRef";
import {
  adminUserIds,
  clientUserIdsForOrg,
  getCasesNotifyEmails,
  notifyOrgCcAlert,
  notifyUsers,
} from "../lib/notifications";
import { prisma } from "../lib/prisma";
import { removeStoredFile, writeStoredFile } from "../lib/storage";
import {
  extensionOf,
  getUploadSettings,
  isProductUploadAllowed,
} from "../lib/uploadSettings";
import { recordAudit } from "./audit";

const caseInclude = {
  category: true,
  employee: true,
  organisation: { select: { id: true, name: true, ref: true } },
  createdBy: { select: { id: true, name: true, email: true, role: true } },
  messages: {
    orderBy: { createdAt: "asc" as const },
    include: {
      author: { select: { id: true, name: true, email: true, role: true } },
    },
  },
  attachments: {
    orderBy: { createdAt: "asc" as const },
    include: {
      uploadedBy: { select: { id: true, name: true, email: true } },
    },
  },
};

export async function listCases(
  organisationId?: string,
  options?: { archived?: boolean }
) {
  const showArchived = options?.archived === true;
  return prisma.case.findMany({
    where: {
      archivedAt: showArchived ? { not: null } : null,
      ...(organisationId ? { organisationId } : {}),
    },
    orderBy: { updatedAt: "desc" },
    include: {
      category: true,
      employee: true,
      organisation: { select: { id: true, name: true, ref: true } },
      _count: { select: { messages: true, attachments: true } },
    },
  });
}

export async function getCase(id: string, organisationId?: string) {
  return prisma.case.findFirst({
    where: {
      id,
      ...(organisationId ? { organisationId } : {}),
    },
    include: caseInclude,
  });
}

type ClientFilterableCase = {
  messages: Array<{ id: string; visibility: MessageVisibility }>;
  attachments?: Array<{ messageId?: string | null }>;
};

/** Strip admin-only messages and any files attached to those private notes. */
export function filterCaseForClient<T extends ClientFilterableCase>(c: T) {
  const visibleMessages = c.messages.filter(
    (m) => m.visibility === MessageVisibility.client_visible
  );
  const privateMessageIds = new Set(
    c.messages
      .filter((m) => m.visibility === MessageVisibility.admin_only)
      .map((m) => m.id)
  );
  const attachments = (c.attachments || []).filter(
    (a) => !a.messageId || !privateMessageIds.has(a.messageId)
  );
  return {
    ...c,
    messages: visibleMessages,
    attachments,
  };
}

/** True when a client in this org may download/preview the attachment (active or archived). */
export async function isCaseAttachmentClientVisible(
  attachmentId: string,
  organisationId: string
): Promise<boolean> {
  const att = await prisma.caseAttachment.findFirst({
    where: {
      id: attachmentId,
      case: { organisationId },
    },
    select: { id: true, messageId: true },
  });
  if (!att) return false;
  if (!att.messageId) return true;
  const msg = await prisma.caseMessage.findFirst({
    where: { id: att.messageId },
    select: { visibility: true },
  });
  if (!msg) return true;
  return msg.visibility === MessageVisibility.client_visible;
}

async function validateCaseFile(file: {
  originalName: string;
  mimeType: string;
  size: number;
  buffer?: Buffer;
}) {
  const settings = await getUploadSettings();
  const ext = extensionOf(file.originalName);
  if (
    !isProductUploadAllowed({
      originalName: file.originalName,
      mimeType: file.mimeType,
      buffer: file.buffer,
    })
  ) {
    return {
      ok: false as const,
      message: `Case attachments allow PDF, Word, or images — .${ext || "unknown"} is not allowed`,
    };
  }
  if (file.size > settings.maxUploadBytes) {
    return { ok: false as const, message: `File exceeds max size of ${settings.maxUploadBytes} bytes` };
  }
  return { ok: true as const };
}

export async function createCase(params: {
  organisationId: string;
  userId: string;
  title: string;
  description: string;
  categoryId: string;
  categoryOther?: string | null;
  employeeId?: string | null;
  peopleInvolved?: string | null;
  investigation?: string | null;
  outcome?: string | null;
  createdByRole?: "admin" | "client";
  files?: Array<{ originalName: string; mimeType: string; size: number; buffer: Buffer }>;
}) {
  const category = await prisma.caseCategory.findFirst({
    where: { id: params.categoryId, active: true },
  });
  if (!category) {
    return { error: { status: 400, code: "VALIDATION_ERROR", message: "Invalid category" } };
  }

  const org = await prisma.organisation.findUnique({ where: { id: params.organisationId } });
  if (!org) {
    return { error: { status: 400, code: "VALIDATION_ERROR", message: "Organisation not found" } };
  }

  const otherSelected = isOtherCaseCategoryName(category.name);
  const categoryOther = params.categoryOther?.trim() || null;
  if (otherSelected && !categoryOther) {
    return {
      error: {
        status: 400,
        code: "VALIDATION_ERROR",
        message: "Specify the category when Other is selected",
      },
    };
  }

  const employeeId = params.employeeId?.trim() || null;
  if (employeeId) {
    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, organisationId: params.organisationId },
    });
    if (!employee) {
      return {
        error: {
          status: 400,
          code: "VALIDATION_ERROR",
          message: "Related employee must belong to this organisation",
        },
      };
    }
  }

  for (const file of params.files || []) {
    const v = await validateCaseFile(file);
    if (!v.ok) return { error: { status: 400, code: "UPLOAD_REJECTED", message: v.message } };
  }

  const byAdmin = params.createdByRole === "admin";
  const openBody = byAdmin
    ? "Case opened by DMHR Group."
    : "Case submitted.";

  const ref = await nextCaseRef();
  const created = await prisma.case.create({
    data: {
      ref,
      organisationId: params.organisationId,
      title: params.title.trim(),
      description: params.description.trim(),
      peopleInvolved: params.peopleInvolved?.trim() || null,
      investigation: params.investigation?.trim() || null,
      outcome: params.outcome?.trim() || null,
      categoryId: params.categoryId,
      categoryOther: otherSelected ? categoryOther : null,
      employeeId,
      createdById: params.userId,
      status: CaseStatus.submitted,
      messages: {
        create: {
          authorId: params.userId,
          visibility: MessageVisibility.client_visible,
          body: openBody,
        },
      },
    },
  });

  for (const file of params.files || []) {
    const safeName = path.basename(file.originalName).replace(/[^\w.\- ()[\]]+/g, "_") || "file";
    const stored = await writeStoredFile(
      path.join(params.organisationId, "cases", created.id),
      `${Date.now()}_${safeName}`,
      file.buffer
    );
    await prisma.caseAttachment.create({
      data: {
        caseId: created.id,
        fileName: safeName,
        mimeType: file.mimeType || "application/octet-stream",
        sizeBytes: file.size,
        storagePath: stored,
        uploadedById: params.userId,
      },
    });
  }

  const full = await getCase(created.id);

  if (byAdmin) {
    const clients = await clientUserIdsForOrg(params.organisationId);
    const casesMailbox = await getCasesNotifyEmails();
    const orgName = full?.organisation?.name || org.name;
    await notifyUsers({
      userIds: clients,
      organisationId: params.organisationId,
      title: "New employment case opened",
      body: `${ref}: ${params.title.trim()}`,
      href: `/portal/cases/${created.id}`,
      emailGroup: "cases",
      templateKey: "case_opened_client",
      tokens: { case_ref: ref, case_title: params.title.trim() },
      extraEmails: casesMailbox,
    });
    await notifyOrgCcAlert({
      organisationId: params.organisationId,
      orgName,
      detail: `A new employment case was opened.\n\nRef: ${ref}\nTitle: ${params.title.trim()}`,
    });

    const openedAt = new Date().toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });
    await notifyUsers({
      userIds: [params.userId],
      organisationId: params.organisationId,
      title: "Case opened confirmation",
      body: `${ref}: ${params.title.trim()}`,
      href: `/admin/cases/${created.id}`,
      emailGroup: "cases",
      templateKey: "case_opened_admin_confirm",
      tokens: {
        case_ref: ref,
        case_title: params.title.trim(),
        org_name: full?.organisation?.name || org.name,
        employee_name: full?.employee?.name?.trim() || "Not linked",
        opened_by_name: full?.createdBy?.name || "Admin",
        opened_at: openedAt,
      },
    });
  } else {
    const admins = await adminUserIds();
    const casesMailbox = await getCasesNotifyEmails();
    await notifyUsers({
      userIds: admins,
      organisationId: params.organisationId,
      title: "New employment case submitted",
      body: `${ref}: ${params.title.trim()}`,
      href: `/admin/cases/${created.id}`,
      emailGroup: "cases",
      templateKey: "case_opened_admin",
      tokens: { case_ref: ref, case_title: params.title.trim() },
      extraEmails: casesMailbox,
    });

    const submittedAt = new Date().toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });
    await notifyUsers({
      userIds: [params.userId],
      organisationId: params.organisationId,
      title: "Case submitted confirmation",
      body: `${ref}: ${params.title.trim()}`,
      href: `/portal/cases/${created.id}`,
      emailGroup: "cases",
      templateKey: "case_submitted_client_confirm",
      tokens: {
        case_ref: ref,
        case_title: params.title.trim(),
        org_name: full?.organisation?.name || org.name,
        employee_name: full?.employee?.name?.trim() || "Not linked",
        submitted_by_name: full?.createdBy?.name || "You",
        submitted_at: submittedAt,
      },
    });
  }

  return { case: full };
}

const caseArchivedWriteError = (actorRole?: "admin" | "client") =>
  actorRole === "client"
    ? ({
        status: 403,
        code: "CASE_ARCHIVED",
        message:
          "This case is archived and read-only. Contact DM.HR if it needs to be reopened.",
      } as const)
    : ({
        status: 409,
        code: "CASE_ARCHIVED",
        message: "Case is archived — restore it before making changes",
      } as const);

export async function updateCase(params: {
  caseId: string;
  organisationId?: string;
  actorUserId?: string;
  actorRole?: "admin" | "client";
  title?: string;
  description?: string;
  categoryId?: string;
  categoryOther?: string | null;
  employeeId?: string | null;
  peopleInvolved?: string | null;
  investigation?: string | null;
  outcome?: string | null;
}) {
  const existing = await getCase(params.caseId, params.organisationId);
  if (!existing) {
    return { error: { status: 404, code: "NOT_FOUND", message: "Case not found" } };
  }
  if (existing.archivedAt) {
    return { error: { ...caseArchivedWriteError(params.actorRole) } };
  }

  let nextCategory = existing.category;
  if (params.categoryId) {
    const category = await prisma.caseCategory.findFirst({
      where: { id: params.categoryId, active: true },
    });
    if (!category) {
      return { error: { status: 400, code: "VALIDATION_ERROR", message: "Invalid category" } };
    }
    nextCategory = category;
  }

  const otherSelected = isOtherCaseCategoryName(nextCategory.name);
  const categoryOtherIncoming =
    params.categoryOther !== undefined
      ? params.categoryOther?.trim() || null
      : existing.categoryOther;
  if (otherSelected && params.categoryId !== undefined && !categoryOtherIncoming) {
    return {
      error: {
        status: 400,
        code: "VALIDATION_ERROR",
        message: "Specify the category when Other is selected",
      },
    };
  }
  if (
    otherSelected &&
    params.categoryOther !== undefined &&
    !categoryOtherIncoming
  ) {
    return {
      error: {
        status: 400,
        code: "VALIDATION_ERROR",
        message: "Specify the category when Other is selected",
      },
    };
  }

  if (params.employeeId) {
    const employee = await prisma.employee.findFirst({
      where: { id: params.employeeId, organisationId: existing.organisationId },
    });
    if (!employee) {
      return {
        error: {
          status: 400,
          code: "VALIDATION_ERROR",
          message: "Related employee must belong to this organisation",
        },
      };
    }
  }

  const data: {
    title?: string;
    description?: string;
    categoryId?: string;
    categoryOther?: string | null;
    employeeId?: string | null;
    peopleInvolved?: string | null;
    investigation?: string | null;
    outcome?: string | null;
  } = {};

  if (params.title !== undefined) data.title = params.title.trim();
  if (params.description !== undefined) data.description = params.description.trim();
  if (params.categoryId !== undefined) data.categoryId = params.categoryId;
  if (params.categoryId !== undefined || params.categoryOther !== undefined) {
    data.categoryOther = otherSelected ? categoryOtherIncoming : null;
  }
  if (params.employeeId !== undefined) {
    data.employeeId = params.employeeId?.trim() || null;
  }
  if (params.peopleInvolved !== undefined) {
    data.peopleInvolved = params.peopleInvolved?.trim() || null;
  }
  if (params.investigation !== undefined) {
    data.investigation = params.investigation?.trim() || null;
  }
  if (params.outcome !== undefined) {
    data.outcome = params.outcome?.trim() || null;
  }

  const changed = Object.keys(data).length > 0;
  await prisma.case.update({ where: { id: params.caseId }, data });
  const updated = await getCase(params.caseId);

  if (changed && params.actorRole === "client") {
    const admins = await adminUserIds();
    const casesMailbox = await getCasesNotifyEmails();
    await notifyUsers({
      userIds: admins,
      organisationId: existing.organisationId,
      title: "Case details updated by client",
      body: `${existing.ref}: client changed case details — please review`,
      href: `/admin/cases/${existing.id}`,
      emailGroup: "cases",
      extraEmails: casesMailbox,
    });
  } else if (changed && params.actorRole === "admin") {
    const clients = await clientUserIdsForOrg(existing.organisationId);
    const casesMailbox = await getCasesNotifyEmails();
    await notifyUsers({
      userIds: clients,
      organisationId: existing.organisationId,
      title: "Case details updated",
      body: `${existing.ref}: DMHR updated case details`,
      href: `/portal/cases/${existing.id}`,
      emailGroup: "cases",
      extraEmails: casesMailbox,
    });
    await notifyOrgCcAlert({
      organisationId: existing.organisationId,
      orgName: existing.organisation?.name,
      detail: `Case details were updated by DMHR.\n\nRef: ${existing.ref}`,
    });
  }

  return { case: updated };
}

export async function updateCaseStatus(params: {
  caseId: string;
  status: CaseStatus;
  actorUserId: string;
  organisationId?: string;
}) {
  const existing = await getCase(params.caseId, params.organisationId);
  if (!existing) return { error: { status: 404, code: "NOT_FOUND", message: "Case not found" } };
  if (existing.archivedAt) {
    return { error: { ...caseArchivedWriteError("admin") } };
  }

  await prisma.$transaction(async (tx) => {
    await tx.case.update({
      where: { id: params.caseId },
      data: { status: params.status },
    });
    await tx.caseMessage.create({
      data: {
        caseId: params.caseId,
        authorId: params.actorUserId,
        visibility: MessageVisibility.client_visible,
        body: `Status updated to ${params.status.replace(/_/g, " ")}.`,
      },
    });
  });

  // Fetch after commit so the new thread message is included
  const updated = await getCase(params.caseId);

  const clients = await clientUserIdsForOrg(existing.organisationId);
  const casesMailbox = await getCasesNotifyEmails();
  const statusLabel = params.status.replace(/_/g, " ");
  await notifyUsers({
    userIds: clients,
    organisationId: existing.organisationId,
    title: "Case status updated",
    body: `${existing.ref}: ${statusLabel}`,
    href: `/portal/cases/${existing.id}`,
    emailGroup: "cases",
    templateKey: "case_status_updated",
    tokens: { case_ref: existing.ref, status: statusLabel },
    extraEmails: casesMailbox,
  });
  await notifyOrgCcAlert({
    organisationId: existing.organisationId,
    orgName: existing.organisation?.name,
    detail: `Case status was updated.\n\nRef: ${existing.ref}\nStatus: ${statusLabel}`,
  });

  return { case: updated };
}

export async function addCaseMessage(params: {
  caseId: string;
  organisationId?: string;
  userId: string;
  body: string;
  visibility: MessageVisibility;
  actorRole?: "admin" | "client";
  files?: Array<{ originalName: string; mimeType: string; size: number; buffer: Buffer }>;
}) {
  const existing = await getCase(params.caseId, params.organisationId);
  if (!existing) return { error: { status: 404, code: "NOT_FOUND", message: "Case not found" } };
  if (existing.archivedAt) {
    const role =
      params.actorRole ||
      (params.organisationId ? ("client" as const) : ("admin" as const));
    return { error: { ...caseArchivedWriteError(role) } };
  }

  for (const file of params.files || []) {
    const v = await validateCaseFile(file);
    if (!v.ok) return { error: { status: 400, code: "UPLOAD_REJECTED", message: v.message } };
  }

  const message = await prisma.caseMessage.create({
    data: {
      caseId: params.caseId,
      authorId: params.userId,
      visibility: params.visibility,
      body: params.body,
    },
  });

  for (const file of params.files || []) {
    const safeName = path.basename(file.originalName).replace(/[^\w.\- ()[\]]+/g, "_") || "file";
    const stored = await writeStoredFile(
      path.join(existing.organisationId, "cases", existing.id),
      `${Date.now()}_${safeName}`,
      file.buffer
    );
    await prisma.caseAttachment.create({
      data: {
        caseId: existing.id,
        messageId: message.id,
        fileName: safeName,
        mimeType: file.mimeType || "application/octet-stream",
        sizeBytes: file.size,
        storagePath: stored,
        uploadedById: params.userId,
      },
    });
  }

  await prisma.case.update({
    where: { id: existing.id },
    data: { updatedAt: new Date() },
  });

  const full = await getCase(existing.id);

  if (params.visibility === MessageVisibility.client_visible) {
    const author = await prisma.user.findUnique({ where: { id: params.userId } });
    if (author?.role === "admin") {
      const clients = await clientUserIdsForOrg(existing.organisationId);
      const casesMailbox = await getCasesNotifyEmails();
      await notifyUsers({
        userIds: clients,
        organisationId: existing.organisationId,
        title: "Case update",
        body: `${existing.ref}: new update from DMHR`,
        href: `/portal/cases/${existing.id}`,
        emailGroup: "cases",
        templateKey: "case_update",
        tokens: { case_ref: existing.ref },
        extraEmails: casesMailbox,
      });
      await notifyOrgCcAlert({
        organisationId: existing.organisationId,
        orgName: existing.organisation?.name,
        detail: `There is a new update from DMHR on a case.\n\nRef: ${existing.ref}`,
      });
    } else {
      const admins = await adminUserIds();
      const casesMailbox = await getCasesNotifyEmails();
      const replyPreview = params.body.slice(0, 120);
      await notifyUsers({
        userIds: admins,
        organisationId: existing.organisationId,
        title: "Client replied on case",
        body: `${existing.ref}: ${replyPreview}`,
        href: `/admin/cases/${existing.id}`,
        emailGroup: "cases",
        templateKey: "case_client_reply",
        tokens: { case_ref: existing.ref, detail: replyPreview },
        extraEmails: casesMailbox,
      });
    }
  }

  return { case: full };
}

export async function getCaseAttachment(attachmentId: string, organisationId?: string) {
  return prisma.caseAttachment.findFirst({
    where: {
      id: attachmentId,
      ...(organisationId ? { case: { organisationId } } : {}),
    },
    include: {
      case: { select: { id: true, organisationId: true, ref: true, archivedAt: true } },
    },
  });
}

/**
 * Remove one case file from disk + DB.
 * - Admin: any attachment (pass organisationId undefined).
 * - Client: must pass organisationId + uploadedById; only own uploads.
 */
export async function deleteCaseAttachment(
  attachmentId: string,
  opts?: { organisationId?: string; uploadedById?: string }
) {
  const att = await prisma.caseAttachment.findFirst({
    where: {
      id: attachmentId,
      ...(opts?.organisationId ? { case: { organisationId: opts.organisationId } } : {}),
      ...(opts?.uploadedById ? { uploadedById: opts.uploadedById } : {}),
    },
    include: {
      case: { select: { id: true, organisationId: true, ref: true, archivedAt: true } },
    },
  });
  if (!att) return null;
  if (att.case.archivedAt) {
    const err = caseArchivedWriteError(
      opts?.organisationId ? "client" : "admin"
    );
    throw Object.assign(new Error(err.message), {
      status: err.status,
      code: err.code,
    });
  }

  await removeStoredFile(att.storagePath);
  await prisma.caseAttachment.delete({ where: { id: att.id } });
  return att;
}

function httpError(message: string, status: number, code: string) {
  return Object.assign(new Error(message), { status, code });
}

const BULK_CASE_MAX = 50;
const BULK_CASE_DELETE_PHRASE = "DELETE";

export type HardDeleteCaseResult = {
  id: string;
  ref: string;
  removedFiles: number;
};

/**
 * Permanent case delete. UI path requires archived + typed case ref.
 * Archive purge calls with requireArchived: false.
 */
export async function hardDeleteCase(input: {
  caseId: string;
  confirmRef: string;
  requireArchived?: boolean;
  organisationId?: string;
}): Promise<HardDeleteCaseResult> {
  const requireArchived = input.requireArchived !== false;
  const confirmRef = input.confirmRef.trim();
  if (!confirmRef) {
    throw httpError("Type the case reference to confirm deletion", 400, "CONFIRM_REQUIRED");
  }

  const existing = await getCase(input.caseId, input.organisationId);
  if (!existing) {
    throw httpError("Case not found", 404, "NOT_FOUND");
  }
  if (existing.ref.trim() !== confirmRef) {
    throw httpError(
      "Confirmation reference does not match the case",
      400,
      "CONFIRM_MISMATCH"
    );
  }
  if (requireArchived && !existing.archivedAt) {
    throw httpError(
      "Archive the case before permanently deleting it",
      409,
      "MUST_BE_ARCHIVED"
    );
  }

  void recordAudit({
    action: "case.purge",
    entityType: "case",
    entityId: existing.id,
    organisationId: existing.organisationId,
    organisationName: existing.organisation?.name,
    summary: `Case permanently deleted (${existing.ref})`,
    meta: { ref: existing.ref },
  });

  let removedFiles = 0;
  for (const att of existing.attachments) {
    try {
      await removeStoredFile(att.storagePath);
      removedFiles += 1;
    } catch {
      // Best-effort disk cleanup; DB delete still proceeds
    }
  }
  await prisma.case.delete({ where: { id: existing.id } });
  return { id: existing.id, ref: existing.ref, removedFiles };
}

/** Used by scheduled archive purge (retention already enforced). */
export async function deleteCase(caseId: string, organisationId?: string) {
  const existing = await getCase(caseId, organisationId);
  if (!existing) return null;
  return hardDeleteCase({
    caseId: existing.id,
    confirmRef: existing.ref,
    requireArchived: false,
    organisationId,
  });
}

export type BulkCaseResult = {
  updated: number;
  skipped: number;
  failed: Array<{ id: string; message: string; code?: string }>;
};

export async function archiveCase(caseId: string) {
  const existing = await prisma.case.findUnique({ where: { id: caseId } });
  if (!existing) return null;
  if (existing.archivedAt) return existing;
  return prisma.case.update({
    where: { id: caseId },
    data: { archivedAt: new Date() },
  });
}

export async function restoreCase(caseId: string) {
  const existing = await prisma.case.findUnique({ where: { id: caseId } });
  if (!existing) return null;
  if (!existing.archivedAt) return existing;
  return prisma.case.update({
    where: { id: caseId },
    data: { archivedAt: null },
  });
}

export async function bulkHardDeleteCases(input: {
  ids: string[];
  confirmPhrase: string;
}): Promise<{
  deleted: HardDeleteCaseResult[];
  failed: Array<{ id: string; message: string; code: string }>;
}> {
  if (input.confirmPhrase.trim() !== BULK_CASE_DELETE_PHRASE) {
    throw httpError(
      `Type ${BULK_CASE_DELETE_PHRASE} to confirm permanent deletion`,
      400,
      "CONFIRM_MISMATCH"
    );
  }

  const ids = [...new Set(input.ids.map(String).filter(Boolean))];
  if (ids.length === 0) {
    throw httpError("Select at least one case", 400, "VALIDATION_ERROR");
  }
  if (ids.length > BULK_CASE_MAX) {
    throw httpError(
      `Select at most ${BULK_CASE_MAX} cases at a time`,
      400,
      "VALIDATION_ERROR"
    );
  }

  const rows = await prisma.case.findMany({
    where: { id: { in: ids } },
    select: { id: true, ref: true, archivedAt: true },
  });
  const byId = new Map(rows.map((c) => [c.id, c]));

  const deleted: HardDeleteCaseResult[] = [];
  const failed: Array<{ id: string; message: string; code: string }> = [];

  for (const id of ids) {
    const row = byId.get(id);
    if (!row) {
      failed.push({ id, message: "Case not found", code: "NOT_FOUND" });
      continue;
    }
    if (!row.archivedAt) {
      failed.push({
        id,
        message: `${row.ref} must be archived before permanent delete`,
        code: "MUST_BE_ARCHIVED",
      });
      continue;
    }
    try {
      const result = await hardDeleteCase({
        caseId: row.id,
        confirmRef: row.ref,
        requireArchived: true,
      });
      deleted.push(result);
    } catch (err) {
      const e = err as { message?: string; code?: string };
      failed.push({
        id,
        message: e.message || "Unable to delete case",
        code: e.code || "SERVER_ERROR",
      });
    }
  }

  return { deleted, failed };
}

export async function bulkCases(params: {
  action: "close" | "archive" | "restore";
  ids: string[];
  actorUserId: string;
}): Promise<BulkCaseResult> {
  const ids = [...new Set(params.ids.map(String).filter(Boolean))];
  if (ids.length === 0) {
    return {
      updated: 0,
      skipped: 0,
      failed: [{ id: "", message: "Select at least one case", code: "VALIDATION_ERROR" }],
    };
  }
  if (ids.length > BULK_CASE_MAX) {
    return {
      updated: 0,
      skipped: 0,
      failed: [
        {
          id: "",
          message: `Select at most ${BULK_CASE_MAX} cases at a time`,
          code: "VALIDATION_ERROR",
        },
      ],
    };
  }

  let updated = 0;
  let skipped = 0;
  const failed: BulkCaseResult["failed"] = [];

  if (params.action === "archive") {
    const result = await prisma.case.updateMany({
      where: { id: { in: ids }, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    return {
      updated: result.count,
      skipped: Math.max(0, ids.length - result.count),
      failed: [],
    };
  }

  if (params.action === "restore") {
    const result = await prisma.case.updateMany({
      where: { id: { in: ids }, archivedAt: { not: null } },
      data: { archivedAt: null },
    });
    return {
      updated: result.count,
      skipped: Math.max(0, ids.length - result.count),
      failed: [],
    };
  }

  for (const id of ids) {
    const existing = await getCase(id);
    if (!existing) {
      failed.push({ id, message: "Case not found", code: "NOT_FOUND" });
      continue;
    }
    if (existing.archivedAt) {
      skipped += 1;
      continue;
    }
    if (existing.status === CaseStatus.closed) {
      skipped += 1;
      continue;
    }
    const result = await updateCaseStatus({
      caseId: id,
      status: CaseStatus.closed,
      actorUserId: params.actorUserId,
    });
    if (result.error) {
      failed.push({
        id,
        message: result.error.message,
        code: result.error.code,
      });
      continue;
    }
    updated += 1;
  }

  return { updated, skipped, failed };
}
