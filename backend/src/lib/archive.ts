import { env } from "../config/env";

/** Soft-archive retention before hard purge (env-configurable; default 30). */
export const getArchiveRetentionDays = (): number => env.CASE_ARCHIVE_PURGE_DAYS;

/** @deprecated Prefer getArchiveRetentionDays() — kept for call sites expecting a number. */
export const ARCHIVE_RETENTION_DAYS = 30;

export function archiveCutoffDate(now = new Date()): Date {
  const d = new Date(now);
  d.setDate(d.getDate() - getArchiveRetentionDays());
  return d;
}

/** Prisma filter: active list vs archived list. */
export function archivedWhere(showArchived: boolean) {
  return showArchived
    ? { archivedAt: { not: null } }
    : { archivedAt: null };
}

export function purgeEligibleWhere(now = new Date()) {
  return {
    archivedAt: { not: null, lte: archiveCutoffDate(now) },
  };
}

export function isArchivePurgeEnabled(): boolean {
  return env.CASE_ARCHIVE_PURGE_ENABLED;
}
