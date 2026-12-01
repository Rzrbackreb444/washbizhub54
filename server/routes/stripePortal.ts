import express, { type Request, type Response, type Router } from 'express';
import {
  createStripeClient,
  findExistingStripeCustomer,
  type StripeClientLike,
} from '../stripe-billing.ts';
import { fetchUserStripeCustomerIdFromFirestore } from '../firestore-rest.ts';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
}

export type VerifyUserFn = (
  req: Request
) => Promise<
  | { ok: true; user: VerifiedFirebaseUser }
  | { ok: false; status: number; error: string }
>;

export interface StripePortalRouterDeps {
  verifyUser: VerifyUserFn;
  lookupUserStripeCustomerId?: (uid: string, idToken: string) => Promise<string | null>;
  getStripeSecretKey?: () => string;
  createStripe?: (secretKey: string) => StripeClientLike;
  resolveAppBaseUrl?: (req: Request) => string;
}

function defaultResolveBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const proto =
    (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() ||
    req.protocol ||
    'http';
  const host =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.get('host') ||
    'localhost:3000';
  return `${proto}://${host}`;
}

/**
 * Authenticated Stripe Customer Billing Portal router.
 * Mounted at `/api/stripe/portal` (handles `POST /`).
 *
 * Security invariants:
 * - Strictly verifies Firebase ID Bearer token (401 on missing/invalid auth).
 * - Never trusts client-supplied customer IDs or emails; resolves `stripeCustomerId`
 *   from the authenticated user's Firestore `users/{uid}` profile (or verified account email in Stripe).
 * - Fails loud with HTTP 503 when STRIPE_SECRET_KEY is not configured or HTTP 400 when
 *   no active Stripe customer record exists for the authenticated user.
 */
export function createStripePortalRouter(deps: StripePortalRouterDeps): Router {
  const router = express.Router();
  const lookupCustomerId =
    deps.lookupUserStripeCustomerId ?? fetchUserStripeCustomerIdFromFirestore;
  const getSecretKey = deps.getStripeSecretKey ?? (() => process.env.STRIPE_SECRET_KEY?.trim() || '');
  const buildStripe = deps.createStripe ?? createStripeClient;
  const resolveBaseUrl = deps.resolveAppBaseUrl ?? defaultResolveBaseUrl;

  router.post('/', async (req: Request, res: Response) => {
    const authResult = await deps.verifyUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({
        ok: false,
        error: authResult.error,
      });
      return;
    }

    const secretKey = getSecretKey();
    if (!secretKey) {
      res.status(503).json({
        ok: false,
        stripeConfigured: false,
        error:
          'Stripe Billing Portal is not configured on the server. Contact nick@washbizhub.com for billing support.',
      });
      return;
    }

    try {
      const stripe = buildStripe(secretKey);
      const { uid, email, idToken } = authResult.user;

      // 1. Primary lookup: authenticated user's Firestore profile (`users/{uid}.stripeCustomerId`)
      let stripeCustomerId = await lookupCustomerId(uid, idToken);

      // 2. Fallback: look up real Stripe customer by the authenticated account's verified email
      if (!stripeCustomerId && email) {
        const existingCustomer = await findExistingStripeCustomer(stripe, {
          email,
        });
        if (existingCustomer?.id) {
          stripeCustomerId = existingCustomer.id;
        }
      }

      if (!stripeCustomerId || !stripeCustomerId.startsWith('cus_')) {
        res.status(400).json({
          ok: false,
          error:
            'No active Stripe billing profile was found for your account. Upgrade on /pricing or contact nick@washbizhub.com if you subscribed under a different email.',
        });
        return;
      }

      const appBaseUrl = resolveBaseUrl(req);
      const returnUrl = `${appBaseUrl}/pricing`;

      const session = await stripe.billingPortal.sessions.create({
        customer: stripeCustomerId,
        return_url: returnUrl,
      });

      if (!session?.url) {
        res.status(502).json({
          ok: false,
          error: 'Stripe Billing Portal session was created without a redirect URL.',
        });
        return;
      }

      res.json({
        ok: true,
        url: session.url,
        customerId: stripeCustomerId,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to create Stripe Billing Portal session.';
      console.error('[POST /api/stripe/portal FAIL]', message);
      res.status(502).json({
        ok: false,
        error: message,
      });
    }
  });

  return router;
}
