import { Prisma } from "@weldall/db";

/** Safe, fixed-message domain errors; provider payloads must never be attached as causes. */
export class ConnectorError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** True when Prisma rejected the statement with the given error code. */
export function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

/**
 * Maps the Connection name race onto its documented 409. The rule lives in the partial unique
 * index `Connection_personal_name_key`, which Prisma cannot express, so it arrives as P2002 with
 * the index name in `meta.target`; P2034 is the serialization failure of the same race.
 * A P2002 from any other constraint is not ours and keeps propagating.
 */
export function connectionNameConflict(error: unknown): ConnectorError | null {
  if (isPrismaError(error, "P2034"))
    return new ConnectorError("name_exists", "Connection name already exists.", 409);
  if (!isPrismaError(error, "P2002")) return null;
  const target = (error as Prisma.PrismaClientKnownRequestError).meta?.target;
  const names = Array.isArray(target) ? target : [target];
  return names.includes("Connection_personal_name_key")
    ? new ConnectorError("name_exists", "Connection name already exists.", 409)
    : null;
}

/** Runs a Connection insert and maps the name race onto its 409, rethrowing anything else. */
export async function withConnectionNameGuard<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const conflict = connectionNameConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
}

/** Retains rejected credentials only for encrypted cleanup, never for logging or execution. */
export class RejectedProviderCredentials extends ConnectorError {
  readonly credentials!: object;
  constructor({
    credentials,
    reason = "grant_mismatch",
  }: {
    credentials: object;
    reason?: "grant_mismatch" | "identity_unverified";
  }) {
    super(
      reason,
      reason === "identity_unverified"
        ? "Provider identity could not be verified. The issued grant requires cleanup."
        : "Provider grant differs from the request.",
    );
    Object.defineProperty(this, "credentials", { value: credentials, enumerable: false });
  }
}

/** Distinguishes explicit transient token failures from uncertain refresh outcomes. */
export class ProviderTokenError extends ConnectorError {
  readonly authorizationLost: boolean;
  readonly retryable: boolean;
  constructor({
    authorizationLost,
    retryable = false,
  }: {
    authorizationLost: boolean;
    retryable?: boolean;
  }) {
    super(
      authorizationLost ? "authorization_lost" : "provider_unavailable",
      "Provider token request failed; reconnect if recovery is uncertain.",
      502,
    );
    this.authorizationLost = authorizationLost;
    this.retryable = retryable;
  }
}
