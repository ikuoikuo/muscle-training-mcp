import { sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { allowedEmails, users } from "../db/schema";

// Google account emails are case-insensitive but SQLite's `=` is not. Compare via LOWER() on
// both sides so a manually-inserted allowed_emails row with mixed case (e.g. a `wrangler d1
// execute` INSERT of "Foo@Gmail.com") still matches, and normalize what we store ourselves.
export async function findOrCreateUser(db: Db, email: string) {
  const normalized = email.toLowerCase();
  const [existing] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalized}`);
  if (existing) return existing;
  const [created] = await db.insert(users).values({ email: normalized }).returning();
  return created;
}

export async function isEmailInvited(db: Db, email: string): Promise<boolean> {
  const [invited] = await db
    .select()
    .from(allowedEmails)
    .where(sql`lower(${allowedEmails.email}) = ${email.toLowerCase()}`);
  return Boolean(invited);
}
