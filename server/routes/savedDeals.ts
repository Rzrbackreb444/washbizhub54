import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import {
  deleteUserSavedDeal,
  listUserSavedDeals,
  saveUserDeal,
} from '../../src/db/users.ts';
import { requireAuth, type AuthRequest } from '../../src/middleware/auth.ts';

const createSavedDealSchema = z.object({
  address: z.string().trim().min(3, 'Address is required.').max(240),
  stateCode: z.string().trim().toUpperCase().length(2).optional().nullable(),
  cleanbiGrade: z.string().trim().max(8).optional().nullable(),
  cleanbiScore: z.number().int().min(0).max(100).optional().nullable(),
  askingPrice: z.number().int().min(0).max(100_000_000).default(0),
  monthlyGrossRevenue: z.number().int().min(0).max(5_000_000).default(0),
  monthlyRent: z.number().int().min(0).max(1_000_000).default(0),
  electricCentsPerKwh: z.string().trim().max(24).optional().nullable(),
  gasDollarsPerMcf: z.string().trim().max(24).optional().nullable(),
  notes: z.string().trim().max(2_000).optional().nullable(),
});

export function createSavedDealsRouter(): Router {
  const router = express.Router();

  router.use(requireAuth);

  router.get('/', async (req: AuthRequest, res: Response) => {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    try {
      const deals = await listUserSavedDeals(uid);
      res.json({ ok: true, deals });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to load saved deals.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  router.post('/', async (req: AuthRequest, res: Response) => {
    const uid = req.user?.uid;
    const email = req.user?.email;
    if (!uid || !email) {
      res.status(401).json({ ok: false, error: 'Unauthorized: Verified email required.' });
      return;
    }
    const parsed = createSavedDealSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid deal payload.',
      });
      return;
    }
    try {
      const deal = await saveUserDeal(
        uid,
        email,
        parsed.data,
        typeof req.user?.name === 'string' ? req.user.name : null
      );
      res.status(201).json({ ok: true, deal });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to save deal.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  router.delete('/:id', async (req: AuthRequest, res: Response) => {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ ok: false, error: 'Invalid deal id.' });
      return;
    }
    try {
      const deleted = await deleteUserSavedDeal(uid, id);
      if (!deleted) {
        res.status(404).json({ ok: false, error: 'Deal not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to delete deal.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  return router;
}
