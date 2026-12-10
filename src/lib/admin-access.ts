/**
 * Shared Global Admin Bypass Helper (Client + Server).
 *
 * Pure module with zero Firebase/browser/Node runtime dependencies so both
 * Express (`server.ts`) and React (`src/**`) share the exact same admin logic.
 *
 * Full-access Admins:
 * - n.kremers@grandstageexits.com (Grand Stage Exits Master Account)
 * - nick@washbizhub.com (case-insensitive)
 * - thelaundromatfb@gmail.com (case-insensitive)
 * - rzrbackreb444@gmail.com (bootstrapped project owner)
 * - Any user with Firestore role === 'admin'
 */

export const MASTER_ACCOUNT_EMAIL = 'n.kremers@grandstageexits.com' as const;

export const GRAND_STAGE_TEAM_SEED = [
  {
    email: 'n.kremers@grandstageexits.com',
    name: 'Nicholas Kremers',
    role: 'master' as const,
    verified: true,
    protected: true,
  },
  {
    email: 'c.kipp@grandstageexits.com',
    name: 'C. Kipp',
    role: 'verified_user' as const,
    verified: true,
    protected: false,
  },
  {
    email: 'info@grandstageexits.com',
    name: 'Grand Stage Exits Desk',
    role: 'verified_user' as const,
    verified: true,
    protected: false,
  },
] as const;

export type TeamAccountRole = 'master' | 'verified_user';

export const ADMIN_EMAILS = [
  'n.kremers@grandstageexits.com',
  'nick@washbizhub.com',
  'thelaundromatfb@gmail.com',
  'rzrbackreb444@gmail.com',
] as const;

const ADMIN_EMAIL_SET = new Set<string>(ADMIN_EMAILS);

/**
 * Global Admin Free Bypass check.
 * Treats n.kremers@grandstageexits.com, nick@washbizhub.com, thelaundromatfb@gmail.com,
 * rzrbackreb444@gmail.com (case-insensitive) or any user with role === 'admin' / 'master'
 * as full-access Admin.
 */
export function isAdminUser(
  email?: string | null,
  role?: string | null
): boolean {
  const normalizedRole = (role ?? '').trim().toLowerCase();
  if (normalizedRole === 'admin' || normalizedRole === 'master') {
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
  if (normalizedRole === 'admin' || normalizedRole === 'master') {
    return true;
  }
  if (!params.email || params.emailVerified === false) {
    return false;
  }
  return ADMIN_EMAIL_SET.has(params.email.trim().toLowerCase());
}

const VERIFIED_TEAM_EMAIL_SET = new Set<string>(
  GRAND_STAGE_TEAM_SEED.map((entry) => entry.email.toLowerCase())
);

export function isVerifiedTeamEmail(email?: string | null): boolean {
  if (!email) return false;
  return VERIFIED_TEAM_EMAIL_SET.has(email.trim().toLowerCase());
}
