import { describe, test, expect, beforeEach } from "vitest";
import { findOrCreateUser, isEmailInvited } from "../../src/domain/users";
import { testDb } from "../helpers/db";
import { allowedEmails, users } from "../../src/db/schema";
import type { Db } from "../../src/db/client";

describe("case-insensitive email handling (FUJ-664)", () => {
  let db: Db;

  beforeEach(() => {
    db = testDb();
  });

  test("isEmailInvited matches regardless of the lookup email's case", async () => {
    await db.insert(allowedEmails).values({ email: "invited@example.com" });
    expect(await isEmailInvited(db, "Invited@Example.com")).toBe(true);
  });

  test("isEmailInvited matches a manually-inserted mixed-case allowed_emails row", async () => {
    await db.insert(allowedEmails).values({ email: "Foo@Gmail.com" });
    expect(await isEmailInvited(db, "foo@gmail.com")).toBe(true);
  });

  test("findOrCreateUser stores the email lowercased", async () => {
    const user = await findOrCreateUser(db, "Someone@Example.com");
    expect(user.email).toBe("someone@example.com");
  });

  test("findOrCreateUser returns the same user for logins that differ only by case", async () => {
    const first = await findOrCreateUser(db, "someone@example.com");
    const second = await findOrCreateUser(db, "Someone@Example.com");
    expect(second.id).toBe(first.id);

    const rows = await db.select().from(users);
    expect(rows).toHaveLength(1);
  });
});
