import { sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { users } from "../db/schema";

// Google account emails are case-insensitive but SQLite's `=` is not, so look up via LOWER()
// on both sides and normalize what we store. Without this a single Google account could end up
// with two user rows (e.g. "Foo@Gmail.com" and "foo@gmail.com") holding separate training logs.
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
