import { sqliteTable, text } from "drizzle-orm/sqlite-core";

export const companyDecisions = sqliteTable("company_decisions", {
  companyKey: text("company_key").primaryKey(),
  decision: text("decision").notNull(),
  updatedAt: text("updated_at").notNull(),
});
