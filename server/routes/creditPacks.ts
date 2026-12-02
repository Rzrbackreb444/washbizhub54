import express, { type Request, type Response, type Router } from 'express';
import {
  buildCreditPackPaymentLinkUrl,
  CREDIT_PACKS,
  CREDIT_PACK_ORDER,
  type CreditPackId,
} from '../../src/config/pricing.ts';
import {
  createStripeClient,
  findOrCreateStripeCustomer,
  type StripeClientLike,
} from '../stripe-billing.ts';
import {
  buildCreditCheckoutReturnUrls,
  buildCreditPackIdempotencyKey,
  creditPackCheckoutSchema,
  creditSessionSyncSchema,
  grantCreditsIdempotently,
  resolveCreditPackSpec,
  resolveCreditPackStripePriceId,
  type CreditLedgerStore,
} from '../services/creditLedgerService.ts';
import {
  ensureStripeCreditPackCatalog,
  getCreditPackStatementDescriptor,
} from '../services/stripeCatalogSync.ts';
import type { VerifyUserFn } from './stripePortal.ts';

export interface CreditPacksRouterDeps {
  verifyUser: VerifyUserFn;
  creditStore: CreditLedgerStore;
  isUnlimitedUser?: (email: string, emailVerified: boolean) => Promise<boolean> | boolean;
  getStripeSecretKey?: () => string;
  createStripe?: (secretKey: string) => StripeClientLike;
  resolveAppBaseUrl?: (req: Request) => string;
  env?: Record<string, string | undefined>;
  onCheckoutCreated?: (cart: {
    sessionId: string;
    checkoutUrl: string;
    uid: string;
    email: string;
    packId: CreditPackId;
    itemName: string;
    amountCents: number;
    appBaseUrl: string;
  }) => Promise<void> | void;
  onCheckoutCompleted?: (fulfilled: {
    sessionId: string;
    uid: string;
    email: string;
    packId: CreditPackId;
    itemName: string;
    amountCents: number;
    granted: boolean;
    appBaseUrl: string;
  }) => Promise<void> | void;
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
 * Authenticated CLEANBI™ Credit Packs Router.
 * Mounted at `/api/credits`:
 * - `GET  /api/credits/balance`       -> Authoritative server/Firestore credit balance
 * - `POST /api/credits/checkout`      -> Real Stripe one-time Checkout Session (`pack_5` | `pack_15`)
 * - `POST /api/credits/sync-session`  -> Idempotent Stripe return-URL verification & credit grant
 */
export function createCreditPacksRouter(deps: CreditPacksRouterDeps): Router {
  const router = express.Router();
  const getSecretKey =
    deps.getStripeSecretKey ?? (() => process.env.STRIPE_SECRET_KEY?.trim() || '');
  const buildStripe = deps.createStripe ?? createStripeClient;
  const resolveBaseUrl = deps.resolveAppBaseUrl ?? defaultResolveBaseUrl;
  const runtimeEnv = deps.env ?? process.env;

  router.get('/balance', async (req: Request, res: Response) => {
    const authResult = await deps.verifyUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({
        ok: false,
        error: authResult.error,
      });
      return;
    }

    try {
      const { uid, email, emailVerified, idToken } = authResult.user;
      const unlimited = deps.isUnlimitedUser
        ? Boolean(await deps.isUnlimitedUser(email, emailVerified))
        : false;
      // Auto-claim any Stripe Payment Link / QR code credit purchases tied to this verified email
      if (emailVerified && email && deps.creditStore.claimPendingEmailGrants) {
        await deps.creditStore.claimPendingEmailGrants({
          uid,
          email,
          authToken: idToken,
        });
      }
      const credits = await deps.creditStore.getBalance(uid, idToken);

      res.json({
        ok: true,
        uid,
        credits,
        unlimited,
        packs: CREDIT_PACK_ORDER.map((id) => CREDIT_PACKS[id]),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to read CLEANBI™ credit balance.';
      console.error('[GET /api/credits/balance FAIL]', message);
      res.status(500).json({ ok: false, error: message });
    }
  });

  router.post('/checkout', async (req: Request, res: Response) => {
    const authResult = await deps.verifyUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({
        ok: false,
        error: authResult.error,
      });
      return;
    }

    const parsed = creditPackCheckoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid credit pack checkout request.',
        issues: parsed.error.issues,
      });
      return;
    }

    const secretKey = getSecretKey();
    if (!secretKey) {
      const fallbackPaymentLinkUrl = buildCreditPackPaymentLinkUrl(parsed.data.packId, {
        uid: authResult.user.uid,
        email: authResult.user.email,
      });
      res.status(503).json({
        ok: false,
        stripeConfigured: false,
        fallbackPaymentLinkUrl,
        error:
          'Stripe checkout is not configured on the server (missing STRIPE_SECRET_KEY). Use the direct Stripe Payment Link or contact nick@washbizhub.com.',
      });
      return;
    }

    try {
      const { uid, email } = authResult.user;
      const pack = resolveCreditPackSpec(parsed.data.packId);
      const stripe = buildStripe(secretKey);
      const appBaseUrl = resolveBaseUrl(req);
      const { successUrl, cancelUrl } = buildCreditCheckoutReturnUrls({
        returnUrl: parsed.data.returnUrl,
        appBaseUrl,
        packId: pack.id,
      });

      let configuredPriceId = resolveCreditPackStripePriceId(pack.id, runtimeEnv);
      if (!configuredPriceId && stripe.products && stripe.prices) {
        try {
          const syncedCatalog = await ensureStripeCreditPackCatalog(stripe, {
            secretKey,
            env: runtimeEnv,
          });
          configuredPriceId = syncedCatalog.entries[pack.id]?.priceId ?? null;
        } catch (syncErr) {
          console.warn(
            '[POST /api/credits/checkout catalog sync warning]',
            syncErr instanceof Error ? syncErr.message : String(syncErr)
          );
        }
      }

      const lineItems = configuredPriceId
        ? [{ price: configuredPriceId, quantity: 1 }]
        : [
            {
              price_data: {
                currency: 'usd',
                unit_amount: pack.priceCents,
                product_data: {
                  name: pack.name,
                  description: pack.tagline,
                },
              },
              quantity: 1,
            },
          ];

      const normalizedEmail = (email || '').trim().toLowerCase();
      const customerRecord = normalizedEmail
        ? await findOrCreateStripeCustomer(stripe, {
            email: normalizedEmail,
            name: normalizedEmail.split('@')[0] || 'WashBizHub Member',
          })
        : null;

      const statementDescriptor = getCreditPackStatementDescriptor(pack.id);
      const metadata: Record<string, string> = {
        kind: 'cleanbi_credit_pack',
        userId: uid,
        packId: pack.id,
        creditsToAdd: String(pack.credits),
        buyerEmail: normalizedEmail,
        statementDescriptor,
      };

      const idempotencyKey = buildCreditPackIdempotencyKey({
        uid,
        packId: pack.id,
        clientRequestId: parsed.data.clientRequestId,
      });

      const session = await stripe.checkout.sessions.create(
        {
          mode: 'payment',
          customer: customerRecord?.customer.id || undefined,
          customer_email: customerRecord?.customer.id ? undefined : normalizedEmail || undefined,
          client_reference_id: uid,
          allow_promotion_codes: true,
          line_items: lineItems,
          payment_intent_data: {
            statement_descriptor: statementDescriptor,
            metadata,
          },
          custom_text: {
            submit: {
              message: `One-time non-expiring CLEANBI™ credits. 30-day money-back guarantee & terms: ${appBaseUrl}/refund-policy`,
            },
          },
          metadata,
          success_url: successUrl,
          cancel_url: cancelUrl,
        },
        { idempotencyKey }
      );

      if (!session?.url) {
        res.status(502).json({
          ok: false,
          error: 'Stripe Checkout session was created without a redirect URL.',
        });
        return;
      }

      if (deps.onCheckoutCreated) {
        void Promise.resolve(
          deps.onCheckoutCreated({
            sessionId: session.id,
            checkoutUrl: session.url,
            uid,
            email,
            packId: pack.id,
            itemName: pack.name,
            amountCents: pack.priceCents,
            appBaseUrl: baseUrl,
          })
        ).catch(() => undefined);
      }

      res.json({
        ok: true,
        url: session.url,
        sessionId: session.id,
        packId: pack.id,
        credits: pack.credits,
        amountCents: pack.priceCents,
        priceId: configuredPriceId,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to create Stripe Credit Pack checkout session.';
      console.error('[POST /api/credits/checkout FAIL]', message);
      res.status(502).json({ ok: false, error: message });
    }
  });

  router.post('/sync-session', async (req: Request, res: Response) => {
    const authResult = await deps.verifyUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({
        ok: false,
        error: authResult.error,
      });
      return;
    }

    const parsed = creditSessionSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid sessionId.',
      });
      return;
    }

    const secretKey = getSecretKey();
    if (!secretKey) {
      res.status(503).json({
        ok: false,
        error: 'Stripe is not configured on the server.',
      });
      return;
    }

    try {
      const stripe = buildStripe(secretKey);
      if (!stripe.checkout.sessions.retrieve) {
        res.status(502).json({
          ok: false,
          error: 'Stripe Checkout session retrieval is unavailable.',
        });
        return;
      }
      const session = await stripe.checkout.sessions.retrieve(parsed.data.sessionId);
      const meta = session.metadata ?? {};

      if (meta.kind !== 'cleanbi_credit_pack') {
        res.status(400).json({
          ok: false,
          error: 'Checkout session is not a CLEANBI™ Credit Pack order.',
        });
        return;
      }

      if (session.payment_status !== 'paid') {
        res.status(402).json({
          ok: false,
          error: 'Stripe payment has not completed yet.',
          paymentStatus: session.payment_status,
        });
        return;
      }

      if (meta.userId !== authResult.user.uid) {
        res.status(403).json({
          ok: false,
          error: 'Checkout session belongs to a different WashBizHub account.',
        });
        return;
      }

      const rawPackId = meta.packId;
      if (rawPackId !== 'pack_5' && rawPackId !== 'pack_15') {
        res.status(400).json({
          ok: false,
          error: 'Unknown credit pack identifier in Stripe session metadata.',
        });
        return;
      }

      const pack = resolveCreditPackSpec(rawPackId as CreditPackId);
      const result = await grantCreditsIdempotently(deps.creditStore, {
        sessionId: session.id,
        uid: authResult.user.uid,
        packId: pack.id,
        creditsToAdd: pack.credits,
        amountCents: session.amount_total ?? pack.priceCents,
        customerEmail: authResult.user.email,
        authToken: authResult.user.idToken,
      });

      if (deps.onCheckoutCompleted) {
        void Promise.resolve(
          deps.onCheckoutCompleted({
            sessionId: session.id,
            uid: authResult.user.uid,
            email: authResult.user.email,
            packId: pack.id,
            itemName: pack.name,
            amountCents: session.amount_total ?? pack.priceCents,
            granted: result.granted,
            appBaseUrl: resolveBaseUrl(req),
          })
        ).catch(() => undefined);
      }

      res.json({
        ok: true,
        ...result,
        credits: result.balanceAfter,
        packId: pack.id,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to verify Stripe Credit Pack session.';
      console.error('[POST /api/credits/sync-session FAIL]', message);
      res.status(502).json({ ok: false, error: message });
    }
  });

  return router;
}
