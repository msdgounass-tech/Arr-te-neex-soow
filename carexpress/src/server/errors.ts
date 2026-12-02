export class AppError extends Error {
  constructor(
    public code: string,
    public status = 400,
    public detail?: string,
  ) {
    super(code);
  }
}

const STATUS: Record<string, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  BOOKING_NOT_FOUND: 404,
  VEHICLE_NOT_FOUND: 404,
  VEHICLE_UNAVAILABLE: 409,
  ALREADY_REVIEWED: 409,
  RATE_LIMITED: 429,
  PROVIDER_NOT_CONFIGURED: 503,
};

/** Convertit une erreur PostgreSQL « CX:CODE » en AppError. */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const err = e as { message?: string; detail?: string; code?: string; constraint_name?: string };
  if (typeof err?.message === "string" && err.message.startsWith("CX:")) {
    const code = err.message.slice(3);
    return new AppError(code, STATUS[code] ?? 400, err.detail || undefined);
  }
  if (err?.code === "23505") return new AppError("ALREADY_EXISTS", 409, err.constraint_name);
  if (err?.code === "23P01") return new AppError("VEHICLE_UNAVAILABLE", 409);
  if (err?.code === "23514") return new AppError("INVALID_DATA", 400, err.constraint_name);
  if (err?.code === "22P02") return new AppError("INVALID_DATA", 400);
  console.error("[unexpected]", e);
  return new AppError("INTERNAL", 500);
}
