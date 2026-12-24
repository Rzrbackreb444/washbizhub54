import { lazy, type LazyExoticComponent } from 'react';

type LazyComponentConstraint =
  Parameters<typeof lazy>[0] extends () => Promise<{ default: infer C }> ? C : never;

const RELOAD_COOLDOWN_MS = 15_000;
const RELOAD_STORAGE_KEY = 'wbh_chunk_reload_ts';

export function isDynamicImportFetchError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return (
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /Loading chunk [\d\w-]+ failed/i.test(message)
  );
}

function attemptGuardedReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const lastTs = Number(window.sessionStorage.getItem(RELOAD_STORAGE_KEY) || '0');
    if (Number.isFinite(lastTs) && now - lastTs < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * Wraps React.lazy dynamic imports with a single short retry and a loop-guarded
 * hard reload when a stale dev dep hash or production chunk hash causes a
 * module fetch failure.
 */
export function lazyWithRetry<T extends LazyComponentConstraint>(
  factory: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstError) {
      if (!isDynamicImportFetchError(firstError)) {
        throw firstError;
      }

      await new Promise((resolve) => setTimeout(resolve, 250));

      try {
        return await factory();
      } catch (secondError) {
        if (isDynamicImportFetchError(secondError) && attemptGuardedReload()) {
          // Keep Suspense pending while the browser reloads to avoid flashing ErrorBoundary
          return new Promise<{ default: T }>(() => {});
        }
        throw secondError;
      }
    }
  });
}
