/**
 * Parse CORS_ORIGIN as a single origin or comma-separated allow-list.
 * With credentials: true, browsers require an exact matching ACAO (not *).
 */
export const parseCorsOrigins = (raw: string): string[] =>
  raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const corsOriginOption = (
  raw: string
): boolean | string | RegExp | ((origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => void) => {
  const allowed = parseCorsOrigins(raw);
  if (allowed.length === 0) return false;
  if (allowed.length === 1) return allowed[0]!;

  return (origin, cb) => {
    // Non-browser / same-origin tools may omit Origin.
    if (!origin) {
      cb(null, true);
      return;
    }
    cb(null, allowed.includes(origin));
  };
};
