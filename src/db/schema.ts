import { relations } from 'drizzle-orm';
import {
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('member'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const savedDeals = pgTable('saved_deals', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  address: text('address').notNull(),
  stateCode: text('state_code'),
  cleanbiGrade: text('cleanbi_grade'),
  cleanbiScore: integer('cleanbi_score'),
  askingPrice: integer('asking_price').notNull().default(0),
  monthlyGrossRevenue: integer('monthly_gross_revenue').notNull().default(0),
  monthlyRent: integer('monthly_rent').notNull().default(0),
  electricCentsPerKwh: text('electric_cents_per_kwh'),
  gasDollarsPerMcf: text('gas_dollars_per_mcf'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const utilityRateSnapshots = pgTable('utility_rate_snapshots', {
  id: serial('id').primaryKey(),
  stateCode: text('state_code').notNull().unique(),
  electricCentsPerKwh: text('electric_cents_per_kwh').notNull(),
  gasDollarsPerMcf: text('gas_dollars_per_mcf').notNull(),
  period: text('period').notNull(),
  source: text('source').notNull(),
  fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  savedDeals: many(savedDeals),
}));

export const savedDealsRelations = relations(savedDeals, ({ one }) => ({
  user: one(users, {
    fields: [savedDeals.userId],
    references: [users.id],
  }),
}));
