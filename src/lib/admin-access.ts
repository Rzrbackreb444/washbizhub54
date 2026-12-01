/**
 * Shared Global Admin Bypass Helper (Client + Server).
 *
 * Pure module with zero Firebase/browser/Node runtime dependencies so both
 * Express (`server.ts`) and React (`src/**`) share the exact same admin logic.
 *
 * Full-access Admins:
 * - nick@washbizhub.com (case-insensitive)
 * - thelaundromatfb@gmail.com (case-insensitive)
 * - rzrbackreb444@gmail.com (bootstrapped project owner)
 * - Any user with Firestore role === 'admin'
 */

export const ADMIN_EMAILS = [
  'nick@washbizhub.com',
  'thelaundromatfb@gmail.com',
  'rzrbackreb444@gmail.com',
] as const;

const ADMIN_EMAIL_SET = new Set<string>(ADMIN_EMAILS);

/**
 * Global Admin Free Bypass check.
 * Treats nick@washbizhub.com, thelaundromatfb@gmail.com, rzrbackreb444@gmail.com
 * (case-insensitive) or any user with role === 'admin' as full-access Admin.
 */
export function isAdminUser(
  email?: string | null,
  role?: string | null
): boolean {
  const normalizedRole = (role ?? '').trim().toLowerCase();
  if (normalizedRole === 'admin') {
    return true;
  }
  if (!email) return false;
  const normalizedEmail = email.trim().toLowerCase();
  return ADMIN_EMAIL_SET.has(normalizedEmail);
}

/**
 * Stricter session check for authenticated Firebase/Bearer gates where
 * unverified email claims must not grant privileged admin mutations.
 */
export function isVerifiedAdminUser(params: {
  email?: string | null;
  emailVerified?: boolean;
  role?: string | null;
}): boolean {
  const normalizedRole = (params.role ?? '').trim().toLowerCase();
  if (normalizedRole === 'admin') {
    return true;
  }
  if (!params.email || params.emailVerified === false) {
    return false;
  }
  return ADMIN_EMAIL_SET.has(params.email.trim().toLowerCase());
}
