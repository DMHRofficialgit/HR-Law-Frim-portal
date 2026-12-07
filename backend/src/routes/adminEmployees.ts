import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth, requireAdmin, requirePasswordSettled } from "../middleware/auth";
import {
  archiveEmployee,
  bulkEmployees,
  bulkHardDeleteEmployees,
  createEmployee,
  getEmployeeById,
  hardDeleteEmployee,
  listEmployees,
  restoreEmployee,
  updateEmployee,
} from "../services/employees";
import { recordAuditFromReq } from "../services/audit";

const router = Router();
router.use(requireAuth, requireAdmin, requirePasswordSettled);

function serviceError(err: unknown, res: import("express").Response) {
  const e = err as { status?: number; code?: string; message?: string };
  return res.status(e.status || 500).json({
    success: false,
    error: {
      code: e.code || "SERVER_ERROR",
      message: e.message || "Unexpected error",
    },
  });
}

const orgIdSchema = z.string().uuid();
const idSchema = z.string().uuid();

const employeeBodySchema = z.object({
  organisationId: z.string().uuid().optional(),
  name: z.string().min(1),
  ref: z.string().optional().nullable(),
  jobTitle: z.string().min(1),
  department: z.string().optional().nullable(),
  startDate: z.string().optional().nullable(),
  workEmail: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().email().nullable().optional()
  ),
  notes: z.string().optional().nullable(),
  status: z.enum(["active", "inactive"]).optional(),
});

const employeePatchSchema = employeeBodySchema.partial().omit({ organisationId: true });

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

router.get("/employees", async (req, res) => {
  const organisationId =
    typeof req.query.organisationId === "string" && req.query.organisationId
      ? req.query.organisationId
      : undefined;
  const status =
    typeof req.query.status === "string" && req.query.status ? req.query.status : undefined;
  const q = typeof req.query.q === "string" ? req.query.q : undefined;
  const archived = String(req.query.archived || "") === "1";

  if (organisationId && !orgIdSchema.safeParse(organisationId).success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid organisation id" },
    });
  }
  if (status && status !== "active" && status !== "inactive") {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid status filter" },
    });
  }

  const employees = await listEmployees({ organisationId, status, q, archived });
  return res.status(200).json({ success: true, data: { employees } });
});

router.post("/employees/:id/archive", async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid employee id" },
    });
  }
  const employee = await archiveEmployee(req.params.id);
  if (!employee) {
    return res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Employee not found" },
    });
  }
  void recordAuditFromReq(req, {
    action: "employee.archive",
    entityType: "employee",
    entityId: employee.id,
    organisationId: employee.organisationId,
    summary: `Archived employee “${employee.name}”`,
  });
  return res.status(200).json({
    success: true,
    data: { employee },
    message: "Employee archived — permanently removed after 30 days unless restored",
  });
});

router.post("/employees/:id/restore", async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid employee id" },
    });
  }
  const employee = await restoreEmployee(req.params.id);
  if (!employee) {
    return res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Employee not found" },
    });
  }
  void recordAuditFromReq(req, {
    action: "employee.restore",
    entityType: "employee",
    entityId: employee.id,
    organisationId: employee.organisationId,
    summary: `Restored employee “${employee.name}”`,
  });
  return res.status(200).json({
    success: true,
    data: { employee },
    message: "Employee restored",
  });
});

router.get("/employees/:id", async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid employee id" },
    });
  }
  const employee = await getEmployeeById(req.params.id);
  if (!employee) {
    return res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Employee not found" },
    });
  }
  return res.status(200).json({ success: true, data: { employee } });
});

router.post("/employees", async (req, res) => {
  const parsed = employeeBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message || "Invalid employee",
      },
    });
  }
  const organisationId = parsed.data.organisationId;
  if (!organisationId) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "organisationId is required" },
    });
  }
  const org = await prisma.organisation.findUnique({ where: { id: organisationId } });
  if (!org) {
    return res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Organisation not found" },
    });
  }

  try {
    const employee = await createEmployee(organisationId, req.auth!.id, parsed.data);
    void recordAuditFromReq(req, {
      action: "employee.create",
      entityType: "employee",
      entityId: employee.id,
      organisationId,
      organisationName: employee.organisation.name,
      summary: `Created employee “${employee.name}”`,
    });
    return res
      .status(201)
      .json({ success: true, data: { employee }, message: "Employee created" });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return res.status(409).json({
        success: false,
        error: { code: "CONFLICT", message: "Employee reference already in use for this client" },
      });
    }
    throw err;
  }
});

/** Legacy org-scoped list (profile / deep links) */
router.get("/organisations/:organisationId/employees", async (req, res) => {
  const organisationId = req.params.organisationId;
  if (!orgIdSchema.safeParse(organisationId).success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid organisation id" },
    });
  }
  const org = await prisma.organisation.findUnique({ where: { id: organisationId } });
  if (!org) {
    return res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Organisation not found" },
    });
  }
  const employees = await listEmployees({ organisationId });
  return res.status(200).json({ success: true, data: { employees } });
});

router.post("/organisations/:organisationId/employees", async (req, res) => {
  const organisationId = req.params.organisationId;
  if (!orgIdSchema.safeParse(organisationId).success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid organisation id" },
    });
  }
  const parsed = employeeBodySchema.omit({ organisationId: true }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message || "Invalid employee",
      },
    });
  }
  const org = await prisma.organisation.findUnique({ where: { id: organisationId } });
  if (!org) {
    return res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Organisation not found" },
    });
  }
  try {
    const employee = await createEmployee(organisationId, req.auth!.id, parsed.data);
    void recordAuditFromReq(req, {
      action: "employee.create",
      entityType: "employee",
      entityId: employee.id,
      organisationId,
      organisationName: employee.organisation.name,
      summary: `Created employee “${employee.name}”`,
    });
    return res
      .status(201)
      .json({ success: true, data: { employee }, message: "Employee created" });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return res.status(409).json({
        success: false,
        error: { code: "CONFLICT", message: "Employee reference already in use for this client" },
      });
    }
    throw err;
  }
});

router.patch("/organisations/:organisationId/employees/:id", async (req, res) => {
  const { organisationId, id } = req.params;
  if (!orgIdSchema.safeParse(organisationId).success || !idSchema.safeParse(id).success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid id" },
    });
  }
  const parsed = employeePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid employee payload" },
    });
  }
  try {
    const employee = await updateEmployee(organisationId, id, parsed.data);
    if (!employee) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Employee not found" },
      });
    }
    return res.status(200).json({ success: true, data: { employee }, message: "Employee updated" });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return res.status(409).json({
        success: false,
        error: { code: "CONFLICT", message: "Employee reference already in use for this client" },
      });
    }
    throw err;
  }
});

router.patch("/employees/:id", async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid employee id" },
    });
  }
  const existing = await getEmployeeById(req.params.id);
  if (!existing) {
    return res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Employee not found" },
    });
  }
  const parsed = employeePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid employee payload" },
    });
  }
  try {
    const employee = await updateEmployee(existing.organisationId, existing.id, parsed.data);
    return res.status(200).json({ success: true, data: { employee }, message: "Employee updated" });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return res.status(409).json({
        success: false,
        error: { code: "CONFLICT", message: "Employee reference already in use for this client" },
      });
    }
    throw err;
  }
});

const deleteEmployeeSchema = z.object({
  confirmName: z.string().min(1),
});

router.delete("/organisations/:organisationId/employees/:id", async (req, res) => {
  const parsed = deleteEmployeeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Type the employee name to confirm permanent deletion",
      },
    });
  }
  try {
    const result = await hardDeleteEmployee({
      employeeId: String(req.params.id),
      organisationId: String(req.params.organisationId),
      confirmName: parsed.data.confirmName,
      requireArchived: true,
    });
    return res.status(200).json({
      success: true,
      data: { employee: result },
      message: `${result.name} permanently deleted`,
    });
  } catch (err) {
    return serviceError(err, res);
  }
});

router.delete("/employees/:id", async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid employee id" },
    });
  }
  const parsed = deleteEmployeeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Type the employee name to confirm permanent deletion",
      },
    });
  }
  try {
    const result = await hardDeleteEmployee({
      employeeId: String(req.params.id),
      confirmName: parsed.data.confirmName,
      requireArchived: true,
    });
    return res.status(200).json({
      success: true,
      data: { employee: result },
      message: `${result.name} permanently deleted`,
    });
  } catch (err) {
    return serviceError(err, res);
  }
});

const bulkEmployeeSchema = z.object({
  action: z.enum(["activate", "deactivate", "archive", "restore", "delete"]),
  ids: z.array(z.string().min(1)).min(1).max(50),
  /** Required for action=delete — must be exactly DELETE */
  confirmPhrase: z.string().optional(),
});

router.post("/employees/bulk", async (req, res) => {
  const parsed = bulkEmployeeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message || "Invalid bulk employee payload",
      },
    });
  }

  if (parsed.data.action === "delete") {
    try {
      const result = await bulkHardDeleteEmployees({
        ids: parsed.data.ids,
        confirmPhrase: parsed.data.confirmPhrase || "",
      });
      const deletedCount = result.deleted.length;
      const failedCount = result.failed.length;
      return res.status(failedCount > 0 && deletedCount === 0 ? 400 : 200).json({
        success: true,
        data: result,
        message:
          failedCount === 0
            ? `Permanently deleted ${deletedCount} employee(s)`
            : `Deleted ${deletedCount}; ${failedCount} could not be deleted`,
      });
    } catch (err) {
      return serviceError(err, res);
    }
  }

  try {
    const result = await bulkEmployees({
      action: parsed.data.action,
      ids: parsed.data.ids,
    });
    return res.status(200).json({
      success: true,
      data: result,
      message: `${parsed.data.action}: updated ${result.updated}, skipped ${result.skipped}, failed ${result.failed.length}`,
    });
  } catch (err) {
    return serviceError(err, res);
  }
});

export default router;
