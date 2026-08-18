import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { allowedEmails, users } from "../db/schema";

export async function findOrCreateUser(db: Db, email: string) {
  const [existing] = await db.select().from(users).where(eq(users.email, email));
  if (existing) return existing;
  const [created] = await db.insert(users).values({ email }).returning();
  return created;
}

export async function isEmailInvited(db: Db, email: string): Promise<boolean> {
  const [invited] = await db
    .select()
    .from(allowedEmails)
    .where(eq(allowedEmails.email, email));
  return Boolean(invited);
}
