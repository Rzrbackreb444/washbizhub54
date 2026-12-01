/**
 * Admin-only Express routes for WashBizHub Prospective Buyers CRM (`/api/broker/buyers`).
 *
 * Security invariants:
 * - Every route passes `requireAdmin` middleware verifying the Firebase ID token
 *   and authoritative admin identity (`401` if unauthenticated, `403` if non-admin).
 * - Never trusts client-supplied roles or headers.
 * - Strict Zod validation on query filters, POST create, PATCH partial update, and `:id` format.
 * - Fails loud on Firestore errors (never returns fake empty arrays on storage failure).
 */

import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  BUYER_ID_REGEX,
  buyerLeadFilterQuerySchema,
  createBuyerLeadInputSchema,
  filterBuyerLeads,
  formatBuyerExportFilename,
  serializeBuyerLeadsToCsv,
  updateBuyerLeadInputSchema,
} from '../../shared/schemas/buyerLead.ts';
import {
  BuyerStoreError,
  createFirestoreBuyerCrmStore,
  type BuyerCrmStore,
} from '../services/buyerCrmStore.ts';

export type AdminTokenVerifier = (
  req: Request
) => Promise<
  | { ok: true; email: string; idToken: string }
  | { ok: false; status: number; error: string }
>;

interface AuthedBrokerRequest extends Request {
  brokerAdmin?: { email: string; idToken: string };
}

export interface BrokerBuyersRouterDeps {
  verifyAdmin: AdminTokenVerifier;
  store?: BuyerCrmStore;
}

function handleStoreFailure(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof BuyerStoreError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : fallbackMessage;
  console.error('[BrokerBuyers Route Error]', msg);
  res.status(500).json({ error: msg || fallbackMessage });
}

export function createBrokerBuyersRouter(deps: BrokerBuyersRouterDeps): Router {
  const router = Router();
  const store = deps.store ?? createFirestoreBuyerCrmStore();

  // Admin auth middleware enforced on every single route in this router
  router.use(async (req: AuthedBrokerRequest, res: Response, next: NextFunction) => {
    try {
      const auth = await deps.verifyAdmin(req);
      if (!auth.ok) {
        res.status(auth.status).json({ error: auth.error });
        return;
      }
      req.brokerAdmin = { email: auth.email, idToken: auth.idToken };
      next();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Admin verification failed.';
      console.error('[BrokerBuyers Auth Middleware Error]', msg);
      res.status(502).json({ error: 'Could not verify admin session.' });
    }
  });

  // GET /api/broker/buyers/export — must be registered BEFORE /:id
  router.get('/export', async (req: AuthedBrokerRequest, res: Response) => {
    const parsedFilters = buyerLeadFilterQuerySchema.safeParse(req.query);
    if (!parsedFilters.success) {
      res.status(400).json({
        error: 'Invalid buyer export filter parameters.',
        details: parsedFilters.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const allLeads = await store.list(req.brokerAdmin!.idToken);
      const filtered = filterBuyerLeads(allLeads, parsedFilters.data);
      const csv = serializeBuyerLeadsToCsv(filtered);
      const filename = formatBuyerExportFilename(new Date());

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(csv);
    } catch (err) {
      handleStoreFailure(res, err, 'Failed to export prospective buyers CSV.');
    }
  });

  // GET /api/broker/buyers — list + filter buyers ordered by createdAt desc
  router.get('/', async (req: AuthedBrokerRequest, res: Response) => {
    const parsedFilters = buyerLeadFilterQuerySchema.safeParse(req.query);
    if (!parsedFilters.success) {
      res.status(400).json({
        error: 'Invalid buyer filter query parameters.',
        details: parsedFilters.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const allLeads = await store.list(req.brokerAdmin!.idToken);
      const buyers = filterBuyerLeads(allLeads, parsedFilters.data);
      res.status(200).json({
        buyers,
        totalCount: allLeads.length,
        filteredCount: buyers.length,
      });
    } catch (err) {
      handleStoreFailure(res, err, 'Failed to load prospective buyers from Firestore.');
    }
  });

  // POST /api/broker/buyers — create a new prospective buyer record
  router.post('/', async (req: AuthedBrokerRequest, res: Response) => {
    const parsed = createBuyerLeadInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid buyer lead payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const buyer = await store.create(parsed.data, req.brokerAdmin!.idToken);
      res.status(201).json({ buyer });
    } catch (err) {
      handleStoreFailure(res, err, 'Failed to create prospective buyer.');
    }
  });

  // PATCH /api/broker/buyers/:id — partial update on existing buyer
  router.patch('/:id', async (req: AuthedBrokerRequest, res: Response) => {
    const id = String(req.params.id ?? '').trim();
    if (!BUYER_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid buyer ID format.' });
      return;
    }

    const parsed = updateBuyerLeadInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid buyer update payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const updated = await store.update(id, parsed.data, req.brokerAdmin!.idToken);
      if (!updated) {
        res.status(404).json({ error: `Buyer ${id} not found.` });
        return;
      }
      res.status(200).json({ buyer: updated });
    } catch (err) {
      handleStoreFailure(res, err, 'Failed to update prospective buyer.');
    }
  });

  // DELETE /api/broker/buyers/:id — permanently delete buyer record (404 if missing)
  router.delete('/:id', async (req: AuthedBrokerRequest, res: Response) => {
    const id = String(req.params.id ?? '').trim();
    if (!BUYER_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid buyer ID format.' });
      return;
    }

    try {
      const deleted = await store.remove(id, req.brokerAdmin!.idToken);
      if (!deleted) {
        res.status(404).json({ error: `Buyer ${id} not found.` });
        return;
      }
      res.status(200).json({ ok: true, id });
    } catch (err) {
      handleStoreFailure(res, err, 'Failed to delete prospective buyer.');
    }
  });

  return router;
}
