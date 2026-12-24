/**
 * Customer-safe error display for the top-level ErrorBoundary.
 *
 * Raw error messages can leak internals: Firestore failures, for example,
 * arrive as a JSON string carrying the operation type, the document path,
 * and the backend error text. Those details help debugging but must never
 * be rendered to customers. In production the boundary therefore shows a
 * generic message plus a short reference code (also logged to the console
 * alongside the full error, so support can correlate the two). In
 * development the readable, detailed message is preserved.
 */

export const GENERIC_ERROR_MESSAGE =
  'Something went wrong loading this view. Please reload the page — if it keeps happening, contact support and mention the reference below.';

const REFERENCE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Short, human-dictatable reference code, e.g. "WBH-K7QX2M". */
export function createErrorReference(): string {
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += REFERENCE_ALPHABET[Math.floor(Math.random() * REFERENCE_ALPHABET.length)];
  }
  return `WBH-${suffix}`;
}

export function isProductionBuild(): boolean {
  try {
    return Boolean(import.meta.env?.PROD);
  } catch {
    return false;
  }
}

/**
 * Detailed, developer-readable rendering of an error. Development only —
 * this intentionally preserves the historical Firestore formatting
 * ("Database <operation> failed on <path>: <error>").
 */
export function formatErrorForDisplay(error: Error): string {
  let readable = error?.message || 'An unexpected application error occurred.';
  try {
    const parsed = JSON.parse(error.message) as {
      error?: string;
      operationType?: string;
      path?: string;
    };
    if (parsed && parsed.error) {
      readable = `Database ${parsed.operationType ?? 'operation'} failed${
        parsed.path ? ` on ${parsed.path}` : ''
      }: ${parsed.error}`;
    }
  } catch {
    // Plain error message
  }
  return readable;
}

export interface ErrorDisplay {
  /** Text that is safe to render in the current build mode. */
  message: string;
  /** Correlation reference in production; null in development. */
  reference: string | null;
}

export function resolveErrorDisplay(
  error: Error,
  production: boolean = isProductionBuild()
): ErrorDisplay {
  if (production) {
    return { message: GENERIC_ERROR_MESSAGE, reference: createErrorReference() };
  }
  return { message: formatErrorForDisplay(error), reference: null };
}
