/**
 * parseApiError — central frontend helper for `/initiate`-style error responses.
 *
 * The backend (`errorResponse` in `responses.ts`) emits a uniform envelope:
 *   { success: false, error: { code, message, details? } }
 *
 * Historically each call site re-implemented its own 402-detection (5+ different
 * shapes — string-throw, toast.error, amber-banner, raw JSON-body). This helper
 * normalises that into a single discriminated union so the call site only has
 * to ask one question: "is this an insufficient-credits case I should hand off
 * to `useInsufficientCreditsToast`?"
 *
 * Scope: this helper is intentionally narrow. It does NOT cover validation
 * errors, conflict, etc. — those still flow through the existing error-string
 * pipelines. Extend the union when a real second case appears, not before.
 */

/**
 * Local copy of the INSUFFICIENT_CREDITS error code. We intentionally do NOT
 * import this from `./types` — that file re-exports from `./responses`, which
 * imports `./auth`, which imports `@/lib/supabase/server` (which uses
 * `next/headers`). Pulling that chain into a client-safe file breaks the
 * client bundle in Next 16 + Turbopack (see error from 2026-05-22).
 *
 * The backend (`responses.ts`) emits the same literal — they must stay in sync.
 */
const INSUFFICIENT_CREDITS_CODE = 'INSUFFICIENT_CREDITS' as const;

export type ApiError =
  | {
      kind: 'insufficient-credits';
      creditsRequired: number;
      creditsRemaining: number;
    }
  | {
      kind: 'unknown';
      status: number;
      message: string;
    };

/**
 * Thrown by hooks that detect INSUFFICIENT_CREDITS but can't return a
 * discriminated value (e.g. legacy `throw new Error`-pipelines). Catch with
 * `err instanceof InsufficientCreditsError` at the call-site, then hand to
 * `useInsufficientCreditsToast`.
 */
export class InsufficientCreditsError extends Error {
  readonly kind = 'insufficient-credits' as const;
  constructor(
    public readonly creditsRequired: number,
    public readonly creditsRemaining: number
  ) {
    super('Insufficient credits');
    this.name = 'InsufficientCreditsError';
    // Restore prototype chain (needed for instanceof across transpile targets)
    Object.setPrototypeOf(this, InsufficientCreditsError.prototype);
  }
}

interface ErrorEnvelope {
  success?: false;
  error?: {
    code?: string;
    message?: string;
    details?: {
      creditsRequired?: number;
      creditsRemaining?: number;
    };
  };
}

/**
 * Parse an already-consumed JSON body + status into an ApiError. Pure function
 * — no Response consumption. Useful when the caller has already read the body.
 */
export function parseApiErrorBody(
  status: number,
  body: unknown
): ApiError {
  const envelope = (body ?? {}) as ErrorEnvelope;
  if (status === 402 && envelope.error?.code === INSUFFICIENT_CREDITS_CODE) {
    return {
      kind: 'insufficient-credits',
      creditsRequired: Number(envelope.error.details?.creditsRequired ?? 0),
      creditsRemaining: Number(envelope.error.details?.creditsRemaining ?? 0),
    };
  }
  return {
    kind: 'unknown',
    status,
    message: envelope.error?.message ?? `HTTP ${status}`,
  };
}

/**
 * Consume a fetch Response and return an ApiError. Reads the body once — do
 * not call `res.json()` before passing the response in.
 */
export async function parseApiErrorResponse(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as unknown;
  return parseApiErrorBody(res.status, body);
}

/**
 * Narrow an unknown error (e.g. from a `catch` block) to insufficient-credits.
 * Returns the structured payload or `null` if it doesn't match. Handles both
 * the discriminated-union shape and the thrown `InsufficientCreditsError`.
 */
export function asInsufficientCredits(
  error: unknown
):
  | { creditsRequired: number; creditsRemaining: number }
  | null {
  if (error instanceof InsufficientCreditsError) {
    return {
      creditsRequired: error.creditsRequired,
      creditsRemaining: error.creditsRemaining,
    };
  }
  if (
    error &&
    typeof error === 'object' &&
    'kind' in error &&
    (error as { kind: unknown }).kind === 'insufficient-credits'
  ) {
    const e = error as {
      creditsRequired?: unknown;
      creditsRemaining?: unknown;
    };
    return {
      creditsRequired: Number(e.creditsRequired ?? 0),
      creditsRemaining: Number(e.creditsRemaining ?? 0),
    };
  }
  return null;
}
