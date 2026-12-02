import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { savedDeals, users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database user sync failed. Please try again later.', { cause: error });
  }
}

export async function listUserSavedDeals(uid: string) {
  try {
    return await db
      .select({
        id: savedDeals.id,
        address: savedDeals.address,
        stateCode: savedDeals.stateCode,
        cleanbiGrade: savedDeals.cleanbiGrade,
        cleanbiScore: savedDeals.cleanbiScore,
        askingPrice: savedDeals.askingPrice,
        monthlyGrossRevenue: savedDeals.monthlyGrossRevenue,
        monthlyRent: savedDeals.monthlyRent,
        electricCentsPerKwh: savedDeals.electricCentsPerKwh,
        gasDollarsPerMcf: savedDeals.gasDollarsPerMcf,
        notes: savedDeals.notes,
        createdAt: savedDeals.createdAt,
        updatedAt: savedDeals.updatedAt,
      })
      .from(savedDeals)
      .innerJoin(users, eq(savedDeals.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(savedDeals.updatedAt));
  } catch (error) {
    console.error('Database listUserSavedDeals failed:', error);
    throw new Error('Failed to load saved deals. Please try again later.', { cause: error });
  }
}

export interface CreateSavedDealInput {
  address: string;
  stateCode?: string | null;
  cleanbiGrade?: string | null;
  cleanbiScore?: number | null;
  askingPrice: number;
  monthlyGrossRevenue: number;
  monthlyRent: number;
  electricCentsPerKwh?: string | null;
  gasDollarsPerMcf?: string | null;
  notes?: string | null;
}

export async function saveUserDeal(
  uid: string,
  email: string,
  input: CreateSavedDealInput,
  displayName?: string | null
) {
  try {
    const userRow = await getOrCreateUser(uid, email, displayName);
    const inserted = await db
      .insert(savedDeals)
      .values({
        userId: userRow.id,
        address: input.address,
        stateCode: input.stateCode ?? null,
        cleanbiGrade: input.cleanbiGrade ?? null,
        cleanbiScore: input.cleanbiScore ?? null,
        askingPrice: input.askingPrice,
        monthlyGrossRevenue: input.monthlyGrossRevenue,
        monthlyRent: input.monthlyRent,
        electricCentsPerKwh: input.electricCentsPerKwh ?? null,
        gasDollarsPerMcf: input.gasDollarsPerMcf ?? null,
        notes: input.notes ?? null,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database saveUserDeal failed:', error);
    throw new Error('Failed to save deal record. Please try again later.', { cause: error });
  }
}

export async function deleteUserSavedDeal(uid: string, dealId: number): Promise<boolean> {
  try {
    const userRows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    const userRow = userRows[0];
    if (!userRow) return false;

    const deleted = await db
      .delete(savedDeals)
      .where(and(eq(savedDeals.id, dealId), eq(savedDeals.userId, userRow.id)))
      .returning({ id: savedDeals.id });

    return deleted.length > 0;
  } catch (error) {
    console.error('Database deleteUserSavedDeal failed:', error);
    throw new Error('Failed to delete deal record. Please try again later.', { cause: error });
  }
}
