import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
export const records = sqliteTable('records', { id: text('id').primaryKey(), payload: text('payload').notNull() });
export const sources = sqliteTable('sources', { id: text('id').primaryKey(), payload: text('payload').notNull() });
export const coverage = sqliteTable('coverage', { id: text('id').primaryKey(), payload: text('payload').notNull() });
export const trendSnapshots = sqliteTable('trend_snapshots', { id: text('id').primaryKey(), payload: text('payload').notNull(), createdAt: text('created_at').notNull() });
export const vendorProfiles = sqliteTable('vendor_profiles', { id: text('id').primaryKey(), payload: text('payload').notNull(), updatedAt: text('updated_at').notNull() });
export const rankingConfig = sqliteTable('ranking_config', { id: text('id').primaryKey(), payload: text('payload').notNull(), updatedAt: text('updated_at').notNull() });
export const automaticCollectionFailures = sqliteTable('automatic_collection_failures', {
 id: text('id').primaryKey(), sourceId: text('source_id').notNull(), attemptedAt: text('attempted_at').notNull(),
 vendor: text('vendor').notNull(), sourceLabel: text('source_label').notNull(), sourceUrl: text('source_url').notNull(),
 status: text('status').notNull(), reason: text('reason').notNull(),
});
