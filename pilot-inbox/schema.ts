import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
export const feedback = sqliteTable("feedback", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  payload: text("payload").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, t => [
  index("feedback_updated").on(t.updatedAt, t.id),
  index("feedback_created").on(t.createdAt),
]);
