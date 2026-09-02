import { describe, test, expect, beforeEach } from "vitest";
import { findOrCreateUser } from "../../src/domain/users";
import { testDb } from "../helpers/db";
import { users } from "../../src/db/schema";
import type { Db } from "../../src/db/client";

describe("case-insensitive email handling (FUJ-664)", () => {
  let db: Db;

  beforeEach(() => {
    db = testDb();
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
